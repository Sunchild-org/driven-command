"""Structure of every page, as every role: one title, the right button lit below, and one way back that leads to a real page."""
import asyncio, json, re, sys
from playwright.async_api import async_playwright
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:4173') + '/?demo'
PEOPLE = {'owner': ('demo-owner', 'owner@demo.local', 'Demo Owner'), 'co-owner': ('demo-co', 'co@demo.local', 'Programmes director'),
          'technical lead': ('demo-tech', 'tech@demo.local', 'Tolu'), 'director': ('demo-music', 'music@demo.local', 'Ada'), 'setman': ('demo-lead', 'setman@demo.local', 'Setman')}
MAIN = ['', 'programmes', 'programmes?f=past', 'year', 'rhythms', 'tasks', 'more']
INNER = ['overview', 'alerts', 'teams', 'library', 'account']
SETTINGS = ['settings'] + ['settings/' + k for k in ('general', 'people', 'teams', 'structure', 'types', 'lists', 'data')]
bad = pages = 0
def check(name, ok, extra=''):
    global bad
    if not ok:
        bad += 1
        print('FAIL', name, extra)
async def main():
    global pages
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for role, (uid, mail, name) in PEOPLE.items():
            pg = await (await b.new_context(viewport={'width': 360, 'height': 740})).new_page()
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)[:120]))
            await pg.goto(BASE); await pg.wait_for_timeout(1200)
            await pg.evaluate("u=>localStorage.setItem('driven-command-demo-user',u)", json.dumps({'uid': uid, 'email': mail, 'displayName': name}))
            store = await pg.evaluate("localStorage.getItem('driven-command-demo-v1')")
            settings = json.loads(store); settings = settings.get('docs', settings)
            events = [k.split('/')[1] for k, v in settings.items() if k.startswith('programmes/') and k.count('/') == 1 and v.get('published')]
            team = settings['settings/main']['teams'][0]['id']
            inner = INNER + ['teams/' + team, 'teams/none', 'programmes/none'] + ['programmes/' + e for e in events[:3]] + (SETTINGS if role == 'owner' else [])
            if role not in ('owner', 'co-owner', 'setman'): inner.remove('overview')
            async def look(where, main):
                global pages
                pages += 1
                n = await pg.locator('.back').count()
                titles = await pg.locator('main h1').count()
                tag = role + ' #/' + where
                check(tag, n == (0 if main else 1), f'{n} back buttons')
                check(tag, titles == 1 or 'none' in where, f'{titles} titles')
                check(tag, await pg.locator('.nav a.on').count() == 1, 'nothing lit in the bottom bar')
                check(tag, await pg.evaluate('document.documentElement.scrollWidth') <= 360, 'wider than the phone')
                check(tag, '←' not in await pg.inner_text('main'), 'an old back link is still there')
            for where in MAIN + inner:
                await pg.goto('about:blank'); await pg.goto(BASE + '#/' + where); await pg.wait_for_timeout(350)
                await look(where, where in MAIN)
                if where in MAIN: continue
                box = await pg.locator('.back').bounding_box()
                check(role + ' ' + where, box['height'] >= 40 and box['x'] < 24, 'back button small or out of place ' + str(box))
                await pg.locator('.back').click(); await pg.wait_for_timeout(250)
                check(role + ' ' + where, 'Not available' not in await pg.inner_text('main') and await pg.locator('main h1').count() == 1, 'back leads nowhere')
            # walk in by tapping, and out again with the back button only
            for first, label in (('', 'Today' if role in ('owner', 'co-owner') else 'Home'), ('more', 'More')):
                await pg.goto(BASE + '#/' + first); await pg.wait_for_timeout(300)
                await pg.evaluate("h=>location.hash=h", '#/programmes/' + events[0]); await pg.wait_for_timeout(300)
                check(role + ' event from ' + (first or 'home'), (await pg.inner_text('.back')).strip() == label, await pg.inner_text('.back'))
            check(role, not errs, errs[:2])
        await b.close()
    print('pages', pages)
    print('PASS every page has its title, its place and its way back' if not bad else 'FAIL ' + str(bad))
    raise SystemExit(1 if bad else 0)
asyncio.run(main())
