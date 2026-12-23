/*
  Phone alerts (web push), the phone's side.

  When someone taps "Turn on alerts", the phone asks Firebase Cloud Messaging for
  an address (a "token") and we save it in pushTokens/{deviceId}. The calendar
  robot reads those tokens every 5 minutes and sends the alerts.
  The alerts themselves are shown by public/sw.js, even when the app is closed.

  One document per phone, so a person with two phones gets alerts on both.
*/
import { DEMO, VAPID_KEY } from '../config.js';
import { setDoc, patchDoc, delDoc } from './db.js';
import { lower } from './util.js';

const DEVICE_KEY = 'dc-device-id';
const ON_KEY = 'dc-push-on';
const SEEN_EVERY = 24 * 3600e3; // the "last seen" date is refreshed at most once a day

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
  if (DEMO) return 'demo';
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

async function currentToken() {
  const { m, messaging: msg } = await messaging();
  const registration = await navigator.serviceWorker.ready;
  const options = { serviceWorkerRegistration: registration };
  if (VAPID_KEY) options.vapidKey = VAPID_KEY;
  return m.getToken(msg, options);
}

async function saveToken(token, user) {
  const now = Date.now();
  await setDoc(tokenPath(deviceId()), {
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
}

/** Must be called from a tap: phones only show the permission question after a tap. */
export async function turnOnAlerts(user) {
  const answer = await Notification.requestPermission();
  if (answer !== 'granted') throw new Error(answer === 'denied' ? 'blocked' : 'not-now');
  const token = await currentToken();
  if (!token) throw new Error('No alert address came back. Check your data connection and try again.');
  await saveToken(token, user);
}

export async function turnOffAlerts() {
  try {
    const { m, messaging: msg } = await messaging();
    await m.deleteToken(msg);
  } catch (e) {
    /* already gone; the saved token is removed below either way */
  }
  await delDoc(tokenPath(deviceId()));
  store.del(ON_KEY);
}

/** Ask the robot to send this phone a test alert. It arrives within about 5 minutes. */
export async function requestTest() {
  await patchDoc(tokenPath(deviceId()), { testAt: Date.now() });
}

/**
 * On every app start: if alerts are on, make sure the saved token is still the
 * phone's current one (browsers sometimes renew it), and mark the phone as seen
 * at most once a day so Operations can tell which phones are still active.
 */
export async function refreshAlerts(user) {
  if (alertState() !== 'on' || !user || !user.email) return;
  try {
    const token = await currentToken();
    if (!token) return;
    /* a new address, or someone else now signs in on this phone: save it under the right person */
    if (token !== store.get(ON_KEY) || store.get(ON_KEY + '-email') !== lower(user.email)) {
      await saveToken(token, user);
      return;
    }
    const lastSeen = Number(store.get(ON_KEY + '-seen')) || 0;
    if (Date.now() - lastSeen > SEEN_EVERY) {
      await patchDoc(tokenPath(deviceId()), { seen: Date.now(), name: user.name || '' });
      store.set(ON_KEY + '-seen', String(Date.now()));
    }
  } catch (e) {
    /* no signal or a browser hiccup: try again next time the app opens */
  }
}
