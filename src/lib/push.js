/*
  Phone alerts (web push), the phone's side.

  When someone taps "Turn on alerts", the phone asks Firebase Cloud Messaging for
  an address (a "token") and we save it in pushTokens/{deviceId}. The calendar
  robot reads those tokens and sends the alerts.
  The alerts themselves are shown by public/sw.js, even when the app is closed.

  One document per phone, so a person with two phones gets alerts on both.
*/
import { DEMO, FIREBASE_CONFIG, VAPID_KEY } from '../config.js';
import { setDoc, patchDoc, delDoc, getEngine } from './db.js';
import { lower } from './util.js';

const DEVICE_KEY = 'dc-device-id';
const ON_KEY = 'dc-push-on';
const SEEN_EVERY = 10 * 60e3; // "last opened" is saved at most once in ten minutes

export const tokenPath = (deviceId) => 'pushTokens/' + deviceId;

const store = {
  get(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  },
  set(k, v) {
    try { localStorage.setItem(k, v); } catch (e) { /* private mode */ }
  },
  del(k) {
    try { localStorage.removeItem(k); } catch (e) { /* private mode */ }
  }
};

export function deviceId() {
  let id = store.get(DEVICE_KEY);
  if (!id) {
    id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    store.set(DEVICE_KEY, id);
  }
  return id;
}

export const isIphone = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const isInstalled = () =>
  (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

const platform = () => (isIphone() ? 'iphone' : /Android/i.test(navigator.userAgent) ? 'android' : 'computer');

/**
 * Where this phone stands:
 *   'demo'        demo mode, no real alerts
 *   'add-to-home' iPhone: must be added to the Home Screen first
 *   'unsupported' this browser cannot get alerts
 *   'blocked'     the person said no to notifications (fix it in phone settings)
 *   'on'          alerts are on for this phone
 *   'off'         can be turned on
 */
export function alertState() {
  if (DEMO) return import.meta.env.VITE_SHOW_ALERTS ? 'on' : 'demo'; // the setting is for tests/alerts-page.py
  if (isIphone() && !isInstalled()) return 'add-to-home';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission === 'granted' && store.get(ON_KEY)) return 'on';
  return 'off';
}

async function messaging() {
  const { getApp } = await import('firebase/app');
  const m = await import('firebase/messaging');
  if (!(await m.isSupported())) throw new Error('This browser cannot get alerts.');
  return { m, messaging: m.getMessaging(getApp()) };
}

/** A phone on weak data must not leave someone looking at "One moment…" for ever. */
const inTime = (work, ms = 25e3) => Promise.race([
  work,
  new Promise((_, no) => setTimeout(() => no(new Error('Your data is weak, so this did not finish. Try again in a better spot.')), ms))
]);

/* Checking, repairing, resetting and turning off all change this phone's address, so they run one after another.
   Side by side, the address of one could be saved after another had already cancelled it. */
let queue = Promise.resolve();
const inTurn = (job) => {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
};

async function currentToken() {
  const { m, messaging: msg } = await messaging();
  await navigator.serviceWorker.register('./sw.js'); // does nothing when it is already there
  const registration = await navigator.serviceWorker.ready;
  const options = { serviceWorkerRegistration: registration };
  if (VAPID_KEY) options.vapidKey = VAPID_KEY;
  return m.getToken(msg, options);
}

/**
 * Leaves a note for public/sw.js, which receives the alerts: where to report that one arrived, and for whom.
 * The saved address must already exist, so a phone that was removed is never added back.
 */
async function setReporting(user) {
  const { apiKey, projectId } = FIREBASE_CONFIG;
  const note = {
    email: lower(user.email),
    userKey: 'firebase:authUser:' + apiKey + ':[DEFAULT]',
    renewUrl: 'https://securetoken.googleapis.com/v1/token?key=' + apiKey,
    saveUrl: 'https://firestore.googleapis.com/v1/projects/' + projectId + '/databases/(default)/documents/' + tokenPath(deviceId()) +
      '?updateMask.fieldPaths=got&currentDocument.exists=true'
  };
  await (await caches.open('dc-alerts')).put('./report-to', new Response(JSON.stringify(note)));
}
const stopReporting = async () => (await caches.open('dc-alerts')).delete('./report-to');

function saveToken(token, user) {
  setReporting(user).catch(() => {});
  const now = Date.now();
  setDoc(tokenPath(deviceId()), {
    email: lower(user.email),
    name: user.name || '',
    token,
    platform: platform(),
    at: now,
    seen: now,
    testAt: 0
  });
  store.set(ON_KEY, token);
  store.set(ON_KEY + '-seen', String(now));
  store.set(ON_KEY + '-email', lower(user.email));
  store.set(ON_KEY + '-renewed', String(now));
  store.del(ON_KEY + '-ask');
}

/** Must be called from a tap: phones only show the permission question after a tap. */
export async function turnOnAlerts(user) {
  const answer = await Notification.requestPermission();
  if (answer !== 'granted') throw new Error(answer === 'denied' ? 'blocked' : 'not-now');
  await inTurn(() => inTime((async () => {
    const token = await currentToken();
    if (!token) throw new Error('No alert address came back. Check your data connection and try again.');
    saveToken(token, user);
  })()));
}

export const turnOffAlerts = () => inTurn(turnOff);
async function turnOff() {
  stopReporting().catch(() => {});
  delDoc(tokenPath(deviceId())); // first: on weak data the next step can take longer than signing out waits
  try {
    const { m, messaging: msg } = await messaging();
    await m.deleteToken(msg);
  } catch (e) {
    /* already gone; the robot stops either way, because the saved token is removed */
  }
  store.del(ON_KEY);
}

/** When an alert last reached this phone (0 when none has). The service worker writes it down. */
export async function lastAlertAt() {
  try {
    const note = await (await caches.open('dc-alerts')).match('./last-alert');
    return note ? Number(await note.text()) || 0 : 0;
  } catch (e) {
    return 0;
  }
}

/** The robot answers a test within a minute or two, and at most about 5 minutes. */
export const TEST_WAIT = 6 * 60e3;

/** How a test is going: 'none' (not asked lately), 'waiting', 'arrived' or 'missing'. */
export function testResult(askedAt, arrivedAt, now = Date.now()) {
  if (!askedAt || now - askedAt > 24 * 3600e3) return 'none';
  if (arrivedAt >= askedAt) return 'arrived';
  return now - askedAt < TEST_WAIT ? 'waiting' : 'missing';
}

/** Give this phone a new alert address. If the connection drops halfway, refreshAlerts finishes it the next time the app opens. */
export const resetAlerts = (user) => inTurn(() => inTime(reset(user)));
async function reset(user) {
  const { m, messaging: msg } = await messaging();
  await m.deleteToken(msg);
  const token = await currentToken();
  if (!token) throw new Error('No alert address came back.');
  saveToken(token, user);
}

const QUIET_DAYS = 3;

/**
 * Does this phone's address need renewing? Yes when an alert that was due (`expectedAt`) never came,
 * or when nothing at all has come for a few days. A renewal is not repeated for the same reason.
 */
export function needsRepair({ now, arrivedAt, renewedAt, expectedAt = 0 }) {
  const lastGood = Math.max(arrivedAt, renewedAt);
  return expectedAt > lastGood || now - lastGood > QUIET_DAYS * 24 * 3600e3;
}

let repairing = false;

/** True when this phone looks dead but needs a tap to repair (see repairIfNeeded). */
export const needsTap = () => store.get(ON_KEY + '-ask') === '1';

/**
 * Run when the app opens: renews the address by itself when it looks dead.
 * `expectedAt`: when this person's last session alert was due.
 * An iPhone may refuse a new address without a tap, so there it asks on the home screen instead of risking a working one.
 */
export async function repairIfNeeded(user, expectedAt) {
  if (repairing || alertState() !== 'on' || !navigator.onLine) return false;
  const arrivedAt = await lastAlertAt();
  const renewedAt = Number(store.get(ON_KEY + '-renewed')) || 0;
  if (isIphone()) {
    if (expectedAt > Math.max(arrivedAt, renewedAt)) store.set(ON_KEY + '-ask', '1');
    return false;
  }
  if (!needsRepair({ now: Date.now(), arrivedAt, renewedAt, expectedAt })) return false;
  repairing = true;
  try {
    await resetAlerts(user);
    return true;
  } catch (e) {
    return false; // tried again the next time the app opens
  } finally {
    repairing = false;
  }
}

/** Tells the owner's People page when this phone last got an alert. */
async function shareLastAlert() {
  const got = await lastAlertAt();
  if (!got || got <= (Number(store.get(ON_KEY + '-got')) || 0)) return;
  await getEngine().patch(tokenPath(deviceId()), { got });
  store.set(ON_KEY + '-got', String(got));
}

/** Ask the robot to send this phone a test alert. */
export async function requestTest() {
  const now = Date.now();
  return patchDoc(tokenPath(deviceId()), { testAt: now, at: now });
}

/**
 * On every app start: if alerts are on, make sure the saved token is still the
 * phone's current one (browsers sometimes renew it), and note that the app was opened.
 */
export const refreshAlerts = (user) => inTurn(() => inTime(refresh(user)).catch(() => {}));
async function refresh(user) {
  if (alertState() !== 'on' || !user || !user.email) return;
  try {
    const token = await currentToken();
    if (!token) return;
    /* a new address, or someone else now signs in on this phone: save it under the right person */
    if (token !== store.get(ON_KEY) || store.get(ON_KEY + '-email') !== lower(user.email)) {
      saveToken(token, user);
      return;
    }
    await setReporting(user).catch(() => {});
    await noteOpened(user);
    await shareLastAlert();
  } catch (e) {
    /* no signal or a browser hiccup: try again next time the app opens */
  }
}

/**
 * The app was opened, or came back to the screen: keep the time, so Operations can see who is using it.
 * Only phones with alerts on have a record to keep it in. It is never worth an error message, so a failure stays quiet.
 */
export async function noteOpened(user) {
  if (alertState() !== 'on' || store.get(ON_KEY + '-email') !== lower(user.email)) return;
  const now = Date.now();
  const lastSaved = Number(store.get(ON_KEY + '-seen')) || 0;
  if (now - lastSaved < SEEN_EVERY) return;
  store.set(ON_KEY + '-seen', String(now));
  await getEngine().patch(tokenPath(deviceId()), { seen: now, name: user.name || '' }).catch(() => {});
}
