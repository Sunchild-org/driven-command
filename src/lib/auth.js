// Google sign-in. In demo mode a pretend user is used and the role can be switched to preview each view.
import { DEMO } from '../config.js';
import { getEngine } from './db.js';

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
  auth = authMod.getAuth(getEngine().app);
  try { await authMod.setPersistence(auth, authMod.browserLocalPersistence); } catch (e) {}
  authMod.onAuthStateChanged(auth, (u) => {
    current = u ? { uid: u.uid, email: (u.email || '').toLowerCase(), displayName: u.displayName || '', photo: u.photoURL || '' } : null;
    subs.forEach((f) => f(current));
  });
}

export const onUser = (f) => { subs.add(f); if (current !== undefined) f(current); return () => subs.delete(f); };

/* What to tell someone when Google's window could not open. (The redirect way of signing in cannot work on GitHub Pages.) */
const SIGN_IN_HELP = {
  'auth/popup-blocked': 'This browser blocked the Google window. Allow pop-ups for this site, then tap the button again.',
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
  location.reload();
}

/** Demo only: pretend to be someone else to preview their view. */
export function demoAs(user) {
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(user)); } catch (e) {}
  current = user;
  subs.forEach((f) => f(current));
}
