"""The phone's Back button closes an open form and keeps the page. Without a form it goes back as usual."""
import asyncio
from playwright.async_api import async_playwright
URL = 'http://localhost:4173/?demo'
bad = 0
def chk(ok, msg, extra=''):
    global bad
    print(('PASS ' if ok else 'FAIL ') + msg + ('' if ok else ': ' + str(extra)))
    bad += not ok

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 360, 'height': 760})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL + '#/'); await pg.wait_for_timeout(1200)
        nav = pg.locator('nav')
        where = lambda: pg.evaluate('location.hash')
        sheets = lambda: pg.locator('.sheet').count()
        back = lambda: pg.evaluate('history.back()')
        await nav.get_by_text('Events').click(); await pg.wait_for_timeout(400)
        await nav.get_by_text('Prayer').click(); await pg.wait_for_timeout(600)
        open_plan = pg.get_by_role('button', name='Plan sessions')

        await open_plan.click(); await pg.wait_for_timeout(300)
        await back(); await pg.wait_for_timeout(400)
        chk(await sheets() == 0 and await where() == '#/rhythms', 'Back closes the form and the page stays', await where())
        await back(); await pg.wait_for_timeout(400)
        chk('programmes' in await where(), 'the next Back goes to the page before', await where())

        await nav.get_by_text('Prayer').click(); await pg.wait_for_timeout(500)
        for _ in range(3):
            await open_plan.click(); await pg.wait_for_timeout(300)
            await pg.locator('.sheet').get_by_role('button', name='Close').click(); await pg.wait_for_timeout(500)
        chk(await where() == '#/rhythms' and await sheets() == 0, 'closing with X stays on the page')
        await back(); await pg.wait_for_timeout(400)
        chk('programmes' in await where(), 'forms closed with X leave nothing extra to go back through', await where())

        await nav.get_by_text('Prayer').click(); await pg.wait_for_timeout(500)
        await pg.get_by_role('button', name='Select').click(); await pg.wait_for_timeout(500)
        await pg.locator('.chip', has_text='All').first.click()
        await pg.get_by_role('button', name='Change').click(); await pg.wait_for_timeout(300)
        chk(await sheets() == 1, 'a form opens from Select')
        await back(); await pg.wait_for_timeout(400)
        chk(await sheets() == 0 and await pg.get_by_text('Select sessions').count() == 1, 'Back closes it and keeps what was selected')

        await pg.goto(URL + '#/tasks'); await pg.reload(); await pg.wait_for_timeout(1000)
        await pg.locator('button.li, .li').filter(has_text='worship').first.click(); await pg.wait_for_timeout(400)
        first = await sheets()
        box = pg.locator('.sheet textarea, .sheet input[type=text], .sheet input:not([type])').first
        await box.fill('Changed name'); await back(); await pg.wait_for_timeout(500)
        chk(first == 1 and await sheets() == 0, 'Back closes a task')
        chk('Changed name' in await pg.inner_text('body') or 'Changed name' in await pg.evaluate("localStorage['driven-command-demo-v1']"), 'and what was typed in it is saved')
        chk(not errs, 'no errors', errs[:2])
        await b.close()
asyncio.run(main())
raise SystemExit(bad)
