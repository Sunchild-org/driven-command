/*
  How a phone keeps its alert address working (src/lib/push.js), on a stand-in phone: the real file, with a small copy of how
  Google's messaging library behaves, weak data included.
*/
import { build } from 'esbuild';

let bad = 0;
const t = (name, ok, extra = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra))); };
const MIN = 60e3, H = 60 * MIN;

/* ---- the stand-in phone ---- */
const clock = { now: new Date(2027, 0, 5, 12).getTime() };
const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } };
const phone = { store: {}, subscription: null, next: 0, cached: null, arrivedAt: 0, agent: 'Android' };
const google = { live: new Set(), made: 0, fail: '' }; // fail: 'lost' (done, but the answer is lost) or 'down'
const saved = {};
globalThis.phoneTest = {
  isSupported: async () => true,
  getMessaging: () => ({}),
  deleteToken: async () => {
    if (!phone.cached) return true;
    if (google.fail === 'down') throw new Error('offline');
    const known = google.live.delete(phone.cached.token);
    if (google.fail === 'lost' || !known) throw new Error('token-unsubscribe-failed');
    phone.cached = null;
    await phone.subscription?.unsubscribe();
    return true;
  },
  getToken: async () => {
    phone.subscription = phone.subscription || { id: ++phone.next, unsubscribe: async () => { google.live.delete(phone.cached?.token); phone.subscription = null; return true; } };
    if (phone.cached && phone.cached.subscription === phone.subscription.id) return phone.cached.token;
    if (google.fail) throw new Error('offline');
    const token = 'address-' + ++google.made;
    google.live.add(token);
    phone.cached = { token, subscription: phone.subscription.id };
    return token;
  },
  save: async (path, data) => { saved[path] = { ...data }; return true; },
  patch: async (path, data) => { Object.assign(saved[path] || {}, data); return true; },
  del: async (path) => { delete saved[path]; return true; }
};
globalThis.localStorage = { getItem: (k) => phone.store[k] ?? null, setItem: (k, v) => { phone.store[k] = String(v); }, removeItem: (k) => { delete phone.store[k]; } };
const registration = { pushManager: { getSubscription: async () => phone.subscription } };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, platform: 'Linux', get userAgent() { return phone.agent; }, standalone: true, serviceWorker: { register: async () => registration, ready: Promise.resolve(registration), getRegistration: async () => registration } } });
globalThis.window = { PushManager: 1, Notification: 1, matchMedia: () => ({ matches: true }) };
globalThis.Notification = { permission: 'granted', requestPermission: async () => 'granted' };
globalThis.caches = { open: async () => ({ match: async (k) => (k === './last-alert' && phone.arrivedAt ? { text: async () => String(phone.arrivedAt) } : undefined), put: async () => {}, delete: async () => {} }) };

const swap = {
  name: 'stand-ins',
  setup(b) {
    const give = (filter, name, code) => { b.onResolve({ filter }, () => ({ path: name, namespace: 'x' })); b.onLoad({ filter: new RegExp('^' + name + '$'), namespace: 'x' }, () => ({ contents: code })); };
    give(/firebase\/app/, 'app', 'export const getApp = () => ({});');
    give(/firebase\/messaging/, 'messaging', 'export const { isSupported, getMessaging, deleteToken, getToken } = phoneTest;');
    give(/\/db\.js$/, 'db', 'export const setDoc = phoneTest.save, patchDoc = phoneTest.patch, delDoc = phoneTest.del, getEngine = () => ({ patch: phoneTest.patch });');
    give(/\/config\.js$/, 'config', "export const DEMO = false, VAPID_KEY = 'v', FIREBASE_CONFIG = { apiKey: 'a', projectId: 'p' };");
  }
};
await build({ entryPoints: ['src/lib/push.js'], bundle: true, format: 'esm', outfile: '/tmp/push-test.mjs', platform: 'browser', logLevel: 'error', define: { 'import.meta.env.VITE_SHOW_ALERTS': 'undefined' }, plugins: [swap] });
const push = await import('/tmp/push-test.mjs?' + Math.random());
const ada = { email: 'ada@x.com', name: 'Ada' };
const record = () => saved[Object.keys(saved)[0]];
const works = () => !!record() && google.live.has(record().token);

/* ---- what to do, as plain rules ---- */
const now = clock.now;
const step = (x) => push.nextStep({ now, arrivedAt: 0, renewedAt: now - 5 * H, expectedAt: 0, testedAt: 0, ...x });
t('alerts are coming: nothing to do', step({ arrivedAt: now - H, expectedAt: now - 2 * H }) === 'nothing');
t('one was missed: test first, do not renew', step({ expectedAt: now - H }) === 'test');
t('the test is on its way', step({ expectedAt: now - H, testedAt: now - 5 * MIN }) === 'wait');
t('the test came: nothing to do', step({ expectedAt: now - H, testedAt: now - 5 * MIN, arrivedAt: now - 3 * MIN }) === 'nothing');
t('the test never came: renew', step({ expectedAt: now - H, testedAt: now - 20 * MIN }) === 'renew');
t('renewed since: nothing more', step({ expectedAt: now - H, testedAt: now - 20 * MIN, renewedAt: now - MIN }) === 'nothing');
t('at most one test a day', step({ expectedAt: now - H, testedAt: now - 6 * H, arrivedAt: now - 5.9 * H }) === 'nothing');
t('silent for over 3 days: test', step({ renewedAt: now - 80 * H }) === 'test');
t('at night it waits for the morning', push.nextStep({ now: new Date(2027, 0, 5, 2).getTime(), arrivedAt: 0, renewedAt: 0, expectedAt: 1, testedAt: 0 }) === 'nothing');
t('a test by hand: waiting, arrived, missing', push.testResult(now - MIN, 0, now) === 'waiting' && push.testResult(now - H, now - H / 2, now) === 'arrived' && push.testResult(now - H, 0, now) === 'missing');

/* ---- on the phone ---- */
await push.turnOnAlerts(ada);
t('turned on: the saved address works', works());

const first = record().token;
clock.now += 3 * H;
await push.checkAddress(ada, clock.now - 30 * MIN);
t('an alert was missed: a test is asked for, and the address is kept', record().testAt === clock.now && record().token === first && works());
phone.arrivedAt = clock.now + 2 * MIN; clock.now += 20 * MIN;
await push.checkAddress(ada, clock.now - 50 * MIN);
t('the test came: still the same address', record().token === first && works());

clock.now += 25 * H; google.live.delete(first); // really dead this time
await push.checkAddress(ada, clock.now - 30 * MIN); clock.now += 13 * MIN;
await push.checkAddress(ada, clock.now - 43 * MIN);
t('the test never came: a new address', record().token !== first && works(), record());

google.fail = 'lost';
await push.resetAlerts(ada).catch(() => {});
t('data drops in the middle of a renewal: it is remembered', push.isHalfRenewed() && !works());
google.fail = '';
await push.finishRenewal(ada);
t('data comes back: finished by itself', works() && !push.isHalfRenewed());
const settled = record().token;
await push.finishRenewal(ada);
t('and not done again', record().token === settled);

/* the trap in the library: cancelled at Google, but the phone never heard it */
google.live.delete(phone.cached.token);
t('the trap: this phone holds a cancelled address and believes it works', !works() && (await phoneTest.getToken()) === settled);
await push.resetAlerts(ada);
t('"Reset alerts" gets it out', works());

google.live.delete(phone.cached.token);
await push.turnOffAlerts();
t('turned off: nothing is saved', !record());
await push.turnOnAlerts(ada);
t('turned on again after the trap: a working address', works());

phone.agent = 'iPhone'; clock.now += 25 * H;
const held = record().token; google.live.delete(held);
await push.checkAddress(ada, clock.now - 30 * MIN); clock.now += 13 * MIN;
await push.checkAddress(ada, clock.now - 43 * MIN);
t('iPhone: it asks for a tap and keeps what it has', push.needsTap() && record().token === held);
await push.resetAlerts(ada);
t('after the tap it works and the question goes', works() && !push.needsTap());

console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
