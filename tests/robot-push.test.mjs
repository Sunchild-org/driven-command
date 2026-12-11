// The robot's Google side (robot/dist/Code.gs) run against fake Google services:
// reads Firestore, sends phone alerts through Firebase Cloud Messaging, and remembers what it sent.
// Run with TZ=Africa/Lagos.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

let bad = 0;
const t = (name, ok, extra = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + extra)); };

/* ---------- a session 50 minutes from now, led by Ada, not confirmed ---------- */
const pad = (n) => String(n).padStart(2, '0');
const soon = new Date(Date.now() + 50 * 60e3);
const date = soon.getFullYear() + '-' + pad(soon.getMonth() + 1) + '-' + pad(soon.getDate());
const hm = pad(soon.getHours()) + ':' + pad(soon.getMinutes());

/* Firestore REST answers wrap every value in a type tag */
const enc = (v) => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
};
const doc = (col, id, data) => ({ name: 'projects/p/databases/(default)/documents/' + col + '/' + id, fields: enc(data).mapValue.fields });

const db = {
  settings: { teams: [] },
  members: [
    doc('members', 'owner@x.com', { name: 'Samson', email: 'owner@x.com', role: 'owner' }),
    doc('members', 'ada@x.com', { name: 'Ada Obi', email: 'ada@x.com', role: 'director' })
  ],
  prayers: [doc('prayers', 'p1', { date, start: hm, end: '', title: 'Daily prayer', host: '', leads: [{ name: 'Ada', start: hm, end: '' }] })],
  tokens: [
    doc('pushTokens', 'dev-ada', { email: 'ada@x.com', token: 'tok-ada', testAt: 0 }),
    doc('pushTokens', 'dev-owner', { email: 'owner@x.com', token: 'tok-owner', testAt: Date.now() - 60e3 })
  ]
};

/* ---------- fake Google services ---------- */
const sent = [];
let fcmAnswer = () => ({ code: 200, text: '{}' });
const reply = (code, body) => ({ getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) });

function fetchOne(url, opt = {}) {
  if (url.includes('oauth2.googleapis.com')) return reply(200, { access_token: 'tok' });
  if (url.endsWith('/settings/main')) return reply(200, doc('settings', 'main', db.settings));
  if (url.includes('/members?')) return reply(200, { documents: db.members });
  if (url.includes('/pushTokens?')) return reply(200, { documents: db.tokens });
  if (url.endsWith(':runQuery')) {
    const col = JSON.parse(opt.payload).structuredQuery.from[0].collectionId;
    const docs = col === 'prayers' ? db.prayers : [];
    return reply(200, docs.map((d) => ({ document: d })));
  }
  if (url.includes('fcm.googleapis.com')) {
    const msg = JSON.parse(opt.payload).message;
    sent.push(msg);
    const a = fcmAnswer(msg);
    return reply(a.code, a.text);
  }
  throw new Error('unexpected fetch ' + url);
}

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
    get: (k) => (k in cache ? cache[k] : null),
    put: (k, v) => { cache[k] = v; },
    putAll: (o) => Object.assign(cache, o),
    remove: (k) => { delete cache[k]; }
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
  ScriptApp: { getProjectTriggers: () => [], deleteTrigger: () => {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }) }) }) }
};
const ctx = vm.createContext({ ...google, console, Date, JSON, Math, Object, Array, String, Number, Set, Map, Promise, Buffer, RegExp, Error });
vm.runInContext(readFileSync('robot/dist/Code.gs', 'utf8'), ctx);
// each call here is meant to be a full run, so the "last full run" note is cleared first
const runRobot = () => { delete props.tick; vm.runInContext('runRobot()', ctx); };

/* ---------- run 1 ---------- */
runRobot();
const toAda = sent.filter((m) => m.token === 'tok-ada');
const toOwner = sent.filter((m) => m.token === 'tok-owner');
t('Ada gets her 1-hour alert', toAda.some((m) => /begins at/.test(m.webpush.data.title)), JSON.stringify(toAda.map((m) => m.webpush.data.title)));
t('the owner hears that Ada has not confirmed', toOwner.some((m) => /Awaiting confirmation: Ada/.test(m.webpush.data.title)), JSON.stringify(toOwner.map((m) => m.webpush.data.title)));
t('the owner\'s phone gets the test it asked for', toOwner.some((m) => m.webpush.data.title === 'Alerts are on'));
const h1 = toAda.find((m) => /begins at/.test(m.webpush.data.title));
t('the alert expires if it cannot arrive in time', Number(h1.webpush.headers.TTL) > 60 && Number(h1.webpush.headers.TTL) <= 40 * 60, h1.webpush.headers.TTL);
t('alerts for one session share a tag', /^pr\|p1\|ada\|l0$/.test(h1.webpush.data.tag), h1.webpush.data.tag);
t('the robot remembers what it sent', Object.keys(props).some((k) => k.startsWith('a:')) && Object.keys(props).some((k) => k.startsWith('t:')));
t('and keeps a snapshot for spotting changes', !!props['snap:n']);

/* ---------- run 2: nothing new ---------- */
const before = sent.length;
runRobot();
t('nothing is sent twice on the next run', sent.length === before, sent.slice(before).map((m) => m.webpush.data.title).join(' / '));

/* ---------- a phone whose address is gone, and a Firebase hiccup ---------- */
db.tokens.push(doc('pushTokens', 'dev-old', { email: 'owner@x.com', token: 'tok-old', testAt: Date.now() - 30e3 }));
fcmAnswer = (m) => (m.token === 'tok-old' ? { code: 404, text: '{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}' } : { code: 200, text: '{}' });
runRobot();
t('a gone phone is remembered and skipped from now on', props['x:dev-old'] === 'tok-old');

db.prayers[0] = doc('prayers', 'p1', { date, start: hm, end: '', title: 'Daily prayer', host: '', leads: [{ name: 'Ada', start: hm, end: '' }, { name: 'Samson', start: hm, end: '' }] });
fcmAnswer = () => ({ code: 503, text: 'busy' });
const beforeBusy = sent.length;
runRobot();
t('when Firebase is busy, it tries', sent.length > beforeBusy);
fcmAnswer = () => ({ code: 200, text: '{}' });
const beforeRetry = sent.length;
runRobot();
t('and sends again on the next run', sent.slice(beforeRetry).some((m) => m.token === 'tok-owner' && /begins at|New assignment/.test(m.webpush.data.title)), JSON.stringify(sent.slice(beforeRetry).map((m) => m.webpush.data.title)));

t('the log says what happened', logs.some((l) => /Alerts: \d+ due now/.test(l)), logs[0]);
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
