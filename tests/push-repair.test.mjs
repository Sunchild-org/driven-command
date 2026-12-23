// When a phone renews its own alert address (src/lib/push.js). Pure rules only; the phone parts need a real phone.
import { build } from 'esbuild';
await build({ entryPoints: ['src/lib/push.js'], bundle: true, format: 'esm', outfile: '/tmp/push-test.mjs', platform: 'browser', logLevel: 'error', define: { 'import.meta.env.VITE_SHOW_ALERTS': 'undefined' }, external: ['firebase/*'],
  banner: { js: "globalThis.location = { search: '?demo' }; globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {} };" } });
const { needsRepair, testResult } = await import('/tmp/push-test.mjs');

let bad = 0;
const t = (name, ok) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name); };
const H = 3600e3, now = 1e12;

t('an alert that came: leave it alone', !needsRepair({ now, arrivedAt: now - H, renewedAt: 0, expectedAt: now - 2 * H }));
t('an alert that was due and never came: renew', needsRepair({ now, arrivedAt: now - 30 * H, renewedAt: 0, expectedAt: now - 2 * H }));
t('renewed since then: do not renew again', !needsRepair({ now, arrivedAt: now - 30 * H, renewedAt: now - H, expectedAt: now - 2 * H }));
t('nothing at all for over 3 days: renew', needsRepair({ now, arrivedAt: now - 80 * H, renewedAt: now - 80 * H }));
t('a quiet two days is normal', !needsRepair({ now, arrivedAt: now - 48 * H, renewedAt: 0 }));
t('a phone from before this version renews once', needsRepair({ now, arrivedAt: 0, renewedAt: 0 }) && !needsRepair({ now, arrivedAt: 0, renewedAt: now }));
t('a test: waiting, arrived, missing', testResult(now - H / 60, 0, now) === 'waiting' && testResult(now - H, now - H / 2, now) === 'arrived' && testResult(now - H, 0, now) === 'missing');
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
