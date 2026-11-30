"""Role names, quick event type, rating scale."""
import asyncio, datetime
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await (await b.new_context(viewport={'width':390,'height':780})).new_page()
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo#/settings/general'); await pg.wait_for_timeout(1500)
        body=await pg.locator('body').inner_text()
        print(('PASS' if 'Role names' in body and 'Rating scale' in body else 'FAIL')+' role names and rating scale settings exist')
        box=pg.get_by_placeholder('Setman')
        await box.first.fill('Presidency'); await pg.wait_for_timeout(1300)
        await pg.goto('http://localhost:4173/?demo#/more'); await pg.wait_for_timeout(1200)
        t=await pg.locator('main').inner_text()
        print(('PASS' if 'Presidency' in t and 'Setman' not in t else 'FAIL')+' new role name shows in More')
        await pg.goto('http://localhost:4173/?demo#/settings/types'); await pg.wait_for_timeout(1200)
        t=await pg.locator('body').inner_text()
        print(('PASS' if 'Quick event' in t else 'FAIL')+' Quick event type exists')
        await b.close()
asyncio.run(main())
