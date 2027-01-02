/*
  The robot, the Google side. Runs inside Google Apps Script (free), woken every minute.

  Each minute, in this order:
    1. Saved alerts whose time has come are sent (they were worked out ahead, so this needs no reading).
       When a full run is happening anyway, it sends them together with anything new.
    2. "Anything new?": one tiny look at Firebase. Only if something changed, or 5 minutes have
       passed, does it do a full run: read the plan, send what is due, save what comes due next.
    3. Last of all, the calendar invites, so a slow calendar can never hold up an alert.
  The alert rules live in alerts.js. See robot/README.md for setup and for how the timing works.
*/
import { decodeDoc, wantedInvites, planSync, hasChanges } from './core.js';
import { planAlerts, dueNow, testAlerts, keepUntold, mayComeEarly } from './alerts.js';

const MIN = 60e3;
const DAY = 24 * 60 * MIN;

const MAX_CAL_CHANGES = 40;       // calendar changes per run, to stay far inside Google's daily limits
const MAX_PUSHES = 150;           // phone alerts per run; any more go a minute later
const KEEP_SENT_DAYS = 10;
const QUICK_RETRIES = 5;          // a failed send is tried again each minute this many times, then on every full run

const FULL_EVERY_MS = 9.5 * MIN;  // a full run about every 10 minutes, even when nothing changed. A change starts one at once.
const RETRY_FULL_MS = 1.8 * MIN;  // after a full run that failed (Firebase down), wait 2 minutes
const LOOKAHEAD_MS = 60 * MIN;    // alerts are saved an hour ahead, so they still go out if Firebase cannot be read
const BUSY_MS = 90e3;             // a run that started less than this ago is treated as still going
const CAL_BUSY_MS = 6 * MIN;      // Google stops any run at 6 minutes

/* Google allows 90 minutes of running time a day. The robot counts its own, and slows itself down in two steps. */
const WAKE_COST_MS = 700;         // what Google counts for starting the script, on top of the work itself
const SAVER_MINUTES = 60;         // from here: "anything new?" is asked every 3 minutes instead of every minute
const SAVER_LOOK_MS = 2.5 * MIN;
const BRAKE_MINUTES = 75;         // from here: wake every 5 minutes until tomorrow
const CUT_OFF_MS = 6 * MIN;       // what a run cost that Google stopped, because it could not count itself

const CHECK_HOURS = [6, 18];     // when every phone's alert address is checked, silently
const TELL_FROM_HOUR = 6;         // nobody is told about a stopped phone at night
const TELL_TO_HOUR = 22;
const APP = 'https://sunchild-org.github.io/driven-command/';

const LOOK_FROM_HOUR = 5;         // no "anything new?" looks between midnight and 5am

const PROPS = () => PropertiesService.getScriptProperties();
const CACHE = () => CacheService.getScriptCache();

/* ---------- signing in to Google with the service account key ---------- */

/* Both are needed for every request, and each look-up takes time, so one run looks them up once. */
let account = null;
let signIn = '';

function serviceAccount() {
  if (account) return account;
  const text = PROPS().getProperty('SERVICE_ACCOUNT');
  if (!text) throw new Error('SERVICE_ACCOUNT is not set. See the setup steps.');
  account = JSON.parse(text);
  return account;
}

function accessToken() {
  if (!signIn) signIn = CACHE().get('google-token-2') || newAccessToken();
  return signIn;
}

function newAccessToken() {
  const key = serviceAccount();
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, '');
  const claims = {
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  };
  const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64(claims);
  const signature = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(unsigned, key.private_key)).replace(/=+$/, '');
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: unsigned + '.' + signature },
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw new Error('Could not sign in to Firebase: ' + res.getContentText().slice(0, 200));
  const fresh = JSON.parse(res.getContentText()).access_token;
  CACHE().put('google-token-2', fresh, 3000);
  return fresh;
}

/* ---------- reading Firestore ---------- */

const projectId = () => serviceAccount().project_id;
const firestore = () => 'https://firestore.googleapis.com/v1/projects/' + projectId() + '/databases/(default)/documents';

function call(url, options) {
  const res = UrlFetchApp.fetch(url, Object.assign({ headers: { Authorization: 'Bearer ' + accessToken() }, muteHttpExceptions: true }, options || {}));
  if (res.getResponseCode() >= 300) throw new Error('Firebase said ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
  return JSON.parse(res.getContentText());
}

const getDoc = (path) => decodeDoc(call(firestore() + '/' + path));
const isoDay = (d) => Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
const daysAgo = (n) => isoDay(new Date(Date.now() - n * DAY));

function listCol(col) {
  const out = [];
  let page = '';
  do {
    const res = call(firestore() + '/' + col + '?pageSize=300' + (page ? '&pageToken=' + page : ''));
    (res.documents || []).forEach((d) => out.push(decodeDoc(d)));
    page = res.nextPageToken || '';
  } while (page);
  return out;
}

const typed = (v) => (typeof v === 'number' ? { integerValue: String(Math.round(v)) } : { stringValue: v });

/** One Firestore query: `where` is a list of [field, operator, value]. */
function queryRequest(col, where, extra) {
  const filters = where.map(([field, op, value]) => ({ fieldFilter: { field: { fieldPath: field }, op, value: typed(value) } }));
  const query = Object.assign({
    from: [{ collectionId: col }],
    where: filters.length === 1 ? filters[0] : { compositeFilter: { op: 'AND', filters } }
  }, extra || {});
  return {
    url: firestore() + ':runQuery', method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + accessToken() }, payload: JSON.stringify({ structuredQuery: query })
  };
}

/** Runs several queries at the same time. Answers one list of documents per query. */
function runQueries(requests) {
  return UrlFetchApp.fetchAll(requests).map((res) => {
    if (res.getResponseCode() === 404) return []; // one document that is not there any more
    if (res.getResponseCode() >= 300) throw new Error('Firebase said ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
    const answer = JSON.parse(res.getContentText());
    return Array.isArray(answer) ? answer.filter((x) => x.document).map((x) => decodeDoc(x.document)) : [decodeDoc(answer)];
  });
}

/* Big values are split over several cache or property entries (each one has a size limit). */
const PART = 8000;
function putBig(set, name, value) {
  const text = JSON.stringify(value);
  const parts = Math.ceil(text.length / PART) || 1;
  const entries = { [name + ':n']: String(parts) };
  for (let i = 0; i < parts; i++) entries[name + ':' + i] = text.slice(i * PART, (i + 1) * PART);
  set(entries);
}
function getBig(get, name) {
  const n = Number(get(name + ':n'));
  if (!n) return null;
  let text = '';
  for (let i = 0; i < n; i++) {
    const part = get(name + ':' + i);
    if (part == null) return null;
    text += part;
  }
  return JSON.parse(text);
}

/** For events starting in the next 3 days: how many checklist items are still open (for the owners' reminder). */
function countOpenItems(progs) {
  const soon = isoDay(new Date(Date.now() + 3 * DAY));
  progs
    .filter((p) => p.published === true && p.start >= daysAgo(0) && p.start <= soon)
    .forEach((p) => {
      try {
        const priv = getDoc('programmes/' + p.id + '/private/main');
        p.openItems = (priv.checklist || []).reduce((n, phase) => n + (phase.items || []).filter((i) => !i.d).length, 0);
      } catch (e) {
        p.openItems = 0; // no checklist: nothing to remind about
      }
    });
}

/** A list kept in Google's cache for some minutes, with the time it was read. */
function kept(name, minutes, read) {
  const cache = CACHE();
  const hit = getBig((k) => cache.get(k), name);
  if (hit) return hit;
  const fresh = { at: Date.now(), value: read() };
  putBig((entries) => cache.putAll(entries, minutes * 60), name, fresh);
  return fresh;
}

/** The kept list with the documents that changed since put in place. */
function withChanges(list, changed) {
  const byId = new Map(list.map((d) => [d.id, d]));
  changed.forEach((d) => byId.set(d.id, Object.assign({}, d, byId.has(d.id) ? { openItems: byId.get(d.id).openItems } : {})));
  return [...byId.values()];
}

/** One document, read together with the queries. */
const docRequest = (path) => ({
  url: firestore() + '/' + path, method: 'get', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + accessToken() }
});

const readPeople = () => ({ settings: getDoc('settings/main'), members: listCol('members') });
const PEOPLE_MINUTES = 15;

/** Someone turned alerts on, or was put on the rota, after the list of people was read, and is not in it: they were just added. */
function isSomeoneNew(people, tokens, sessions) {
  const known = new Set(people.value.members.map((m) => String(m.email).toLowerCase()));
  const isNew = (email, since) => !!email && since > people.at - MIN && !known.has(String(email).toLowerCase());
  return tokens.some((t) => isNew(t.email, Number(t.at))) ||
    sessions.some((s) => (s.leads || []).some((l) => isNew(l.email, Number(s.updatedAt))));
}

const rota = (from, to) => queryRequest('prayers', [['date', 'GREATER_THAN_OR_EQUAL', from], ['date', 'LESS_THAN_OR_EQUAL', to]]);

/**
 * Everything the alert rules need. Firebase's free plan allows 50,000 reads a day, shared with the app,
 * so long lists are read whole only now and then; in between, only what changed is read.
 */
function readData() {
  let people = kept('people', PEOPLE_MINUTES, readPeople);
  const progs = kept('progs', 15, () => {
    const [list] = runQueries([queryRequest('programmes', [['start', 'GREATER_THAN_OR_EQUAL', daysAgo(60)]])]);
    countOpenItems(list);
    return list;
  });
  const tasks = kept('tasks', 30, () => runQueries([queryRequest('tasks', [['status', 'NOT_EQUAL', 'done']])])[0]);
  const tokens = kept('tokens', 30, () => listCol('pushTokens'));
  const week = kept('week', 30, () => runQueries([rota(daysAgo(7), daysAgo(-9))])[0]); // the past week too, for Saturday's thank-you
  const isThankYouTime = new Date().getDay() === 6 && new Date().getHours() >= 16;
  const pastAnswers = isThankYouTime ? kept('said', 240, () => runQueries([queryRequest('confirmations', [['date', 'GREATER_THAN_OR_EQUAL', daysAgo(7)]])])[0]).value : [];

  /* the days that alerts are about are read every time; the rest of the rota comes from the kept copy */
  const nearFrom = daysAgo(1);
  const nearTo = daysAgo(-3);
  const nearIds = (docs) => new Set(docs.map((p) => p.id));
  const since = (list) => list.at - 10 * MIN; // phones' clocks are not exact
  /* events on now or tomorrow are read every time too: a cover on one does not change its `updatedAt` */
  const current = progs.value.filter((p) => p.published === true && p.start <= daysAgo(-1) && (p.end || p.start) >= nearFrom).slice(0, 5);
  const [near, confirmations, newProgs, newTasks, newTokens, tests, ...events] = runQueries([
    rota(nearFrom, nearTo),
    queryRequest('confirmations', [['date', 'GREATER_THAN_OR_EQUAL', daysAgo(1)]]),
    queryRequest('programmes', [['updatedAt', 'GREATER_THAN', since(progs)]]),
    queryRequest('tasks', [['updatedAt', 'GREATER_THAN', since(tasks)]]),
    queryRequest('pushTokens', [['at', 'GREATER_THAN', since(tokens)]]),
    queryRequest('pushTokens', [['testAt', 'GREATER_THAN', Date.now() - 60 * MIN]]),
    ...current.map((p) => docRequest('programmes/' + p.id))
  ]);
  const deleted = new Set(current.filter((p, i) => !events[i].length).map((p) => p.id));

  if (isSomeoneNew(people, newTokens, near)) {
    CACHE().remove('people:n');
    people = kept('people', PEOPLE_MINUTES, readPeople);
  }
  return {
    settings: people.value.settings,
    members: people.value.members,
    progs: withChanges(progs.value, newProgs.concat(...events)).filter((p) => p.start >= daysAgo(60) && !deleted.has(p.id)),
    tasks: withChanges(tasks.value, newTasks).filter((t) => t.status !== 'done'),
    tokens: withChanges(tokens.value, newTokens.concat(tests)),
    prayers: near.concat(week.value.filter((p) => (p.date < nearFrom || p.date > nearTo) && !nearIds(near).has(p.id))),
    confirmations,
    pastAnswers
  };
}

/** Where a change shows up: the newest time in each of these fields. */
const WATCHED = { prayers: 'updatedAt', programmes: 'updatedAt', tasks: 'updatedAt', confirmations: 'at', pushTokens: 'at' };

/**
 * What the next looks compare with: the newest change this run has read, per list. Not the time of the run, because a change that
 * was on its way while the run was reading would then be missed until the next full run.
 */
function newestIn(data, seen, started) {
  const read = { prayers: data.prayers, programmes: data.progs, tasks: data.tasks, confirmations: data.confirmations, pushTokens: data.tokens };
  return Object.fromEntries(Object.entries(WATCHED).map(([col, field]) => {
    const times = read[col].map((d) => Number(d[field]) || 0).filter((t) => t <= started + MIN); // a phone whose clock is ahead must not hide the rest
    return [col, Math.max(seen[col] || 0, started - 5 * MIN, ...times)];
  }));
}

/** The every-minute look: has anything changed since the last one? Costs one small read per list. */
function somethingNew(tick, now, log) {
  const seen = tick.seen || {};
  const names = Object.keys(WATCHED);
  let found;
  try {
    found = runQueries(names.map((col) => {
      const field = WATCHED[col];
      return queryRequest(col, [[field, 'GREATER_THAN', seen[col] || tick.full], [field, 'LESS_THAN_OR_EQUAL', now + MIN]], {
        select: { fields: [{ fieldPath: field }] },
        orderBy: [{ field: { fieldPath: field }, direction: 'DESCENDING' }],
        limit: 1
      });
    }));
  } catch (e) {
    log.push('Could not look for changes: ' + e.message); // the next full run sees them anyway
    return false;
  }
  const changed = names.filter((col, i) => found[i].length > 0);
  names.forEach((col, i) => { if (found[i].length) seen[col] = Number(found[i][0][WATCHED[col]]); });
  tick.seen = seen;
  if (changed.length) log.push('Something new in: ' + changed.join(', '));
  return changed.length > 0;
}

/* ---------- job 1: calendar invites ---------- */

/*
  Reading the calendar is slow, and slower with every event on it. So the robot keeps its own list of the invites it made
  ("invites") and only touches the calendar when that list and the plan differ. Once a day it reads the real calendar,
  which also puts back anything deleted there by hand.
*/
const openCalendar = () => CalendarApp.getCalendarsByName('Driven sessions')[0] || CalendarApp.createCalendar('Driven sessions');
const loadInvites = () => getBig((k) => PROPS().getProperty(k), 'invites');
const saveInvites = (list) => putBig((entries) => PROPS().setProperties(entries), 'invites', list);

function readCalendar(cal) {
  const from = new Date(Date.now() - 36 * 3600e3);
  const to = new Date(Date.now() + 3 * DAY);
  return cal.getEvents(from, to)
    .map((e) => ({ e, key: e.getTag('dckey') }))
    .filter((x) => x.key)
    .map(({ e, key }) => ({ eventId: e.getId(), key, start: e.getStartTime().getTime(), end: e.getEndTime().getTime(), title: e.getTitle() }));
}

function syncCalendar(data, dry, log) {
  const today = isoDay(new Date());
  const saved = loadInvites();
  const { wanted, skipped } = wantedInvites(data);
  const isChecked = !!saved && saved.day === today;
  if (isChecked && !hasChanges(planSync(saved.list, wanted))) {
    log.push('Calendar: ' + wanted.length + ' in the next 12 hours, nothing to change');
    return;
  }

  const cal = openCalendar();
  let list = isChecked ? saved.list : readCalendar(cal);
  const plan = planSync(list, wanted);
  log.push('Calendar: wanted ' + wanted.length + ', on calendar ' + list.length +
    ' · create ' + plan.create.length + ', update ' + plan.update.length + ', cancel ' + plan.remove.length);
  if (skipped.length) log.push('  no email for: ' + skipped.join(', '));
  if (dry) {
    plan.create.slice(0, 10).forEach((w) => log.push('  would invite ' + w.email + ' to ' + w.title));
    return;
  }

  /* While changes are being made the list has no day. If Google stops this run halfway, the next one reads the real calendar. */
  const keep = (day) => saveInvites({ day, list });
  if (hasChanges(plan)) keep('');
  let isSure = true;
  const eventOf = (id) => {
    const event = cal.getEventById(id);
    if (!event) isSure = false; // deleted by hand: read the real calendar next time
    return event;
  };
  let n = 0;
  const room = () => n++ < MAX_CAL_CHANGES;
  plan.remove.forEach((old) => {
    if (!room()) return;
    const event = eventOf(old.eventId);
    if (event) event.deleteEvent();
    list = list.filter((x) => x !== old);
  });
  plan.update.forEach((w) => {
    if (!room()) return;
    const event = eventOf(w.eventId);
    if (!event) return;
    event.setTime(new Date(w.start), new Date(w.end));
    event.setTitle(w.title);
    list = list.map((x) => (x.eventId === w.eventId ? Object.assign({}, x, { start: w.start, end: w.end, title: w.title }) : x));
  });
  plan.create.forEach((w) => {
    if (!room()) return;
    const event = cal.createEvent(w.title, new Date(w.start), new Date(w.end), { description: w.description, guests: w.email, sendInvites: true });
    event.setTag('dckey', w.key);
    list = list.concat({ eventId: event.getId(), key: w.key, start: w.start, end: w.end, title: w.title });
  });
  if (n > MAX_CAL_CHANGES) log.push('  more calendar changes are waiting; they go on the next run');
  keep(isSure ? today : '');
}

/* ---------- job 2: phone alerts ---------- */

/* What the robot remembers between runs, kept in Script Properties:
     a:<hash>    an alert that was sent (time sent)
     p:<hash>    an alert that reached some phones but not all yet ({ t: time, n: tries, ok: phones reached })
     t:<device>  the last test alert sent to that phone
     x:<device>  a phone address Firebase said is gone (skipped until the phone saves a new one)
     m:<device>  the gone address its owner and the managers were already told about
     snap:*      who was down for what, to spot changes
     due:*       the alerts of the next hour, ready to send */
const hash = (text) => Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text)).slice(0, 16);

function loadMemory(alerts) {
  const all = PROPS().getProperties();
  /* `oldFrom`: sent under the old id counts only from then on, because the old id could not tell two alerts apart */
  const sentAt = (id, old, oldFrom) => {
    const at = Number(all['a:' + hash(id)] || 0);
    const before = old ? Number(all['a:' + hash(old)] || 0) : 0;
    return at || (before >= (oldFrom || 0) ? before : 0);
  };
  const sent = {};
  const partial = {};
  alerts.forEach((a) => {
    const at = sentAt(a.id, a.old, a.oldFrom);
    if (at) sent[a.id] = at;
    if (a.afterAsk) {
      const asked = sentAt(a.afterAsk, a.afterAskOld, a.afterAskOldFrom);
      if (asked) sent[a.afterAsk] = asked;
    }
    const p = all['p:' + hash(a.id)];
    if (p) partial[a.id] = JSON.parse(p);
  });
  const tested = {};
  const dead = {};
  Object.keys(all).forEach((k) => {
    if (k.indexOf('t:') === 0) tested[k.slice(2)] = Number(all[k]);
    if (k.indexOf('x:') === 0) dead[k.slice(2)] = all[k];
  });
  return { all, sent, partial, tested, dead };
}

/** Alerts for the same session replace each other on the phone instead of piling up. */
const tagOf = (id) => id.split('|').slice(1, 5).join('|');

function pushRequest(token, alert, now) {
  const ttl = Math.max(60, Math.round((alert.until - now) / 1000)); // an alert that cannot arrive in time is dropped by Firebase
  return {
    url: 'https://fcm.googleapis.com/v1/projects/' + projectId() + '/messages:send',
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + accessToken() },
    muteHttpExceptions: true,
    payload: JSON.stringify({
      message: {
        token,
        webpush: {
          headers: { TTL: String(ttl), Urgency: 'high' },
          data: { title: alert.title, body: alert.body, url: alert.url || '#/', tag: tagOf(alert.id) }
        }
      }
    })
  };
}

const MAX_JOINED = 6;
/** One alert as a line of a longer list: its title, and the first sentence of what it says (who and when). */
const inShort = (a) => '• ' + a.title + '. ' + String(a.body).split(/\n|(?<=[.;]) /)[0].replace(/;$/, '.').slice(0, 110);

/**
 * Some phones show only one of two alerts that arrive in the same second, so everything due together for
 * one phone goes as one notification. Each alert is still remembered as sent on its own.
 */
function joined(alerts, phone, now) {
  if (alerts.length === 1) return alerts[0];
  const list = alerts.slice().sort((a, b) => (a.sessionAt || 0) - (b.sessionAt || 0));
  const inFull = list.length <= 2;
  return {
    id: 'joined|' + phone.id + '|' + now,
    until: Math.max.apply(null, list.map((a) => a.until)),
    url: list.every((a) => a.url === list[0].url) ? list[0].url : '#/',
    title: list.length + ' alerts for you',
    body: inFull
      ? list.map((a) => a.title + '\n' + a.body).join('\n\n')
      : list.slice(0, MAX_JOINED).map(inShort).concat(list.length > MAX_JOINED ? '• and ' + (list.length - MAX_JOINED) + ' more' : []).join('\n')
  };
}

/** One push for each phone, carrying every job waiting for it. A test alert always goes on its own. */
function pushesFor(jobs, now) {
  const groups = new Map();
  jobs.forEach((job) => {
    const key = job.phone.id + (job.alert.tokenId ? '|' + job.alert.id : '');
    groups.set(key, (groups.get(key) || []).concat(job));
  });
  return Array.from(groups.values()).map((list) => ({
    phone: list[0].phone,
    alert: joined(list.map((job) => job.alert), list[0].phone, now),
    jobs: list
  }));
}

/** Sends many pushes at the same time. Answers [{ code, text }]; a connection that failed counts as code 0. */
function pushAll(jobs, now) {
  const out = [];
  for (let i = 0; i < jobs.length; i += 50) {
    const chunk = jobs.slice(i, i + 50);
    try {
      UrlFetchApp.fetchAll(chunk.map((j) => pushRequest(j.phone.token, j.alert, now)))
        .forEach((res) => out.push({ code: res.getResponseCode(), text: res.getContentText() }));
    } catch (e) {
      while (out.length < i + chunk.length) out.push({ code: 0, text: e.message });
    }
  }
  return out;
}

/**
 * What Firebase's answer means for a phone:
 *   'ok'     it accepted the alert
 *   'gone'   this phone's address no longer exists; it renews when they next open the app
 *   'refused' this one message was not accepted; the phone itself is fine
 *   'retry'  Firebase was busy or could not be reached
 */
function verdict({ code, text }) {
  if (code === 200) return 'ok';
  if (code === 404 || /UNREGISTERED/.test(text)) return 'gone';
  if (code === 400) return /registration token/i.test(text) ? 'gone' : 'refused';
  return 'retry';
}

/**
 * Sends each due alert to its phones and remembers, phone by phone, who has it, so a retry only goes
 * to the phones still waiting. Answers { finished: ids sent to everyone, again: try again next minute }.
 */
function deliver(due, phonesOf, memory, now, log) {
  const props = PROPS();
  const reached = (alert) => (memory.partial[alert.id] || { ok: [] }).ok;
  const all = [];
  due.forEach((alert) => phonesOf(alert)
    .filter((phone) => !reached(alert).includes(phone.id))
    .forEach((phone) => all.push({ alert, phone })));
  const jobs = all.slice(0, MAX_PUSHES);
  const pushes = pushesFor(jobs, now);
  const answers = pushAll(pushes, now);
  if (answers.some((a) => a.code === 401)) { // sign in afresh next time
    CACHE().remove('google-token-2');
    signIn = '';
  }

  const updates = {};
  const results = new Map(due.map((alert) => [alert.id, { phones: 0, ok: [], waiting: [], problems: [] }]));
  all.forEach(({ alert }) => { results.get(alert.id).phones++; });
  pushes.forEach((push, i) => {
    const v = verdict(answers[i]);
    if (v === 'gone') {
      updates['x:' + push.phone.id] = push.phone.token;
      memory.dead[push.phone.id] = push.phone.token;
    }
    push.jobs.forEach(({ alert, phone }) => {
      const r = results.get(alert.id);
      if (v === 'ok') r.ok.push(phone.id);
      if (v === 'retry') r.waiting.push(phone.id);
      /* the phone may have just renewed its address: look once more */
      if (v === 'gone' && !memory.partial[alert.id]) r.waiting.push(phone.id);
      if (v !== 'ok') r.problems.push(v + ' (' + answers[i].code + ') ' + answers[i].text.replace(/\s+/g, ' ').slice(0, 120));
    });
  });
  all.slice(MAX_PUSHES).forEach(({ alert, phone }) => results.get(alert.id).waiting.push(phone.id));

  const finished = new Set();
  let again = false;
  due.forEach((alert) => {
    const r = results.get(alert.id);
    const name = 'p:' + hash(alert.id);
    const mustWait = alert.to && !r.phones && !reached(alert).length && phonesOf.hasStopped(alert);
    if (mustWait) {
      if (!memory.partial[alert.id]) log.push('  ' + alert.title + ' → ' + alert.to.join(', ') + ': waiting, their phone has stopped receiving');
      updates[name] = JSON.stringify({ t: now, n: QUICK_RETRIES + 1, ok: [] });
      return;
    }
    if (r.waiting.length) {
      const tries = ((memory.partial[alert.id] || {}).n || 0) + 1;
      updates[name] = JSON.stringify({ t: now, n: tries, ok: reached(alert).concat(r.ok) });
      if (tries <= QUICK_RETRIES) again = true;
    } else {
      finished.add(alert.id);
      if (memory.partial[alert.id]) props.deleteProperty(name);
      if (alert.tokenId) updates['t:' + alert.tokenId] = String(alert.testAt);
      else updates['a:' + hash(alert.id)] = String(now);
      [alert.id].concat(alert.alsoMark || []).forEach((id) => { memory.sent[id] = now; });
      (alert.alsoMark || []).forEach((id) => { updates['a:' + hash(id)] = String(now); });
    }
    const who = (alert.to || ['the phone that asked']).join(', ');
    log.push('  ' + alert.title + ' → ' + who + ': ' +
      (r.phones ? r.ok.length + ' of ' + r.phones + (r.phones === 1 ? ' phone' : ' phones') : reached(alert).length ? 'done' : 'no phone with alerts on') +
      (r.waiting.length ? ', trying the rest again' : ''));
    r.problems.forEach((p) => log.push('      ' + p));
  });
  props.setProperties(updates);
  return { finished, again };
}

/** The part of an alert the every-minute check needs. */
const savedAlert = (a) => ({
  id: a.id, old: a.old, oldFrom: a.oldFrom, to: a.to, from: a.from, until: a.until, sessionAt: a.sessionAt, quietAlways: a.quietAlways,
  afterAsk: a.afterAsk, afterAskOld: a.afterAskOld, afterAskOldFrom: a.afterAskOldFrom, alsoMark: a.alsoMark, url: a.url, title: a.title, body: a.body,
  kind: a.kind, chase: a.chase, line: a.line
});
const readSaved = () => getBig((k) => PROPS().getProperty(k), 'due') || { alerts: [], tokens: [] };

/** The phones an alert goes to: everyone it is for, on every phone where they turned alerts on. */
const phonesFrom = (tokens, dead) => {
  const isFor = (alert, t) => (alert.tokens
    ? alert.tokens.includes(t.token)
    : (alert.to || []).includes(String(t.email).toLowerCase()));
  const phonesOf = (alert) => tokens.filter((t) => dead[t.id] !== t.token && isFor(alert, t));
  /* a person whose phone has stopped: the alert waits for the phone to be repaired */
  phonesOf.hasStopped = (alert) => tokens.some((t) => dead[t.id] === t.token && isFor(alert, t));
  return phonesOf;
};

/** When the robot next has something to send: next minute if a send must be tried again, else the first alert still to come. */
const nextTime = (alerts, again, now, sent) => {
  if (again) return now + 1;
  /* a reminder also waits for an hour after the first ask */
  const opensAt = (a) => Math.max(a.from, a.afterAsk && sent[a.afterAsk] ? sent[a.afterAsk] + 60 * MIN : 0);
  return alerts.map(opensAt).filter((at) => at > now).reduce((first, at) => Math.min(first || at, at), 0);
};

/* ---------- phones that stopped receiving ---------- */

/** Asks Firebase whether each phone's address still works. Nothing is delivered, so nobody's phone rings. */
function checkPhones(tokens, memory, now, log) {
  const live = tokens.filter((t) => memory.dead[t.id] !== t.token);
  const probe = { title: 'check', body: '', until: now + MIN, id: 'check' };
  const requests = live.map((t) => {
    const req = pushRequest(t.token, probe, now);
    req.payload = JSON.stringify(Object.assign({ validate_only: true }, JSON.parse(req.payload)));
    return req;
  });
  const gone = {};
  for (let i = 0; i < requests.length; i += 50) {
    let answers = [];
    try { answers = UrlFetchApp.fetchAll(requests.slice(i, i + 50)); } catch (e) { log.push('Phone check stopped: ' + e.message); }
    answers.forEach((res, k) => {
      const t = live[i + k];
      if (verdict({ code: res.getResponseCode(), text: res.getContentText() }) === 'gone') gone['x:' + t.id] = memory.dead[t.id] = t.token;
    });
  }
  PROPS().setProperties(gone);
  log.push('Phone check: ' + (live.length - Object.keys(gone).length) + ' of ' + live.length + ' working');
}

function emailAbout(to, subject, body, log) {
  try {
    MailApp.sendEmail({ to, subject, body, name: 'Driven Command' });
    log.push('  emailed ' + to + ': ' + subject);
    return true;
  } catch (e) {
    log.push('  could not email ' + to + ': ' + e.message);
    return false;
  }
}

/** Someone's only phone stopped: they get one email with the way to fix it, and the owners get one alert. Once per address. */
function tellStopped(tokens, memory, active, now, log) {
  const hour = new Date(now).getHours();
  if (hour < TELL_FROM_HOUR || hour >= TELL_TO_HOUR) return;
  const isDead = (t) => memory.dead[t.id] === t.token;
  const works = new Set(tokens.filter((t) => !isDead(t)).map((t) => String(t.email).toLowerCase()));
  const told = {};
  const stopped = new Map();
  tokens.filter((t) => isDead(t) && memory.all['m:' + t.id] !== t.token).forEach((t) => {
    told['m:' + t.id] = t.token;
    const email = String(t.email).toLowerCase();
    if (!works.has(email)) stopped.set(email, t);
  });
  if (!Object.keys(told).length) return;
  PROPS().setProperties(told);
  if (!stopped.size) return;

  const nameOf = (email) => active.get(email).name || email;
  const emailed = new Set();
  stopped.forEach((t, email) => {
    const how = t.platform === 'iphone'
      ? 'Open Driven Command from its icon on your Home Screen. Tap More, then Alerts, then "Reset alerts on this phone".'
      : 'Tap this link on your phone. It repairs itself, then sends you a test alert:\n' + APP + '#/alerts?fix=1';
    if (emailAbout(email, 'Your Driven Command alerts have stopped', 'Hello ' + nameOf(email).split(' ')[0] + ',\n\n' +
      'Your phone is no longer receiving Driven Command alerts, so you could miss a session.\n\n' + how + '\n\nThank you.', log)) emailed.add(email);
  });

  const managers = [...active.values()].filter((m) => m.role === 'owner' || m.role === 'coowner').map((m) => String(m.email).toLowerCase());
  managers.forEach((manager) => {
    const others = [...stopped.keys()].filter((email) => email !== manager);
    if (!others.length) return;
    const names = others.map(nameOf).join(', ');
    const alert = {
      id: 'stopped|' + manager + '|' + now, to: [manager], from: now, until: now + DAY, sessionAt: now, url: '#/settings/people',
      title: others.length === 1 ? names + ' is not receiving alerts' : others.length + ' people are not receiving alerts',
      body: (others.length === 1 ? 'Their phone' : names + ': their phones') + ' stopped receiving alerts. ' +
        (others.every((email) => emailed.has(email)) ? 'They have been emailed how to fix it.' : 'Please ask them to open Driven Command.')
    };
    if (works.has(manager)) deliver([alert], phonesFrom(tokens, memory.dead), memory, now, log);
    else emailAbout(manager, alert.title, alert.body + '\n\n' + APP, log);
  });
}

/** "Cover needed" must reach someone. When no manager has a phone with alerts on, the owners get it by email instead. */
function emailWhenNoPhone(due, phonesOf, memory, active, log) {
  const owners = [...active.values()].filter((m) => m.role === 'owner' || m.role === 'coowner').map((m) => String(m.email).toLowerCase());
  const key = (a) => 'a:' + hash('email|' + a.id);
  due.filter((a) => a.needsSomeone && !phonesOf(a).length && !memory.all[key(a)]).forEach((a) => {
    const isSent = owners.filter((to) => a.to.includes(to)).map((to) => emailAbout(to, a.title, a.body + '\n\n' + APP, log)).some(Boolean);
    if (isSent) PROPS().setProperty(key(a), String(Date.now()));
  });
}

/** Send what is due, then save the alerts of the next hour. Answers when the next one comes. */
function sendAlerts(data, dry, log, isTimeToCheck) {
  const now = Date.now();
  const props = PROPS();
  const oldSnap = getBig((k) => props.getProperty(k), 'snap');
  const plan = planAlerts(data, now, oldSnap);
  const active = new Map((data.members || []).filter((m) => m.active !== false).map((m) => [String(m.email).toLowerCase(), m]));
  const tokens = (data.tokens || []).filter((t) => t.token && active.has(String(t.email).toLowerCase()));

  const memory = loadMemory(plan.alerts);
  const due = dueNow(plan.alerts, now, memory.sent).concat(testAlerts(tokens, memory.tested, now));
  log.push('Alerts: ' + due.length + ' due now · ' + tokens.length + ' phones with alerts on');
  if (plan.unreachable.length) log.push('  on the plan but no email: ' + plan.unreachable.join(', '));
  const gone = tokens.filter((t) => memory.dead[t.id] === t.token);
  if (gone.length) log.push('  turn alerts off and on again on the phone of: ' + gone.map((t) => t.name || t.email).join(', '));
  if (dry) {
    due.slice(0, 15).forEach((a) => log.push('  would send to ' + (a.to || ['test phone']).join(', ') + ': ' + a.title));
    return 0;
  }

  emailWhenNoPhone(due, phonesFrom(tokens, memory.dead), memory, active, log);
  const { finished, again } = deliver(due, phonesFrom(tokens, memory.dead), memory, now, log);
  if (isTimeToCheck) checkPhones(tokens, memory, now, log);
  tellStopped(tokens, memory, active, now, log);
  const isDone = (a) => !!memory.sent[a.id] || finished.has(a.id);
  const upcoming = plan.alerts
    .filter((a) => !isDone(a) && a.from <= now + Math.max(LOOKAHEAD_MS, mayComeEarly(a)) && a.until > now)
    .map(savedAlert);
  putBig((entries) => props.setProperties(entries), 'due', {
    alerts: upcoming,
    tokens: tokens.map((t) => ({ id: t.id, email: t.email, token: t.token }))
  });
  putBig((entries) => props.setProperties(entries), 'snap', keepUntold(plan.snap, oldSnap, plan.alerts, isDone));
  forgetOld(memory.all, now);
  return nextTime(upcoming, again, now, memory.sent);
}

/** When Firebase cannot be read: send the saved alerts whose time has come. Answers when the next one comes. */
function sendSaved(now, log) {
  const saved = readSaved();
  const memory = loadMemory(saved.alerts);
  const due = dueNow(saved.alerts, now, memory.sent);
  if (!due.length) return nextTime(saved.alerts, false, now, memory.sent);
  log.push('Saved alerts: ' + due.length + ' due now');
  const { again } = deliver(due, phonesFrom(saved.tokens, memory.dead), memory, now, log);
  return nextTime(saved.alerts, again, now, memory.sent);
}

/** Forget sent alerts older than 10 days, so the robot's memory stays small. */
function forgetOld(all, now) {
  const cut = now - KEEP_SENT_DAYS * DAY;
  Object.keys(all).forEach((k) => {
    const at = k.indexOf('a:') === 0 ? Number(all[k]) : k.indexOf('p:') === 0 ? JSON.parse(all[k]).t : cut;
    if (at < cut) PROPS().deleteProperty(k);
  });
}

/* ---------- the every-minute wake-up ----------
   One small note, 'tick', holds what the robot needs to decide what this minute is for:
     full    when the last full run was          next    when the next saved alert comes due
     failed  when a full run last failed         seen    the newest change noticed in each list
     busy    a run is going since then
     checked the last phone check
     day/ms  the running time used today         braked  waking every 5 minutes until tomorrow
     looked  when it last looked for changes */

const readTick = () => {
  try { return JSON.parse(PROPS().getProperty('tick') || '{}'); } catch (e) { return {}; }
};
const writeTick = (tick) => PROPS().setProperty('tick', JSON.stringify(tick));
const dayOf = (ms) => isoDay(new Date(ms));
const minutesUsed = (tick) => (tick.ms || 0) / MIN;
const seconds = (ms) => (ms / 1000).toFixed(1) + ' s';

/** The new timer first, then the old one goes: if Google stops the run in between, the robot still wakes. */
function setWakeEvery(minutes) {
  const old = ScriptApp.getProjectTriggers();
  ScriptApp.newTrigger('runRobot').timeBased().everyMinutes(minutes).create();
  old.forEach((t) => ScriptApp.deleteTrigger(t));
}

/** A new day: the running time counts from zero, and a braked robot goes back to every minute. */
function startDay(tick, day, log) {
  tick.day = day;
  tick.ms = 0;
  if (!tick.braked) return;
  tick.braked = false;
  setWakeEvery(1);
  log.push('New day: back to waking every minute.');
}

/** Once, after an update: phones the old version gave up on get a fresh chance. */
function updateMemory() {
  const props = PROPS();
  if (props.getProperty('version') === '3') return;
  Object.keys(props.getProperties()).filter((k) => k.indexOf('x:') === 0).forEach((k) => props.deleteProperty(k));
  props.setProperty('version', '3');
}

/** The name of the phone check that is due ("2027-01-05 6"), or '' when it was done. */
function checkDue(tick, now) {
  const hour = CHECK_HOURS.filter((h) => new Date(now).getHours() >= h).pop();
  const name = hour == null ? '' : dayOf(now) + ' ' + hour;
  return name && name !== tick.checked ? name : '';
}

/**
 * A full run when it is time, when something changed, or when a saved alert comes due: the plan is read again first, so nobody hears
 * about a session that was just covered or deleted. If Firebase cannot be read, the saved alerts go out as they are.
 * Answers the data read, or null.
 */
function doMinute(tick, started, log) {
  const resting = tick.failed && started - tick.failed < RETRY_FULL_MS;
  const isTime = (!tick.full || started - tick.full >= FULL_EVERY_MS) && !resting;
  const hasSaved = tick.next && started >= tick.next;
  const lookEvery = minutesUsed(tick) < SAVER_MINUTES ? 0 : SAVER_LOOK_MS;
  const mayLook = tick.full && !resting && started - (tick.looked || 0) >= lookEvery && new Date(started).getHours() >= LOOK_FROM_HOUR;
  if (isTime || hasSaved) {
    tick.busy = started;
    writeTick(tick);
  }
  let isFull = isTime || (hasSaved && !resting);
  if (!isFull && mayLook) {
    tick.looked = started;
    isFull = somethingNew(tick, started, log);
  }
  if (!isFull) {
    if (hasSaved) tick.next = sendSaved(started, log);
    return null;
  }

  if (!tick.busy) {
    tick.busy = started;
    writeTick(tick);
  }
  tick.failed = started; // cleared below, once the run got through
  let data;
  try {
    data = readData();
    const read = Date.now();
    const check = checkDue(tick, started);
    tick.next = sendAlerts(data, false, log, !!check);
    log.push('Time: reading ' + seconds(read - started) + ', alerts ' + seconds(Date.now() - read));
    if (check) tick.checked = check;
  } catch (e) {
    /* the plan could not be read: what was saved earlier still goes out */
    if (hasSaved) tick.next = sendSaved(started, log);
    throw e;
  }
  tick.full = started;
  tick.seen = newestIn(data, tick.seen || {}, started);
  delete tick.failed;
  return data;
}

/** The calendar, on its own after the alerts are out. It has its own "busy" note, so the next minute's alerts do not wait for it. */
function doCalendar(data, log) {
  const props = PROPS();
  const started = Date.now();
  const unfinished = Number(props.getProperty('calBusy') || 0);
  if (started - unfinished < CAL_BUSY_MS) return;
  props.setProperty('calBusy', String(started));
  try {
    syncCalendar(data, false, log);
  } catch (e) {
    log.push('Calendar failed: ' + e.message);
  }
  props.deleteProperty('calBusy');
  const tick = readTick();
  tick.ms = (tick.ms || 0) + (Date.now() - started) + (unfinished ? CUT_OFF_MS : 0);
  writeTick(tick);
  log.push('Time: calendar ' + seconds(Date.now() - started));
}

globalThis.runRobot = () => {
  const started = Date.now();
  if (PROPS().getProperty('ENABLED') !== 'yes') {
    Logger.log('Robot is switched off (ENABLED is not "yes").');
    return;
  }
  const tick = readTick();
  if (tick.busy && started - tick.busy < BUSY_MS) return; // the last run is still going

  const log = [];
  let data = null;
  let problem = null;
  if (tick.day !== dayOf(started)) startDay(tick, dayOf(started), log);
  try {
    updateMemory();
    data = doMinute(tick, started, log);
  } catch (e) {
    problem = e;
    log.push('This run failed: ' + e.message + '. Saved alerts still go out; trying again in 2 minutes.');
  }

  delete tick.busy;
  tick.ms = (tick.ms || 0) + (Date.now() - started) + WAKE_COST_MS;
  if (!tick.braked && minutesUsed(tick) >= BRAKE_MINUTES) {
    tick.braked = true;
    setWakeEvery(5);
    log.push('Running-time brake: about ' + Math.round(minutesUsed(tick)) + ' minutes used today. Waking every 5 minutes until tomorrow.');
  }
  writeTick(tick);

  if (data) doCalendar(data, log);
  if (data) log.push('Running time today: about ' + Math.round(minutesUsed(readTick())) + ' of 90 minutes');
  if (log.length) Logger.log(log.join('\n'));
  if (problem) throw problem; // so Executions shows this run as Failed
};

// The functions you run from the Apps Script editor:
/** Shows what it WOULD do. Sends nothing. */
globalThis.testRun = () => {
  const log = [];
  const data = readData();
  sendAlerts(data, true, log);
  const problems = [];
  somethingNew({ full: Date.now() - DAY }, Date.now(), problems);
  const failed = problems.find((p) => p.indexOf('Could not') === 0);
  log.push(failed || 'The every-minute look for changes works.');
  syncCalendar(data, true, log);
  try {
    log.push('Emails: ready (' + MailApp.getRemainingDailyQuota() + ' left today)');
  } catch (e) {
    log.push('Emails: not allowed yet. ' + e.message);
  }
  Logger.log(log.join('\n'));
};
globalThis.startRobot = () => {
  setWakeEvery(1);
  PROPS().setProperty('ENABLED', 'yes');
  PROPS().deleteProperty('tick');
  Logger.log('Robot started: it wakes every minute, sends alerts the minute they come due, and notices changes within a minute or two.');
};
globalThis.stopRobot = () => {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  PROPS().setProperty('ENABLED', 'no');
  Logger.log('Robot stopped.');
};
/** Clears the robot's memory of sent alerts (for a fresh start). Your key and on/off switch are kept. */
globalThis.resetAlerts = () => {
  const keep = ['SERVICE_ACCOUNT', 'ENABLED'];
  Object.keys(PROPS().getProperties()).forEach((k) => { if (!keep.includes(k)) PROPS().deleteProperty(k); });
  ['people', 'progs', 'tasks', 'tokens', 'week'].forEach((name) => CACHE().remove(name + ':n'));
  Logger.log('Alert memory cleared.');
};
