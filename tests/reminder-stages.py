"""The owner's 'Reminders to send' use 12-hour, 3-hour and 1-hour stages."""
import asyncio, datetime
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
async def at(b,hhmm):
    pg=await (await b.new_context(viewport={'width':390,'height':780})).new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T'+hhmm+':00'))
    await pg.goto('http://localhost:4173/?demo#/'); await pg.wait_for_timeout(1800)
    return pg,errs
async def main():
    bad=0
    async with async_playwright() as p:
        b=await p.chromium.launch()
        # the demo's closing session is always 70 minutes away, so it sits in the 3-hour stage (the stage maths itself is in names.test.mjs)
        pg,errs=await at(b,'12:00'); txt=await pg.inner_text('body')
        ok='3-hour reminder' in txt; print(('PASS' if ok else 'FAIL')+' owner sees a 3-hour reminder for a session 70 minutes away'); bad+=not ok
        ok=not errs; print(('PASS' if ok else 'FAIL')+' no page errors'); bad+=not ok
        await b.close()
    raise SystemExit(bad)
asyncio.run(main())
