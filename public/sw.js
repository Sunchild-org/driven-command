/*
  Driven Command: keeps the app's own files on the phone so it opens with no signal.
  Your data is kept separately by Firebase's own offline storage.

  - The page (index.html) is fetched from the network first, so a new version arrives as soon as
    there is signal; with no signal the saved copy opens instead.
  - Files in /assets/ have a version in their name and never change, so the saved copy is used first.
  - Anything that is not from this site (Firebase, Google sign-in, fonts) is left alone.

  It also shows phone alerts (web push) sent by the robot, even when the app is closed,
  and opens the right page when one is tapped.
*/
const CACHE = 'dc-app-v4';
const PAGE = './index.html';
const ALERTS = 'dc-alerts'; // holds one note: when this phone last got an alert (read by src/lib/push.js)

/** Keep a page only once the files it needs are on the phone too, so the saved copy always opens. */
async function keepPage(cache, res) {
  const html = await res.clone().text();
  const files = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => m[1]);
  await Promise.all(files.map(async (u) => (await cache.match(u)) || cache.add(u)));
  await cache.put(PAGE, res);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const res = await fetch(PAGE, { cache: 'reload' });
    const html = await res.clone().text();
    await keepPage(cache, res);
    const files = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]).filter((u) => !u.endsWith('index.html'));
    files.push('./logo.png', './anchor.png'); // used by the app itself, not listed in index.html
    await Promise.all(files.map((u) => cache.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k !== ALERTS).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.cache === 'no-store') return; // the app asking whether a newer version is out: always from the site

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const isApp = url.href.split(/[?#]/)[0].replace(/index\.html$/, '') === self.registration.scope;
      const saved = isApp ? await cache.match(PAGE) : null;
      const fresh = fetch(req).then((res) => {
        if (isApp && res && res.ok) event.waitUntil(keepPage(cache, res.clone()).catch(() => {}));
        return res;
      });
      if (!saved) return fresh.catch(() => Response.error());
      /* signal but no working data: after 4 seconds the saved copy opens, and the new one is kept for next time */
      event.waitUntil(fresh.catch(() => {}));
      const slow = new Promise((done) => setTimeout(() => done(saved), 4000));
      return Promise.race([fresh.then((res) => (res && res.ok ? res : saved)).catch(() => saved), slow]);
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreVary: true }); // the same file, whichever way the page asked for it
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (e) {
      return Response.error();
    }
  })());
});

/* ---------- phone alerts ---------- */

/* The robot sends data-only messages through Firebase Cloud Messaging. They arrive wrapped as { data: { ... } }. */
function readAlert(event) {
  let raw = {};
  try {
    raw = event.data ? event.data.json() : {};
  } catch (e) {
    raw = { title: 'Driven Command', body: event.data ? event.data.text() : '' };
  }
  const d = raw.data || raw.notification || raw;
  return {
    title: d.title || 'Driven Command',
    body: d.body || '',
    url: d.url || '#/',
    tag: d.tag || undefined
  };
}

/** Notes when an alert reached this phone, so the app can tell whether alerts really work here. */
async function noteArrival() {
  try {
    const cache = await caches.open(ALERTS);
    await cache.put('./last-alert', new Response(String(Date.now())));
  } catch (e) {
    /* the alert itself matters more than the note */
  }
}

self.addEventListener('push', (event) => {
  const alert = readAlert(event);
  event.waitUntil(noteArrival());
  event.waitUntil(self.registration.showNotification(alert.title, {
    body: alert.body,
    icon: './icon-192.png',
    badge: './anchor.png',
    tag: alert.tag,
    renotify: !!alert.tag,
    data: { url: alert.url }
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '#/', self.registration.scope).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = open.find((c) => c.url.startsWith(self.registration.scope));
    if (app) {
      await app.focus();
      try {
        if (app.navigate) return await app.navigate(target);
      } catch (e) {
        /* some iPhones refuse to move an open app: open the page itself instead */
      }
      return self.clients.openWindow(target);
    }
    return self.clients.openWindow(target);
  })());
});
