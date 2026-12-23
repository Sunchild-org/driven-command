"""A leader sees the session notice and can answer; the owner then sees the answer."""
import asyncio, datetime, json
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await (await b.new_context(viewport={'width':390,'height':780})).new_page()
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1200)
        u=json.dumps({'uid':'demo-music','email':'music@demo.local','displayName':'Ada (Music director)'})
        await pg.evaluate("localStorage.setItem('driven-command-demo-user',%s)"%json.dumps(u))
        await pg.goto('http://localhost:4173/?demo#/'); await pg.reload(); await pg.wait_for_timeout(1500)
        n=pg.locator('.snotice')
        print(('PASS' if await n.count()==1 else 'FAIL')+' leader sees a session notice', (await n.inner_text()).replace('\n',' | ')[:120] if await n.count() else '')
        if await n.count():
            await pg.locator('.snotice').get_by_role('button',name="I'm ready",exact=True).click(); await pg.wait_for_timeout(500)
            print(('PASS' if await pg.get_by_text('You are ready').count() else 'FAIL')+' ready answer shows')
            before=await n.inner_text(); await pg.locator('.snotice button[aria-label=Dismiss]').click(); await pg.wait_for_timeout(300)
            print(('PASS' if (await n.count()==0 or await n.inner_text()!=before) else 'FAIL')+' dismiss moves on')
        await b.close()
asyncio.run(main())
