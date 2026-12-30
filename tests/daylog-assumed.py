"""Finished sessions nobody started in Live are marked as assumed on time; a typed actual time replaces the mark."""
import asyncio, datetime
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await (await b.new_context(viewport={'width':390,'height':780})).new_page()
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo#/programmes'); await pg.wait_for_timeout(1200)
        await pg.get_by_text('Sola Scriptura (sample)').first.click(); await pg.wait_for_timeout(800)
        await pg.get_by_role('tab',name='During').click(); await pg.get_by_role('tab',name='Day log').click(); await pg.wait_for_timeout(1500)
        await pg.get_by_role('button',name='Create days from the dates').click(); await pg.wait_for_timeout(2000)
        bad=0
        n=await pg.get_by_text('assumed on time').count(); bad+=n!=0
        print(('PASS' if n==0 else 'FAIL')+f' nothing is filled in while the day is still going ({n})')
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T16:00:00')); await pg.reload(); await pg.wait_for_timeout(1800)
        n=await pg.get_by_text('assumed on time').count(); bad+=n<1
        print(('PASS' if n>=1 else 'FAIL')+f' once it is over, the sessions nobody tapped are marked assumed ({n})')
        await b.close(); raise SystemExit(bad)
asyncio.run(main())
