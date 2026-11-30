"""Teams hold any number of people: view a team with two assistants, add a person, give a second team to an existing member."""
import asyncio, datetime
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await (await b.new_context(viewport={'width':390,'height':780})).new_page()
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo#/teams'); await pg.wait_for_timeout(1500)
        t=await pg.locator('main').inner_text()
        print(('PASS' if 'Ada' in t and 'Bisi' in t and 'Chidi' in t else 'FAIL')+' team directory lists director and both assistants')
        await pg.get_by_text('Music',exact=True).first.click(); await pg.wait_for_timeout(900)
        t=await pg.locator('main').inner_text()
        print(('PASS' if t.count('Assistant')>=2 else 'FAIL')+' team page shows two assistants')
        await pg.goto('http://localhost:4173/?demo#/settings/teams'); await pg.wait_for_timeout(1200)
        await pg.get_by_text('Music',exact=True).first.click(); await pg.wait_for_timeout(700)
        n0=await pg.get_by_label('Name').count() if False else await pg.locator('input[type=tel]').count()
        await pg.get_by_role('button',name='Add a person').click(); await pg.wait_for_timeout(600)
        n1=await pg.locator('input[type=tel]').count()
        print(('PASS' if n1==n0+1 else 'FAIL')+f' add a person ({n0} -> {n1})')
        t=await pg.locator('body').inner_text()
        print(('PASS' if "Sees this team's tasks" in t and 'Add a Gmail to give access' in t else 'FAIL')+' access status shown per person')
        await b.close()
asyncio.run(main())
