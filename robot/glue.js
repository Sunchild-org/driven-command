/*
  The robot, the Google side. Runs inside Google Apps Script (free), woken every minute.
  Most minutes it does almost nothing: it looks at one saved note and stops. About every
  5 minutes it does a full run (reads the plan, sends what is due, saves a note of the alerts
  due in the next few minutes). In between, a quick check sends those saved alerts the minute
  their time comes, so nothing waits for the next full run.
  It does two jobs:
    1. Calendar invites for each session (12 hours before), kept in step with the plan.
    2. Phone alerts (web push) through Firebase Cloud Messaging. The rules live in alerts.js.
  See robot/README.md for setup.
*/
import { decodeDoc, wantedInvites, planSync } from './core.js';
import { planAlerts, dueNow, testAlerts } from './alerts.js';

const MAX_CAL_CHANGES = 40;   // calendar changes per run, to stay far inside Google's daily limits
const MAX_PUSHES = 150;       // phone alerts per run
const SLOW_DATA_MINUTES = 15; // settings, people and events are re-read every 15 minutes; the rota, answers and phones every run
const KEEP_SENT_DAYS = 10;

const FULL_EVERY_MS = 4.5 * 60e3;   // a full run about every 5 minutes (the trigger wakes the robot every minute)
const LOOKAHEAD_MS = 7 * 60e3;      // alerts due before the next full run are saved for the quick checks
const BUSY_MS = 90e3;               // a run that started less than this ago is treated as still going
const IDLE_TICK_MS = 600;           // what one do-nothing wake-up is assumed to cost (pessimistic)
const BRAKE_MINUTES = 65;           // Google allows 90 minutes of trigger time a day; at this estimate the robot slows itself down

const PROPS = () => PropertiesService.getScriptProperties();
const CACHE = () => CacheService.getScriptCache();

/* ---------- signing in to Google with the service account key ---------- */

function serviceAccount() {
  const text = PROPS().getProperty('SERVICE_ACCOUNT');
  if (!text) throw new Error('SERVICE_ACCOUNT is not set. See the setup steps.');
  return JSON.parse(text);
}

function accessToken() {
  const hit = CACHE().get('google-token-2');
  if (hit) return hit;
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
  const token = JSON.parse(res.getContentText()).access_token;
  CACHE().put('google-token-2', token, 3000);
  return token;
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
const daysAgo = (n) => isoDay(new Date(Date.now() - n * 864e5));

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

function queryCol(col, field, from) {
  const body = {
    structuredQuery: {
      from: [{ collectionId: col }],
      where: { fieldFilter: { field: { fieldPath: field }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: from } } }
    }
  };
  const res = call(firestore() + ':runQuery', { method: 'post', contentType: 'application/json', payload: JSON.stringify(body) });
  return res.filter((x) => x.document).map((x) => decodeDoc(x.document));
}

/** Tasks that are not done yet (the only ones that can need an alert). */
function openTasks() {
  const body = {
    structuredQuery: {
      from: [{ collectionId: 'tasks' }],
      where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'NOT_EQUAL', value: { stringValue: 'done' } } }
    }
  };
  const res = call(firestore() + ':runQuery', { method: 'post', contentType: 'application/json', payload: JSON.stringify(body) });
  return res.filter((x) => x.document).map((x) => decodeDoc(x.document));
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
  const soon = isoDay(new Date(Date.now() + 3 * 864e5));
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

/** Settings, people and events change rarely: read them every 15 minutes. The rota, answers and phones: every run. */
function readData() {
  const cache = CACHE();
  let slow = getBig((k) => cache.get(k), 'slow');
  if (!slow) {
    slow = {
      settings: getDoc('settings/main'),
      members: listCol('members'),
      progs: queryCol('programmes', 'start', daysAgo(60))
    };
    countOpenItems(slow.progs);
    putBig((entries) => cache.putAll(entries, SLOW_DATA_MINUTES * 60), 'slow', slow);
  }
  return Object.assign({}, slow, {
    prayers: queryCol('prayers', 'date', daysAgo(6)), // the past week too, for Saturday's thank-you
    confirmations: queryCol('confirmations', 'date', daysAgo(1)),
    tasks: openTasks(),
    tokens: listCol('pushTokens')
  });
}

/* ---------- job 1: calendar invites ---------- */

function readCalendar(cal) {
  const from = new Date(Date.now() - 36 * 3600e3);
  const to = new Date(Date.now() + 3 * 864e5);
  return cal.getEvents(from, to)
    .filter((e) => e.getTag('dckey'))
    .map((e) => ({ eventId: e.getId(), key: e.getTag('dckey'), start: e.getStartTime().getTime(), end: e.getEndTime().getTime(), title: e.getTitle(), ev: e }));
}

function syncCalendar(data, dry, log) {
  const { wanted, skipped } = wantedInvites(data);
  const cal = CalendarApp.getCalendarsByName('Driven sessions')[0] || CalendarApp.createCalendar('Driven sessions');
  const existing = readCalendar(cal);
  const plan = planSync(existing, wanted);
  log.push('Calendar: wanted ' + wanted.length + ', on calendar ' + existing.length +
    ' · create ' + plan.create.length + ', update ' + plan.update.length + ', cancel ' + plan.remove.length);
  if (skipped.length) log.push('  no email for: ' + skipped.join(', '));
  if (dry) {
    plan.create.slice(0, 10).forEach((w) => log.push('  would invite ' + w.email + ' to ' + w.title));
    return;
  }
  let n = 0;
  const room = () => n++ < MAX_CAL_CHANGES;
  plan.remove.forEach((e) => {
    if (room()) existing.find((x) => x.key === e.key).ev.deleteEvent();
  });
  plan.update.forEach((w) => {
    if (!room()) return;
    const e = existing.find((x) => x.eventId === w.eventId).ev;
    e.setTime(new Date(w.start), new Date(w.end));
    e.setTitle(w.title);
  });
  plan.create.forEach((w) => {
    if (!room()) return;
    const e = cal.createEvent(w.title, new Date(w.start), new Date(w.end), { description: w.description, guests: w.email, sendInvites: true });
    e.setTag('dckey', w.key);
  });
  if (n > MAX_CAL_CHANGES) log.push('  more calendar changes are waiting; they go on the next run');
}

/* ---------- job 2: phone alerts ---------- */

/* What the robot remembers between runs, kept in Script Properties:
     a:<hash>    an alert that was sent (time sent)
     t:<device>  the last test alert sent to that phone
     x:<device>  a phone address Firebase said is gone (skipped until the phone saves a new one)
     snap:*      who was down for what, to spot changes */
const hash = (text) => Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text)).slice(0, 16);

function loadMemory(alerts) {
  const all = PROPS().getProperties();
  const sent = {};
  alerts.forEach((a) => {
    const t = all['a:' + hash(a.id)];
    if (t) sent[a.id] = Number(t);
    if (a.afterAsk) {
      const asked = all['a:' + hash(a.afterAsk)];
      if (asked) sent[a.afterAsk] = Number(asked);
    }
  });
  const tested = {};
  const dead = {};
  Object.keys(all).forEach((k) => {
    if (k.indexOf('t:') === 0) tested[k.slice(2)] = Number(all[k]);
    if (k.indexOf('x:') === 0) dead[k.slice(2)] = all[k];
  });
  return { all, sent, tested, dead };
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

/** One request per alert per phone. `phonesOf(alert)` answers which phones should get it. */
function jobsFor(due, phonesOf) {
  const jobs = [];
  due.forEach((alert) => phonesOf(alert).forEach((phone) => jobs.push({ alert, phone })));
  return jobs;
}

/** Sends the jobs, then remembers what went out. A busy or failed Firebase (429, 5xx) is tried again next time. */
function deliver(jobs, due, now, log) {
  const props = PROPS();
  const results = [];
  for (let i = 0; i < Math.min(jobs.length, MAX_PUSHES); i += 50) {
    const chunk = jobs.slice(i, Math.min(i + 50, MAX_PUSHES));
    const responses = UrlFetchApp.fetchAll(chunk.map((j) => pushRequest(j.phone.token, j.alert, now)));
    responses.forEach((res, k) => results.push({ job: chunk[k], code: res.getResponseCode(), text: res.getContentText() }));
  }
  if (jobs.length > MAX_PUSHES) log.push('  more alerts are waiting; they go on the next run');

  const retry = new Set();
  const updates = {};
  let ok = 0;
  results.forEach(({ job, code, text }) => {
    if (code === 200) {
      ok++;
    } else if (code === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(text)) {
      updates['x:' + job.phone.id] = job.phone.token; // this phone's address is gone; it renews when they next open the app
    } else {
      retry.add(job.alert.id);
      log.push('  could not send to ' + (job.phone.email || job.phone.id) + ' (' + code + '): ' + text.slice(0, 120));
    }
  });
  const notTried = new Set(jobs.slice(MAX_PUSHES).map((j) => j.alert.id));
  due.forEach((alert) => {
    if (notTried.has(alert.id) || retry.has(alert.id)) return;
    if (alert.tokenId) updates['t:' + alert.tokenId] = String(alert.testAt);
    else updates['a:' + hash(alert.id)] = String(now);
    (alert.alsoMark || []).forEach((id) => { updates['a:' + hash(id)] = String(now); });
  });
  props.setProperties(updates);
  log.push('  sent ' + ok + ' of ' + Math.min(jobs.length, MAX_PUSHES));
  return updates;
}

/** The part of an alert the quick checks need, with who gets it (as phone ids). */
function savedAlert(a, phones) {
  return {
    id: a.id, from: a.from, until: a.until, sessionAt: a.sessionAt, quietAlways: a.quietAlways, afterAsk: a.afterAsk,
    alsoMark: a.alsoMark, url: a.url, title: a.title, body: a.body,
    ph: phones.map((t) => t.id)
  };
}

function sendAlerts(data, dry, log) {
  const now = Date.now();
  const props = PROPS();
  const oldSnap = getBig((k) => props.getProperty(k), 'snap');
  const plan = planAlerts(data, now, oldSnap);
  const memory = loadMemory(plan.alerts);
  const tokens = (data.tokens || []).filter((t) => t.token && memory.dead[t.id] !== t.token);
  const due = dueNow(plan.alerts, now, memory.sent).concat(testAlerts(tokens, memory.tested, now));
  const phonesOf = (alert) => (alert.tokens
    ? tokens.filter((t) => alert.tokens.includes(t.token))
    : tokens.filter((t) => alert.to.includes(String(t.email).toLowerCase())));

  log.push('Alerts: ' + due.length + ' due now · ' + tokens.length + ' phones with alerts on');
  if (plan.unreachable.length) log.push('  on the plan but no email: ' + plan.unreachable.join(', '));
  if (dry) {
    due.slice(0, 15).forEach((a) => log.push('  would send to ' + (a.to || ['test phone']).join(', ') + ': ' + a.title));
    return { upcoming: [] };
  }

  const updates = deliver(jobsFor(due, phonesOf), due, now, log);
  putBig((entries) => props.setProperties(entries), 'snap', plan.snap);
  forgetOld(memory.all, now);

  /* the alerts whose time comes before the next full run: the quick checks send them on the dot */
  const done = (id) => !!memory.sent[id] || !!updates['a:' + hash(id)];
  const upcoming = plan.alerts
    .filter((a) => a.to && !done(a.id) && a.from <= now + LOOKAHEAD_MS && a.until > now)
    .map((a) => savedAlert(a, phonesOf(a)))
    .filter((a) => a.ph.length > 0);
  return { upcoming, tokens };
}

/** Forget sent alerts older than 10 days, so the robot's memory stays small. */
function forgetOld(all, now) {
  const cut = now - KEEP_SENT_DAYS * 864e5;
  Object.keys(all).forEach((k) => {
    if (k.indexOf('a:') === 0 && Number(all[k]) < cut) PROPS().deleteProperty(k);
  });
}

/* ---------- one run ---------- */

/** A full run: the calendar, every alert that is due, and a saved note of what comes due in the next few minutes. */
function run(dry) {
  const log = [];
  const data = readData();
  try {
    syncCalendar(data, dry, log);
  } catch (e) {
    log.push('Calendar failed: ' + e.message); // a calendar hiccup must not stop the alerts
  }
  const result = sendAlerts(data, dry, log);
  Logger.log(log.join('\n'));
  return result;
}

/* ---------- the every-minute wake-up ----------
   One small note, 'tick', says when the last full run was, when the next saved alert comes due,
   and how much running time today has used. Most wake-ups read it and stop. */

const readTick = () => {
  try { return JSON.parse(PROPS().getProperty('tick') || '{}'); } catch (e) { return {}; }
};
const writeTick = (tick) => PROPS().setProperty('tick', JSON.stringify(tick));
const minutesIntoDay = (ms) => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
const dayOf = (ms) => isoDay(new Date(ms));

/** Saves the alerts that come due before the next full run, and when the first of them does. */
function saveUpcoming(upcoming, tokens, now) {
  const wanted = new Set();
  upcoming.forEach((a) => a.ph.forEach((id) => wanted.add(id)));
  const phones = {};
  (tokens || []).filter((t) => wanted.has(t.id)).forEach((t) => { phones[t.id] = t.token; });
  putBig((entries) => PROPS().setProperties(entries), 'due', { alerts: upcoming, phones });
  return nextComing(upcoming, now);
}

const nextComing = (alerts, now) => alerts.reduce((m, a) => (a.from > now && (!m || a.from < m) ? a.from : m), 0);

/** A quick check: send the saved alerts whose time has come. Returns the time of the next one. */
function quickSend(now, log) {
  const props = PROPS();
  const saved = getBig((k) => props.getProperty(k), 'due') || { alerts: [], phones: {} };
  const memory = loadMemory(saved.alerts);
  const due = dueNow(saved.alerts, now, memory.sent);
  const phonesOf = (alert) => alert.ph.filter((id) => saved.phones[id] && memory.dead[id] !== saved.phones[id])
    .map((id) => ({ id, token: saved.phones[id] }));
  log.push('Quick check: ' + due.length + ' saved alerts due');
  if (due.length) deliver(jobsFor(due, phonesOf), due, now, log);
  return nextComing(saved.alerts, now);
}

/** Google gives 90 minutes of trigger time a day. Past BRAKE_MINUTES (estimated) the robot goes back to waking every 5 minutes. */
function setWakeEvery(minutes) {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('runRobot').timeBased().everyMinutes(minutes).create();
}

globalThis.runRobot = () => {
  const started = Date.now();
  const props = PROPS();
  if (props.getProperty('ENABLED') !== 'yes') {
    Logger.log('Robot is switched off (ENABLED is not "yes").');
    return;
  }
  const tick = readTick();
  const day = dayOf(started);

  /* a new day: the running-time count starts again, and a braked robot goes back to every minute */
  if (tick.day !== day) {
    tick.day = day;
    tick.ms = 0;
    if (tick.braked) {
      tick.braked = false;
      setWakeEvery(1);
      Logger.log('New day: back to waking every minute.');
    }
    tick.dirty = true;
  }

  const full = !tick.full || started - tick.full >= FULL_EVERY_MS;
  const quick = !full && tick.next && started >= tick.next;
  if (!full && !quick) {
    if (tick.dirty) { delete tick.dirty; writeTick(tick); }
    return; // nothing to do this minute
  }
  if (tick.busy && started - tick.busy < BUSY_MS) return; // the last run is still going
  tick.busy = started;
  writeTick(tick);

  const log = [];
  try {
    if (full) {
      const result = run(false);
      tick.full = started;
      tick.next = saveUpcoming(result.upcoming, result.tokens, started);
    } else {
      tick.next = quickSend(started, log);
      if (log.length) Logger.log(log.join('\n'));
    }
  } finally {
    const end = Date.now();
    delete tick.busy;
    delete tick.dirty;
    tick.ms = (tick.ms || 0) + (end - started) + 300;
    const estimate = (tick.ms + minutesIntoDay(end) * IDLE_TICK_MS) / 60e3;
    if (!tick.braked && estimate >= BRAKE_MINUTES) {
      tick.braked = true;
      setWakeEvery(5);
      Logger.log('Running-time brake: about ' + Math.round(estimate) + ' minutes used today. Waking every 5 minutes until tomorrow.');
    }
    writeTick(tick);
  }
};

// The functions you run from the Apps Script editor:
globalThis.testRun = () => { run(true); }; // shows what it WOULD do. Sends nothing.
globalThis.startRobot = () => {
  setWakeEvery(1);
  PROPS().setProperty('ENABLED', 'yes');
  PROPS().deleteProperty('tick');
  Logger.log('Robot started: it wakes every minute, does a full check about every 5 minutes, and sends alerts the minute they come due.');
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
  CACHE().remove('slow:n');
  Logger.log('Alert memory cleared.');
};
