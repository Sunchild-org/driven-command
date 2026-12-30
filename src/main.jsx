import { render } from 'preact';
import './styles.css';
import { initDb } from './lib/db.js';
import { initAuth } from './lib/auth.js';
import { DEMO } from './config.js';
import { App } from './app.jsx';
import { initTheme } from './lib/theme.js';

initTheme();

(async () => {
  try {
    await initDb();
    if (DEMO) { const { seedDemo } = await import('./lib/demo.js'); await seedDemo(); }
    await initAuth();
  } catch (e) {
    console.error(e);
    document.getElementById('app').innerHTML = '<div style="padding:24px;font-family:sans-serif"><h2>Driven Command could not start</h2><p>' + String(e.message || e) + '</p></div>';
    return;
  }
  const root = document.getElementById('app');
  root.innerHTML = ''; // the "Loading" words from index.html
  render(<App />, root);
})();

/* Keep the app's files on the phone so it opens with no signal (see public/sw.js). */
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
