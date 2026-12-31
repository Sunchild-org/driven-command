import { render } from 'preact';
import './styles.css';
import { initDb } from './lib/db.js';
import { initAuth } from './lib/auth.js';
import { DEMO } from './config.js';
import { App } from './app.jsx';
import { Safety } from './safety.jsx';
import { initTheme } from './lib/theme.js';

initTheme();

(async () => {
  try {
    await initDb();
    if (DEMO) { const { seedDemo } = await import('./lib/demo.js'); await seedDemo(); }
    await initAuth();
  } catch (e) {
    console.error(e);
    const root = document.getElementById('app');
    root.innerHTML = '<div style="margin:30vh 24px 0;text-align:center;font:500 16px/1.5 system-ui,sans-serif"><p><b>Driven Command could not start.</b><br>Check your data, then try again.</p><button class="btn pri">Try again</button></div>';
    root.querySelector('button').onclick = () => location.reload();
    return;
  }
  const root = document.getElementById('app');
  root.innerHTML = ''; // the "Loading" words from index.html
  render(<Safety><App /></Safety>, root);
})();

/* Keep the app's files on the phone so it opens with no signal (see public/sw.js). */
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

/* A phone can keep the app open for days. When it comes back to the front, a newer version is opened, unless someone is in the middle of something. */
const scriptOf = (html) => (/assets\/index-[\w-]+\.js/.exec(html) || [''])[0];
const mine = scriptOf(document.documentElement.innerHTML);
let lastLook = Date.now();
const lookForUpdate = async () => {
  if (document.visibilityState !== 'visible' || !mine || Date.now() - lastLook < 30 * 60e3) return;
  lastLook = Date.now();
  try {
    const theirs = scriptOf(await (await fetch('./index.html', { cache: 'no-store' })).text());
    const isBusy = document.querySelector('.scrim') || /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName);
    if (theirs && theirs !== mine && !isBusy) location.reload();
  } catch (e) { /* no signal: next time */ }
};
document.addEventListener('visibilitychange', lookForUpdate);

/* A part of an older version that is no longer on the site: open the new one, once. */
addEventListener('vite:preloadError', () => {
  if (!navigator.onLine || sessionStorage.getItem('dc-reloaded')) return;
  sessionStorage.setItem('dc-reloaded', '1');
  location.reload();
});
