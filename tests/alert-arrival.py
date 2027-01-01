"""The phone reports an alert the moment it arrives, with the app closed. Uses the real service worker in a real browser,
a real push event, and a small stand-in for Google's two addresses."""
import asyncio, json, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.async_api import async_playwright
URL = 'http://localhost:4173/'
bad = 0
def chk(ok, msg, extra=''):
    global bad
    print(('PASS ' if ok else 'FAIL ') + msg + ('' if ok else ': ' + str(extra)))
    bad += not ok

calls = []
broken = False
class Google(BaseHTTPRequestHandler):
    def reply(self, code, body=b'{}'):
        self.send_response(code)
        for k, v in (('Access-Control-Allow-Origin', '*'), ('Access-Control-Allow-Headers', '*'), ('Access-Control-Allow-Methods', '*')): self.send_header(k, v)
        self.end_headers(); self.wfile.write(body)
    def do_OPTIONS(self):
        self.send_response(200)
        for k, v in (('Access-Control-Allow-Origin', '*'), ('Access-Control-Allow-Headers', 'authorization, content-type'), ('Access-Control-Allow-Methods', 'PATCH, POST')): self.send_header(k, v)
        self.end_headers()
    def take(self):
        body = self.rfile.read(int(self.headers.get('Content-Length', 0))).decode()
        calls.append((self.command, self.path, self.headers.get('Authorization'), body))
        self.reply(500 if broken else 200, b'{"id_token":"new-proof"}')
    do_POST = do_PATCH = take
    def log_message(self, *a): pass

PREPARE = """async ([email, expires, signedIn, known]) => {
  await new Promise((done) => { const r = indexedDB.deleteDatabase('firebaseLocalStorageDb'); r.onsuccess = r.onerror = r.onblocked = done; });
  if (signedIn) await new Promise((done) => {
    const open = indexedDB.open('firebaseLocalStorageDb', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('firebaseLocalStorage', { keyPath: 'fbase_key' });
    open.onsuccess = () => {
      const t = open.result.transaction('firebaseLocalStorage', 'readwrite');
      t.objectStore('firebaseLocalStorage').put({ fbase_key: 'user-key', value: { email, stsTokenManager: { accessToken: 'old-proof', refreshToken: 'r/1', expirationTime: Date.now() + expires } } });
      t.oncomplete = () => { open.result.close(); done(); };
    };
  });
  const cache = await caches.open('dc-alerts');
  await cache.delete('./report-to');
  if (known) await cache.put('./report-to', new Response(JSON.stringify({ email: 'ada@x.com', userKey: 'user-key', renewUrl: 'http://localhost:4199/token', saveUrl: 'http://localhost:4199/save?updateMask.fieldPaths=got' })));
}"""

async def main():
    global broken
    server = ThreadingHTTPServer(('localhost', 4199), Google)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chromium')  # the small headless browser refuses notifications
        ctx = await b.new_context()
        await ctx.grant_permissions(['notifications'], origin='http://localhost:4173')
        pg = await ctx.new_page()
        await pg.goto(URL + '?demo'); await pg.evaluate("navigator.serviceWorker.register('./sw.js')")
        await pg.evaluate('navigator.serviceWorker.ready'); await pg.wait_for_timeout(800)
        await pg.goto(URL + 'manifest.webmanifest')  # same site, with the app itself not open
        cdp = await ctx.new_cdp_session(pg)
        ids = []
        cdp.on('ServiceWorker.workerRegistrationUpdated', lambda e: ids.extend(r['registrationId'] for r in e['registrations']))
        await cdp.send('ServiceWorker.enable'); await pg.wait_for_timeout(500)

        async def push(title, email='ada@x.com', expires=3600000, signed_in=True, known=True):
            await pg.evaluate(PREPARE, [email, expires, signed_in, known])
            calls.clear()
            await cdp.send('ServiceWorker.deliverPushMessage', {'origin': 'http://localhost:4173', 'registrationId': ids[-1], 'data': json.dumps({'data': {'title': title, 'body': 'x', 'tag': title}})})
            await pg.wait_for_timeout(900)
            shown = await pg.evaluate("async () => (await (await navigator.serviceWorker.getRegistration('./')).getNotifications()).map((n) => n.title)")
            chk(title in shown, title + ': the alert is shown', shown)
            return list(calls)

        got = await push('Signed in')
        chk(len(got) == 1 and got[0][0] == 'PATCH' and got[0][2] == 'Bearer old-proof', 'the arrival is reported', got)
        at = int(json.loads(got[0][3])['fields']['got']['integerValue'])
        chk(abs(at / 1000 - time.time()) < 10 and list(json.loads(got[0][3])['fields']) == ['got'], 'with the right time, and nothing else is changed', got)
        got = await push('Hours later', expires=-1000)
        chk([c[0] for c in got] == ['POST', 'PATCH'] and 'refresh_token=r%2F1' in got[0][3] and got[1][2] == 'Bearer new-proof', 'an old sign-in is renewed first', got)
        chk(await push('Someone else', email='ben@x.com') == [], "another person's sign-in is never used")
        chk(await push('Signed out', signed_in=False) == [], 'signed out: nothing is sent')
        names = await pg.evaluate("async () => (await indexedDB.databases()).map((d) => d.name)")
        chk('firebaseLocalStorageDb' not in names, 'and no empty sign-in store is left behind', names)
        chk(await push('Older version', known=False) == [], 'before the new version is opened: nothing is sent')
        broken = True
        await push('Google is down', expires=-1000)
        broken = False
        await b.close()
    server.shutdown()
asyncio.run(main())
raise SystemExit(bad)
