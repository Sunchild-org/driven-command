/* The calendar robot, the Google side. Runs inside Google Apps Script (free). See robot/README.md for setup. */
import { decodeDoc, wantedInvites, planSync } from './core.js';

const PROPS = () => PropertiesService.getScriptProperties();
const MAX_CHANGES = 40; // per run, to stay far inside Google's daily limits

function sa() { const t = PROPS().getProperty('SERVICE_ACCOUNT'); if (!t) throw new Error('SERVICE_ACCOUNT is not set. See the setup steps.'); return JSON.parse(t); }

function token() {
  const cache = CacheService.getScriptCache(), hit = cache.get('fs-token');
  if (hit) return hit;
  const k = sa(), now = Math.floor(Date.now() / 1000);
  const b64 = (o) => Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, '');
  const input = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: k.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(input, k.private_key)).replace(/=+$/, '');
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: input + '.' + sig }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Could not sign in to Firebase: ' + r.getContentText().slice(0, 200));
  const t = JSON.parse(r.getContentText()).access_token;
  cache.put('fs-token', t, 3000);
  return t;
}

const base = () => 'https://firestore.googleapis.com/v1/projects/' + sa().project_id + '/databases/(default)/documents';
const call = (url, opt) => {
  const r = UrlFetchApp.fetch(url, Object.assign({ headers: { Authorization: 'Bearer ' + token() }, muteHttpExceptions: true }, opt || {}));
  if (r.getResponseCode() >= 300) throw new Error('Firebase said ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
};
const getDoc = (path) => decodeDoc(call(base() + '/' + path));
const iso = (d) => Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
const daysAgo = (n) => iso(new Date(Date.now() - n * 864e5));

function listCol(col) {
  const out = []; let page = '';
  do {
    const r = call(base() + '/' + col + '?pageSize=300' + (page ? '&pageToken=' + page : ''));
    (r.documents || []).forEach((d) => out.push(decodeDoc(d)));
    page = r.nextPageToken || '';
  } while (page);
  return out;
}
function queryCol(col, field, from) {
  const r = call(base() + ':runQuery', { method: 'post', contentType: 'application/json', payload: JSON.stringify({ structuredQuery: { from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: from } } } } }) });
  return r.filter((x) => x.document).map((x) => decodeDoc(x.document));
}

function readPlan() {
  return { settings: getDoc('settings/main'), members: listCol('members'), progs: queryCol('programmes', 'start', daysAgo(60)), prayers: queryCol('prayers', 'date', daysAgo(1)) };
}

function readCalendar(cal) {
  const from = new Date(Date.now() - 36 * 3600e3), to = new Date(Date.now() + 3 * 864e5);
  return cal.getEvents(from, to).filter((e) => e.getTag('dckey')).map((e) => ({ eventId: e.getId(), key: e.getTag('dckey'), start: e.getStartTime().getTime(), end: e.getEndTime().getTime(), title: e.getTitle(), ev: e }));
}

/** One pass: read the plan, compare with the calendar, send or update invites. `dry` only reports. */
function sync(dry) {
  const { wanted, skipped } = wantedInvites(readPlan());
  const cal = CalendarApp.getCalendarsByName("Driven sessions")[0] || CalendarApp.createCalendar("Driven sessions");
  const existing = readCalendar(cal);
  const plan = planSync(existing, wanted);
  const log = ['wanted ' + wanted.length + ', on calendar ' + existing.length, 'create ' + plan.create.length + ', update ' + plan.update.length + ', cancel ' + plan.remove.length];
  if (skipped.length) log.push('no email for: ' + skipped.join(', '));
  if (dry) { plan.create.slice(0, 10).forEach((w) => log.push('  would invite ' + w.email + ' to ' + w.title)); Logger.log(log.join('\n')); return; }
  let n = 0;
  const room = () => n++ < MAX_CHANGES;
  plan.remove.forEach((e) => { if (room()) { existing.find((x) => x.key === e.key).ev.deleteEvent(); } });
  plan.update.forEach((w) => { if (room()) { const e = existing.find((x) => x.eventId === w.eventId).ev; e.setTime(new Date(w.start), new Date(w.end)); e.setTitle(w.title); } });
  plan.create.forEach((w) => { if (room()) { const e = cal.createEvent(w.title, new Date(w.start), new Date(w.end), { description: w.description, guests: w.email, sendInvites: true }); e.setTag('dckey', w.key); } });
  if (n > MAX_CHANGES) log.push('more changes are waiting; they will go on the next run');
  Logger.log(log.join('\n'));
}

// The three functions you run from the Apps Script editor:
globalThis.testRun = () => sync(true);   // shows what it WOULD do. Sends nothing.
globalThis.runRobot = () => { if (PROPS().getProperty('ENABLED') !== 'yes') { Logger.log('Robot is switched off (ENABLED is not "yes").'); return; } sync(false); };
globalThis.startRobot = () => {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('runRobot').timeBased().everyMinutes(10).create();
  PROPS().setProperty('ENABLED', 'yes');
  Logger.log('Robot started: it checks the plan every 10 minutes.');
};
globalThis.stopRobot = () => { ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t)); PROPS().setProperty('ENABLED', 'no'); Logger.log('Robot stopped.'); };
