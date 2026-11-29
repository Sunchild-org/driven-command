"""Owner adjusts today in Live mode; a director on the same demo phone then sees the changes."""
import asyncio, datetime, re
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':390,'height':780})
        pg=await ctx.new_page()
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1300)
        async def as_director():
            await pg.evaluate("localStorage.setItem('driven-command-demo-user',JSON.stringify({uid:'demo-music',email:'music@demo.local',displayName:'Ada (Music director)'}))")
            await pg.goto('http://localhost:4173/?demo#/'); await pg.reload(); await pg.wait_for_timeout(1300)
            return (await pg.locator('a.evcard').first.inner_text()).replace('\n',' | ')
        async def as_owner():
            await pg.evaluate("localStorage.removeItem('driven-command-demo-user')")
            await pg.goto('http://localhost:4173/?demo#/programmes'); await pg.reload(); await pg.wait_for_timeout(1300)
        before=await as_director(); print('director before:',before[:140])
        await as_owner()
        await pg.get_by_text('Sola Scriptura (sample)').first.click(); await pg.wait_for_timeout(800)
        await pg.get_by_text('Adjust today').click(); await pg.wait_for_timeout(300)
        await pg.get_by_role('button',name='+10 min').click(); await pg.wait_for_timeout(400)
        await pg.get_by_role('button',name='Done').click(); await pg.wait_for_timeout(300)
        after=await as_director(); print('director after +10:',after[:140])
        g=lambda s: re.search(r'Next: Discussion in breakout groups at (\S+)',s).group(1)
        ok=g(before)!=g(after) and 'Teaching: the sufficiency' in after
        print('PASS director sees the shifted time' if ok else 'FAIL director does not see the change')
        await b.close()
asyncio.run(main())
