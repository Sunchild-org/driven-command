// The service worker shows a robot alert and opens the right page when it is tapped.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let bad = 0;
const t = (name, ok, extra = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + extra)); };

const listeners = {};
const shown = [];
let opened = null;
const self = {
  addEventListener: (type, fn) => { listeners[type] = fn; },
  registration: { scope: 'https://sunchild-org.github.io/driven-command/', showNotification: async (title, opts) => shown.push({ title, ...opts }) },
  clients: { matchAll: async () => [], openWindow: async (url) => { opened = url; } }
};
const noted = {};
const caches = { open: async (name) => ({ put: async (key, res) => { noted[name + key] = res.text; } }) };
vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, caches, Date, fetch: () => {}, location: { origin: 'x' }, URL, Response: class { constructor(text) { this.text = text; } } });

const waits = [];
const event = (json) => ({ data: { json: () => json, text: () => JSON.stringify(json) }, waitUntil: (p) => waits.push(p) });

listeners.push(event({ data: { title: "You're on in 10 minutes", body: 'Daily prayer at 10pm.', url: '#/', tag: 'pr|p1|ada|l0' }, from: '123', fcmMessageId: 'm1' }));
await Promise.all(waits);
t('an FCM data message is shown', shown[0] && shown[0].title === "You're on in 10 minutes" && shown[0].body === 'Daily prayer at 10pm.');
t('it uses the app icon and the anchor badge', shown[0].icon === './icon-192.png' && shown[0].badge === './anchor.png');
t('alerts for the same session replace each other', shown[0].tag === 'pr|p1|ada|l0' && shown[0].renotify === true);

t('the phone writes down that an alert arrived', Math.abs(Number(noted['dc-alerts./last-alert']) - Date.now()) < 5000, JSON.stringify(noted));

listeners.push(event({}));
await Promise.all(waits);
t('an empty message still shows something', shown[1] && shown[1].title === 'Driven Command');

let closed = false;
listeners.notificationclick({ notification: { close: () => { closed = true; }, data: { url: '#/reminders' } }, waitUntil: (p) => waits.push(p) });
await Promise.all(waits);
t('tapping opens the app on the right page', closed && opened === 'https://sunchild-org.github.io/driven-command/#/reminders', opened);

console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
