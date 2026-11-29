/*
  Driven Command: keeps the app's own files on the phone so it opens with no signal.
  Your data is kept separately by Firebase's own offline storage.

  - The page (index.html) is fetched from the network first, so a new version arrives as soon as
    there is signal; with no signal the saved copy opens instead.
  - Files in /assets/ have a version in their name and never change, so the saved copy is used first.
  - Anything that is not from this site (Firebase, Google sign-in, fonts) is left alone.
*/
const CACHE = 'dc-app-v2';
const PAGE = './index.html';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const res = await fetch(PAGE, { cache: 'reload' });
    const html = await res.clone().text();
    await cache.put(PAGE, res);
    const files = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1]).filter((u) => !u.endsWith('index.html'));
    files.push('./logo.png', './anchor.png'); // used by the app itself, not listed in index.html
    await Promise.all(files.map((u) => cache.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(PAGE, res.clone());
        return res;
      } catch (e) {
        return (await cache.match(PAGE)) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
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
