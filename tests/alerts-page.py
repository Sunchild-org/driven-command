"""The Alerts page after "Send a test": waiting, arrived, or missing with a reset button. Also the rota's dots.
Needs a build where demo mode shows alerts as on: VITE_SHOW_ALERTS=1 npx vite build --outDir /tmp/alerts-build, served on port 4174."""
import asyncio, sys, time
from playwright.async_api import async_playwright
BASE = 'http://localhost:4174/?demo'
bad = 0
def ok(name, passed, extra=''):
    global bad
    bad += 0 if passed else 1
    print(('PASS ' if passed else 'FAIL ') + name + ('' if passed else ' ' + str(extra)))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        await ctx.add_init_script("localStorage.setItem('dc-theme','daybreak')")
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        async def show(asked_ago, arrived_ago, shot):
            await pg.goto(BASE + '#/alerts')
            await pg.evaluate("""async ([asked, arrived]) => {
              localStorage.setItem('dc-test-at', String(Date.now() - asked));
              const c = await caches.open('dc-alerts');
              if (arrived == null) await c.delete('./last-alert');
              else await c.put('./last-alert', new Response(String(Date.now() - arrived)));
            }""", [asked_ago, arrived_ago])
            await pg.reload(); await pg.wait_for_timeout(1200)
            await pg.screenshot(path='/tmp/audit/' + shot + '.png')
            return await pg.inner_text('body')
        t = await show(60e3, None, 'waiting')
        ok('one minute after asking: it waits', 'It should arrive in a minute or two' in t and 'did not arrive' not in t, t[:300])
        t = await show(60e3, 20e3, 'arrived')
        ok('it arrived: says alerts work', 'Test received.' in t, t[:300])
        t = await show(8 * 60e3, None, 'missing')
        ok('nothing after 6 minutes: says so and offers a reset', 'The test did not arrive.' in t and 'Reset alerts on this phone' in t, t[:300])
        t = await show(8 * 60e3, 20 * 60e3, 'older')
        ok('an older alert does not count', 'The test did not arrive.' in t, t[:300])
        await pg.goto(BASE + '#/rhythms'); await pg.wait_for_timeout(1200)
        await pg.screenshot(path='/tmp/audit/rota.png', full_page=True)
        ok('the key is labelled as days', 'Days:' in await pg.inner_text('.wk-key'))
        await pg.goto(BASE + '#/settings/people')
        await pg.evaluate('''() => { const K='driven-command-demo-v1', st=JSON.parse(localStorage.getItem(K)), now=Date.now();
          st['pushTokens/a']={email:'tech@demo.local',token:'x',seen:now,got:now-3600e3,at:now}; st['pushTokens/b']={email:'music@demo.local',token:'y',seen:now-9*864e5,at:1};
          Object.keys(st).filter(k=>k.startsWith('members/')).forEach(k=>{st[k].phone='08030000000'}); localStorage.setItem(K,JSON.stringify(st)); }''')
        await pg.reload(); await pg.wait_for_timeout(1300)
        t = await pg.inner_text('.phones')
        await pg.locator('.phones').screenshot(path='/tmp/audit/people.png')
        ok('People shows how each phone stands', 'Alerts on' in t and 'Last opened today, ' in t and ('Last alert received today, ' in t or 'up to that time: today, ' in t) and 'not opened for over a week' in t and 'Not on yet' in t, t)
        ok('and no word like "inactive"', 'inactive' not in t.lower())
        ok('no errors', not errs, errs)
        await b.close()
asyncio.run(main()); sys.exit(1 if bad else 0)
