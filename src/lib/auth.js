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
  try { await authMod.getRedirectResult(auth); } catch (e) { console.warn(e); }
  authMod.onAuthStateChanged(auth, (u) => {
    current = u ? { uid: u.uid, email: (u.email || '').toLowerCase(), displayName: u.displayName || '', photo: u.photoURL || '' } : null;
    subs.forEach((f) => f(current));
  });
}

export const onUser = (f) => { subs.add(f); if (current !== undefined) f(current); return () => subs.delete(f); };

export async function signIn() {
  if (DEMO) return;
  const p = new authMod.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try {
    await authMod.signInWithPopup(auth, p);
  } catch (e) {
    if (/popup-blocked|popup-closed-by-user|cancelled-popup|operation-not-supported/.test(e.code || '')) {
      if (e.code === 'auth/popup-closed-by-user') return;
      await authMod.signInWithRedirect(auth, p);
    } else throw e;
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
