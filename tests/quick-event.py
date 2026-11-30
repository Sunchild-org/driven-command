"""A Quick event (no checklist) can be created and opened; a 1-to-10 rating scale shows ten buttons."""
import asyncio, datetime
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await (await b.new_context(viewport={'width':390,'height':780})).new_page()
        errs=[]; pg.on('pageerror',lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:4173/?demo#/programmes'); await pg.wait_for_timeout(1500)
        await pg.get_by_role('button',name='New event').click(); await pg.wait_for_timeout(600)
        await pg.get_by_placeholder('e.g. Barracks 2027').fill('Directors hangout'); await pg.wait_for_timeout(800)
        await pg.locator('select').nth(1).select_option(label='Quick event'); await pg.wait_for_timeout(500)
        await pg.get_by_role('button',name='Create event').click(); await pg.wait_for_timeout(1500)
        t=await pg.locator('main').inner_text()
        print(('PASS' if 'Directors hangout' in t else 'FAIL')+' quick event opens')
        for tab in ['Before','During','After']:
            await pg.get_by_role('tab',name=tab).click(); await pg.wait_for_timeout(500)
        print(('PASS' if not errs else 'FAIL '+str(errs))+' no errors across the three stages')
        await pg.goto('http://localhost:4173/?demo#/settings/general'); await pg.wait_for_timeout(1200)
        await pg.locator('select').nth(1).select_option(label='1 to 10'); await pg.wait_for_timeout(1200)
        await pg.goto('http://localhost:4173/?demo#/programmes'); await pg.wait_for_timeout(1000)
        await pg.get_by_text('Sola Scriptura (sample)').first.click(); await pg.wait_for_timeout(800)
        await pg.get_by_role('tab',name='After').click(); await pg.wait_for_timeout(600)
        await pg.get_by_role('tab',name='Review').click(); await pg.wait_for_timeout(700)
        n=await pg.get_by_role('button',name=__import__('re').compile(r'^Preparation and planning \d+$')).count()
        print(('PASS' if n==10 else 'FAIL')+f' ten rating buttons ({n})')
        await b.close()
asyncio.run(main())
