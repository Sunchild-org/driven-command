// The robot woken every minute (robot/dist/Code.gs) against fake Google services and a fake clock.
// Checks: alerts go out within a minute of their time, quiet minutes do very little,
// nothing is sent twice, and the running-time brake slows the robot down.
// Run with TZ=Africa/Lagos, after `node robot/build.mjs`.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { doc, runQuery } from './fake-firestore.mjs';

let bad = 0;
const t = (name, ok, extra = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + extra)); };
const pad = (n) => String(n).padStart(2, '0');

/* ---------- a clock we control ---------- */
const clock = { now: new Date(2026, 11, 14, 11, 30, 0).getTime() };
class FakeDate extends Date {
  constructor(...a) { if (a.length === 0) super(clock.now); else super(...a); }
  static now() { return clock.now; }
}
const at = (h, m) => new Date(2026, 11, 14, h, m, 0).getTime();
const hhmm = (ms) => pad(new Date(ms).getHours()) + ':' + pad(new Date(ms).getMinutes());
const date = '2026-12-14';

const db = {
  settings: { teams: [] },
  members: [
    doc('members', 'owner@x.com', { name: 'Chidera', email: 'owner@x.com', role: 'owner' }),
    doc('members', 'ada@x.com', { name: 'Ada Obi', email: 'ada@x.com', role: 'director' })
  ],
  // Ada leads at 12:35 and has already confirmed; a host is set, so only Ada's own alerts matter
  prayers: [doc('prayers', 'p1', { date, start: '12:35', end: '', title: 'Daily prayer', host: 'Tolu', leads: [{ name: 'Ada', start: '12:35', end: '' }] })],
  confirmations: [],
  tokens: [
    doc('pushTokens', 'dev-ada', { email: 'ada@x.com', token: 'tok-ada', testAt: 0 }),
    doc('pushTokens', 'dev-owner', { email: 'owner@x.com', token: 'tok-owner', testAt: 0 })
  ]
};

/* ---------- fake Google services ---------- */
let fetches = 0;
let rotaReads = 0; // the whole rota is read only by a full run
const sent = [];   // { at, token, title }
const wakeEvery = []; // minutes asked of the trigger
const reply = (code, body) => ({ getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) });
function fetchOne(url, opt = {}) {
  fetches++;
  if (url.includes('oauth2.googleapis.com')) return reply(200, { access_token: 'tok' });
  if (url.endsWith('/settings/main')) return reply(200, doc('settings', 'main', db.settings));
  if (url.includes('/members?')) return reply(200, { documents: db.members });
  if (url.includes('/pushTokens?')) return reply(200, { documents: db.tokens });
  if (url.endsWith(':runQuery')) {
    const query = JSON.parse(opt.payload).structuredQuery;
    const col = query.from[0].collectionId;
    if (col === 'prayers' && !query.limit) rotaReads++;
    return reply(200, runQuery(col === 'pushTokens' ? db.tokens : db[col], query));
  }
  if (url.includes('fcm.googleapis.com')) {
    const msg = JSON.parse(opt.payload).message;
    unjoin(msg.webpush.data).forEach((one) => sent.push({ at: clock.now, token: msg.token, ...one }));
    return reply(200, '{}');
  }
  throw new Error('unexpected fetch ' + url);
}
/* a joined notification is read back as the alerts inside it, so each can be checked on its own */
const unjoin = ({ title, body }) => {
  if (!/^\d+ alerts for you$/.test(title)) return [{ title, body }];
  if (body.startsWith('• ')) return body.split('\n').map((line) => ({ title: line.slice(2), body: '' }));
  return body.split('\n\n').map((part) => {
    const [first, ...rest] = part.split('\n');
    return { title: first, body: rest.join('\n') };
  });
};
const props = { SERVICE_ACCOUNT: JSON.stringify({ client_email: 'robot@p.iam', private_key: 'k', project_id: 'driven-command' }), ENABLED: 'yes' };
const cache = {};
const logs = [];
const bytes = (s) => Buffer.from(String(s));
const google = {
  UrlFetchApp: { fetch: fetchOne, fetchAll: (reqs) => reqs.map((r) => fetchOne(r.url, r)) },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: (k) => (k in props ? props[k] : null),
    getProperties: () => ({ ...props }),
    setProperty: (k, v) => { props[k] = String(v); },
    setProperties: (o) => Object.entries(o).forEach(([k, v]) => { props[k] = String(v); }),
    deleteProperty: (k) => { delete props[k]; }
  }) },
  CacheService: { getScriptCache: () => ({
    get: (k) => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, putAll: (o) => Object.assign(cache, o), remove: (k) => { delete cache[k]; }
  }) },
  Utilities: {
    base64EncodeWebSafe: (x) => Buffer.from(typeof x === 'string' ? x : Buffer.from(x)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    computeRsaSha256Signature: (s) => bytes('sig' + s.length),
    computeDigest: (_alg, text) => [...createHash('md5').update(text).digest()],
    DigestAlgorithm: { MD5: 'MD5' },
    formatDate: (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
  },
  Session: { getScriptTimeZone: () => 'Africa/Lagos' },
  CalendarApp: { getCalendarsByName: () => [{ getEvents: () => [], createEvent: () => ({ setTag: () => {} }) }], createCalendar: () => null },
  Logger: { log: (s) => logs.push(s) },
  ScriptApp: { getProjectTriggers: () => [], deleteTrigger: () => {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: (n) => ({ create: () => { wakeEvery.push(n); } }) }) }) }
};
const ctx = vm.createContext({ ...google, console, Date: FakeDate, JSON, Math, Object, Array, String, Number, Set, Map, Promise, Buffer, RegExp, Error });
vm.runInContext(readFileSync('robot/dist/Code.gs', 'utf8'), ctx);
const wake = () => vm.runInContext('runRobot()', ctx);

/* ---------- 11:30 to 12:40, waking every minute ---------- */
let mostCalls = 0;
for (let m = at(11, 30); m <= at(12, 40); m += 60e3) {
  clock.now = m;
  const before = [fetches, rotaReads];
  wake();
  if (rotaReads === before[1]) mostCalls = Math.max(mostCalls, fetches - before[0]);
}
const fullRuns = rotaReads;
const ada = sent.filter((s) => s.token === 'tok-ada');
const title = (re) => ada.filter((s) => re.test(s.title));
const h1 = title(/begins at 12:35 pm/);
const m10 = title(/You are on at 12:35 pm/);

t('Ada gets the 1-hour alert, once', h1.length === 1, JSON.stringify(ada.map((s) => hhmm(s.at) + ' ' + s.title)));
t('the 1-hour alert goes out within a minute of 11:35', h1.length === 1 && h1[0].at - at(11, 35) >= 0 && h1[0].at - at(11, 35) <= 60e3, h1[0] && hhmm(h1[0].at));
t('Ada gets the 10-minute alert, once', m10.length === 1, JSON.stringify(ada.map((s) => hhmm(s.at) + ' ' + s.title)));
t('the 10-minute alert goes out within a minute of 12:25', m10.length === 1 && m10[0].at - at(12, 25) >= 0 && m10[0].at - at(12, 25) <= 60e3, m10[0] && hhmm(m10[0].at));
t('the alerts state the real time, never "in 1 hour"', ada.every((s) => !/in 1 hour|in 10 minutes/.test(s.title + ' ' + s.body)), JSON.stringify(ada.map((s) => s.title)));
t('nothing is sent twice', new Set(sent.map((s) => s.token + '|' + s.title)).size === sent.length, JSON.stringify(sent.map((s) => hhmm(s.at) + ' ' + s.token + ' ' + s.title)));
t('a full run about every 10 minutes, and when an alert comes due', fullRuns >= 6 && fullRuns <= 16, 'full runs: ' + fullRuns);
t('in between, a minute costs only the small look (and a due alert)', mostCalls <= 7, 'calls: ' + mostCalls);

/* ---------- a new assignment is still caught by the next full run ---------- */
clock.now = at(12, 41);
db.prayers.push(doc('prayers', 'p2', { date, start: '13:30', end: '', title: 'Evening prayer', host: 'Tolu', leads: [{ name: 'Ada', start: '13:30', end: '' }] }));
const n0 = sent.length;
for (let i = 0; i < 11; i++) { clock.now += 60e3; wake(); }
t('a session saved without a change time is still found by the next full run', sent.slice(n0).some((s) => s.token === 'tok-ada' && /New assignment/.test(s.title)), JSON.stringify(sent.slice(n0).map((s) => s.title)));

/* ---------- an overlapping run is skipped ---------- */
{
  clock.now = at(12, 50);
  const tick = JSON.parse(props.tick);
  tick.full = at(12, 40); tick.busy = clock.now - 10e3; props.tick = JSON.stringify(tick);
  const before = fetches;
  wake();
  t('a run that starts while another is still going does nothing', fetches === before);
}

/* ---------- the running-time brake ---------- */
{
  const tick = JSON.parse(props.tick);
  delete tick.busy;
  tick.full = at(12, 40);
  tick.ms = 75 * 60e3; // 75 minutes already used today
  props.tick = JSON.stringify(tick);
  wakeEvery.length = 0;
  clock.now = at(13, 0);
  wake();
  t('near the daily limit the robot slows to waking every 5 minutes', wakeEvery.join() === '5', wakeEvery.join());
  t('and says so in the log', logs.some((l) => /brake/i.test(l)));
  clock.now = new Date(2026, 11, 15, 0, 3).getTime();
  wake();
  t('the next day it goes back to waking every minute', wakeEvery.join() === '5,1', wakeEvery.join());
  t('and the running-time count starts again', JSON.parse(props.tick).ms < 60e3, props.tick);
}

/* ---------- switched off ---------- */
{
  props.ENABLED = 'no';
  const before = fetches;
  clock.now += 10 * 60e3;
  wake();
  t('when switched off it does nothing', fetches === before);
}

console.log(bad ? '\n' + bad + ' FAILED' : '\nall passed');
process.exit(bad ? 1 : 0);
