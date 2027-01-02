// The built robot (robot/dist/Code.gs) with fake Google services, a clock we control, and faults we can switch on.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { doc, runQuery } from './fake-firestore.mjs';

/* a joined notification is read back as the alerts inside it, so each can be checked on its own */
const unjoin = ({ title, body }) => {
  if (!/^\d+ alerts for you$/.test(title)) return [{ title, body }];
  if (body.startsWith('• ')) return body.split('\n').map((line) => ({ title: line.slice(2), body: '' }));
  return body.split('\n\n').map((part) => {
    const [first, ...rest] = part.split('\n');
    return { title: first, body: rest.join('\n') };
  });
};
export { doc };
const pad = (n) => String(n).padStart(2, '0');

export function makeRobot(db, start) {
  const clock = { now: start };
  class FakeDate extends Date {
    constructor(...a) { if (a.length === 0) super(clock.now); else super(...a); }
    static now() { return clock.now; }
  }
  const r = {
    clock, db, sent: [], logs: [], props: {}, cache: {}, wakeEvery: [], order: [],
    count: { reads: 0, fetches: 0, fullRuns: 0, calendarReads: 0, events: 0, looks: 0 },
    fault: {}, // down: Firestore answers 503 · push(msg): an answer to give instead of 200 · slowCalendar: ms per invite
    calendar: [], mail: [], checks: 0
  };
  const reply = (code, body) => ({ getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  const listed = (docs) => { r.count.reads += Math.max(1, docs.length); return docs; };

  function fetchOne(url, opt = {}) {
    r.count.fetches++;
    if (url.includes('oauth2.googleapis.com')) return reply(200, { access_token: 'tok' });
    if (url.includes('fcm.googleapis.com')) {
      const { validate_only: isCheck, message: { token, webpush } } = JSON.parse(opt.payload);
      const answer = r.fault.push && r.fault.push(token, webpush.data);
      if (answer) return reply(answer[0], answer[1]);
      if (isCheck) { r.checks++; return reply(200, '{}'); }
      r.order.push('push');
      unjoin(webpush.data).forEach((one) => r.sent.push({ at: clock.now, token, ...webpush.data, ...one }));
      return reply(200, '{}');
    }
    if (r.fault.down) return reply(503, 'unavailable');
    if (url.endsWith('/settings/main')) return reply(200, listed([doc('settings', 'main', db.settings || { teams: [] })])[0]);
    if (url.includes('/members?')) return reply(200, { documents: listed(db.members) });
    if (url.includes('/pushTokens?')) return reply(200, { documents: listed(db.pushTokens) });
    const one = /\/programmes\/([^/?]+)$/.exec(url);
    if (one) {
      const found = db.programmes.find((d) => d.name.endsWith('/' + one[1]));
      return found ? reply(200, listed([found])[0]) : reply(404, 'not found');
    }
    if (url.endsWith(':runQuery')) {
      const query = JSON.parse(opt.payload).structuredQuery;
      const col = query.from[0].collectionId;
      if (col === 'prayers' && !query.limit) r.count.fullRuns++;
      if (col === 'prayers' && query.limit) r.count.looks++;
      const found = runQuery(db[col], query);
      listed(found);
      return reply(200, found);
    }
    return reply(404, 'no such document');
  }

  const calendar = {
    getEvents: () => { r.count.calendarReads++; return r.calendar; },
    getEventById: (id) => r.calendar.find((e) => e.getId() === id) || null,
    createEvent: (title, from, to) => {
      if (r.fault.beforeInvite) r.fault.beforeInvite();
      clock.now += r.fault.slowCalendar || 0;
      r.order.push('calendar');
      const tags = {};
      const now = { title, from, to };
      const id = 'e' + ++r.count.events;
      const event = {
        getId: () => id, getTitle: () => now.title, getStartTime: () => now.from, getEndTime: () => now.to,
        getTag: (k) => tags[k], setTag: (k, v) => { tags[k] = v; },
        deleteEvent: () => { r.calendar = r.calendar.filter((e) => e !== event); }, setTime: (a, z) => { now.from = a; now.to = z; }, setTitle: (x) => { now.title = x; }
      };
      r.calendar.push(event);
      return event;
    }
  };
  const { props, cache } = r;
  const google = {
    UrlFetchApp: { fetch: fetchOne, fetchAll: (reqs) => reqs.map((q) => fetchOne(q.url, q)) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (k in props ? props[k] : null),
      getProperties: () => ({ ...props }),
      setProperty: (k, v) => { props[k] = String(v); },
      setProperties: (o) => Object.entries(o).forEach(([k, v]) => { props[k] = String(v); }),
      deleteProperty: (k) => { delete props[k]; }
    }) },
    CacheService: { getScriptCache: () => ({
      get: (k) => (cache[k] && cache[k].until > clock.now ? cache[k].v : null),
      put: (k, v, s) => { cache[k] = { v, until: clock.now + s * 1000 }; },
      putAll: (o, s) => Object.entries(o).forEach(([k, v]) => { cache[k] = { v, until: clock.now + s * 1000 }; }),
      remove: (k) => { delete cache[k]; }
    }) },
    Utilities: {
      base64EncodeWebSafe: (x) => Buffer.from(typeof x === 'string' ? x : Buffer.from(x)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      computeRsaSha256Signature: () => Buffer.from('signature'),
      computeDigest: (_alg, text) => [...createHash('md5').update(text).digest()],
      DigestAlgorithm: { MD5: 'MD5' },
      formatDate: (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
    },
    Session: { getScriptTimeZone: () => 'Africa/Lagos' },
    CalendarApp: { getCalendarsByName: () => [calendar] },
    MailApp: { sendEmail: (m) => { if (r.fault.noMail) throw new Error('not allowed'); r.mail.push(m); }, getRemainingDailyQuota: () => 100 },
    Logger: { log: (s) => r.logs.push(s) },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger: () => {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: (n) => ({ create: () => { r.wakeEvery.push(n); } }) }) }) }
  };
  props.SERVICE_ACCOUNT = JSON.stringify({ client_email: 'robot@p.iam', private_key: 'k', project_id: 'driven-command' });
  props.ENABLED = 'yes';
  const ctx = vm.createContext({ ...google, console, Date: FakeDate });
  vm.runInContext(readFileSync(process.env.ROBOT || 'robot/dist/Code.gs', 'utf8'), ctx);

  r.wake = () => { try { vm.runInContext('runRobot()', ctx); } catch (e) { r.failed = e.message; } };
  /** Wake every minute up to `until`; `each(time)` runs before each wake-up. */
  r.runTo = (until, each) => {
    while (clock.now < until) {
      clock.now += 60e3;
      if (each) each(clock.now);
      r.wake();
    }
  };
  r.titles = (token) => r.sent.filter((s) => s.token === token).map((s) => s.title);
  return r;
}
