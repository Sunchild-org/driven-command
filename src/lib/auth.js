// Google sign-in. In demo mode a pretend user is used and the role can be switched to preview each view.
import { DEMO } from '../config.js';
import { getEngine, countUnsent } from './db.js';

let authMod = null, auth = null;
const subs = new Set();
let current = undefined; // undefined = still loading, null = signed out

const DEMO_KEY = 'driven-command-demo-user';
const demoUser = () => {
  let u = null;
  try { u = JSON.parse(localStorage.getItem(DEMO_KEY)); } catch (e) {}
  return u || { uid: 'demo-owner', email: 'owner@demo.local', displayName: 'Demo Owner' };
};

export async function initAuth() {
  if (DEMO) {
    current = demoUser();
    subs.forEach((f) => f(current));
    return;
  }
  authMod = await import('firebase/auth');
  const app = getEngine().app;
  const known = signedInBefore();
  /* Google's pop-up scripts are only needed to sign in. Someone already signed in must not wait for them on weak data. */
  auth = known
    ? authMod.initializeAuth(app, { persistence: [authMod.indexedDBLocalPersistence, authMod.browserLocalPersistence] })
    : authMod.getAuth(app);
  const release = capGoogleChecks();
  authMod.onAuthStateChanged(auth, (u) => {
    release();
    if (u) { if (!current) countUnsent(); remember('1'); }
    else if (known) { remember(''); location.reload(); return; } // signed out elsewhere: start again, ready for the pop-up
    current = u ? { uid: u.uid, email: (u.email || '').toLowerCase(), displayName: u.displayName || '', photo: u.photoURL || '' } : null;
    subs.forEach((f) => f(current));
  });
}

const KNOWN = 'dc-signed-in';
const signedInBefore = () => { try { return localStorage.getItem(KNOWN) === '1'; } catch (e) { return false; } };
const remember = (v) => { try { v ? localStorage.setItem(KNOWN, v) : localStorage.removeItem(KNOWN); } catch (e) { /* private mode */ } };

/** While the app opens, Google gets 5 seconds to confirm the saved sign-in. No answer counts as no connection, and the app opens with it. */
function capGoogleChecks() {
  const real = window.fetch;
  window.fetch = (url, options) => (/identitytoolkit|securetoken/.test(String(url && url.url ? url.url : url))
    ? Promise.race([real(url, options), new Promise((_, no) => setTimeout(() => no(new TypeError('No answer from Google')), 5000))])
    : real(url, options));
  return () => { window.fetch = real; };
}

export const onUser = (f) => { subs.add(f); if (current !== undefined) f(current); return () => subs.delete(f); };

/* What to tell someone when Google's window could not open. (The redirect way of signing in cannot work on GitHub Pages.) */
const SIGN_IN_HELP = {
  'auth/popup-blocked': 'This browser blocked the Google window. Allow pop-ups for this site, then tap the button again. If you opened the link inside another app, use its menu to open it in Chrome or Safari.',
  'auth/operation-not-supported-in-this-environment': 'This browser cannot open Google sign-in. Open the app in Chrome (Android) or Safari (iPhone).',
  'auth/web-storage-unsupported': 'This browser is blocking storage. Open the app in Chrome or Safari, not in a private window.',
  'auth/network-request-failed': 'No connection. Check your data, then tap the button again.',
  'auth/internal-error': 'Google could not be reached. Check your data, then tap the button again.'
};
const CLOSED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];

/** Opens Google's sign-in window. Closing it is not an error; anything else throws words the person can act on. */
export async function signIn() {
  if (DEMO) return;
  const p = new authMod.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try {
    await authMod.signInWithPopup(auth, p);
  } catch (e) {
    if (CLOSED.includes(e.code)) return;
    throw new Error(SIGN_IN_HELP[e.code] || 'Google sign-in did not finish. Try again. (' + (e.code || e.message) + ')');
  }
}

export async function signOut() {
  if (DEMO) return;
  // Alerts are for the person signed in, so this phone stops getting theirs.
  const { turnOffAlerts, alertState } = await import('./push.js');
  if (alertState() === 'on') await Promise.race([turnOffAlerts(), new Promise((r) => setTimeout(r, 5000))]).catch(() => {});
  // Clear the data saved on this phone, so the next person to sign in here sees nothing of it.
  const eng = getEngine();
  if (eng && eng.wipe) await eng.wipe().catch(() => {});
  await authMod.signOut(auth);
  remember('');
  location.reload();
}

/** Demo only: pretend to be someone else to preview their view. */
export function demoAs(user) {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(user)); } catch (e) {}
  current = user;
  subs.forEach((f) => f(current));
}
