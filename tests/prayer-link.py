"""Prayer-rota sessions linked to an event show inside it: owner links them, director and Live see them."""
import asyncio, datetime
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':390,'height':780})
        pg=await ctx.new_page(); pg.on('pageerror',lambda e:print('ERR',e))
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo#/programmes'); await pg.wait_for_timeout(1300)
        await pg.get_by_text('Sola Scriptura (sample)').first.click(); await pg.wait_for_timeout(800)
        await pg.get_by_role('tab',name='During').click(); await pg.get_by_role('tab',name='Run sheet').click(); await pg.wait_for_timeout(600)
        card=pg.get_by_text('Prayer in this event')
        print('link card shown:', await card.count()==1)
        btn=pg.get_by_role('button',name='Link').first
        print('link button:', await btn.inner_text() if await btn.count() else 'none')
        if await btn.count(): await btn.click(); await pg.wait_for_timeout(800)
        await pg.get_by_role('tab',name='Live').click(); await pg.wait_for_timeout(800)
        txt=await pg.locator('.live').inner_text()
        print('Live shows Daily prayer:', 'Daily prayer' in txt)
        await b.close()
asyncio.run(main())
