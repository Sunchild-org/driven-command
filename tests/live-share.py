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
            return (await pg.locator('.onnow a.nowrow').first.inner_text()).replace('\n',' | ')
        async def as_owner():
            await pg.evaluate("localStorage.removeItem('driven-command-demo-user')")
            await pg.goto('http://localhost:4173/?demo#/programmes'); await pg.reload(); await pg.wait_for_timeout(1300)
        before=await as_director(); print('director before:',before[:140])
        print('PASS next line names who leads it' if 'Next: Discussion in breakout groups · Moderators at' in before else 'FAIL next line lacks the leader')
        await as_owner()
        await pg.get_by_text('Sola Scriptura (sample)').first.click(); await pg.wait_for_timeout(800)
        await pg.get_by_text('Adjust today').click(); await pg.wait_for_timeout(300)
        await pg.get_by_role('button',name='+10 min').click(); await pg.wait_for_timeout(400)
        await pg.get_by_role('button',name='Done').click(); await pg.wait_for_timeout(300)
        after=await as_director(); print('director after +10:',after[:140])
        g=lambda s: re.search(r'Next: Discussion in breakout groups · Moderators at (\S+)',s).group(1)
        ok=g(before)!=g(after) and 'Teaching: the sufficiency' in after
        print('PASS director sees the shifted time' if ok else 'FAIL director does not see the change')
        await pg.locator('.onnow a.nowrow').first.click(); await pg.wait_for_timeout(1000)
        page_ok=await pg.locator('.live .now').count()==1 and await pg.locator('.live .countdown').count()==1 and await pg.get_by_text('Run order').count()>=1
        print('PASS director event page has the full Live page' if page_ok else 'FAIL director event page lacks the Live page')
        print('PASS director has no owner buttons' if await pg.get_by_text('Adjust today').count()==0 and await pg.get_by_text('Log issue').count()==0 else 'FAIL director sees owner buttons')
        await pg.evaluate("localStorage.setItem('driven-command-demo-user',JSON.stringify({uid:'demo-lead',email:'setman@demo.local',displayName:'Setman (leadership view)'}))")
        await pg.goto('http://localhost:4173/?demo#/'); await pg.reload(); await pg.wait_for_timeout(1200)
        await pg.locator('.onnow a.nowrow').first.click(); await pg.wait_for_timeout(900)
        await pg.get_by_role('tab',name='During').click(); await pg.wait_for_timeout(600)
        print('PASS leadership has a read-only Live tab' if await pg.locator('.live .now').count()==1 and await pg.get_by_text('Adjust today').count()==0 else 'FAIL leadership Live tab')
        await b.close()
asyncio.run(main())
