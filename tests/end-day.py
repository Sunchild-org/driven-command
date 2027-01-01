"""Ending a programme: end early (items skipped, no made-up times), undo end, and finished by the clock when nobody taps End."""
import asyncio, datetime, re
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
bad=0
def chk(n,ok,x=''):
    global bad; print(('PASS' if ok else 'FAIL')+' '+n+('' if ok else ' | '+str(x)[:300])); bad+=not ok
async def page(b,hhmm):
    ctx=await b.new_context(viewport={'width':390,'height':800}); pg=await ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))   # demo run order: 11:15, 11:40, 11:55, 12:40, 13:10
    await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1300)
    await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T'+hhmm+':00'))
    await pg.reload(); await pg.wait_for_timeout(1500)
    href=await pg.locator('.onnow a.nowrow').first.get_attribute('href')
    pid=re.search(r'programmes/([^?]+)',href).group(1)
    return ctx,pg,errs,pid
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        # 1. end early at 12:00
        ctx,pg,errs,pid=await page(b,'12:00')
        await pg.goto(f'http://localhost:4173/?demo#/programmes/{pid}?s=during&t=live'); await pg.wait_for_timeout(1200)
        end=pg.get_by_role('button',name='End programme now')
        chk('"End programme now" is there while items are still to come', await end.count()==1)
        await end.click(); await pg.wait_for_timeout(600); await pg.get_by_role('button',name='Tap again: end now').click(); await pg.wait_for_timeout(800)
        body=await pg.inner_text('.live')
        chk('it says Ended 12:00', 'Ended 12:00' in body, body[:200])
        chk('the two items that did not run are marked Skipped', await pg.locator('.runrow .badge',has_text='Skipped').count()==2)
        chk('start buttons are gone once ended', await pg.get_by_role('button',name='Started on time',exact=False).count()==0)
        await pg.goto('http://localhost:4173/?demo#/today'); await pg.wait_for_timeout(1000)
        card=await pg.locator('.onnow a.nowrow').first.inner_text()
        chk('Today card: ended, no On now mark', 'Ended 12:00' in card and await pg.locator('.nowmark').count()==0, card)
        await pg.goto(f'http://localhost:4173/?demo#/programmes/{pid}?s=during&t=days'); await pg.wait_for_timeout(1200)
        chk('Day log: 2 sessions marked did not run', await pg.get_by_text('Skipped (did not run)').count()==2)
        chk('Day log: skipped sessions get no made-up times', await pg.get_by_text('assumed on time').count()<=3)
        await pg.goto(f'http://localhost:4173/?demo#/programmes/{pid}?s=during&t=live'); await pg.wait_for_timeout(1000)
        await pg.get_by_role('button',name='Undo end (reopen)').click(); await pg.wait_for_timeout(800)
        body=await pg.inner_text('.live')
        chk('undo end reopens the day', 'Ended' not in body.split('\n')[0] and await pg.locator('.runrow .badge',has_text='Skipped').count()==0, body[:200])
        chk('...and keeps the start time of the item that was running', await pg.locator('.runrow.on .badge').count()==1)
        chk('no page errors (end early)', not errs, errs[:1]); await ctx.close()
        # 2. nobody tapped End: finished by the clock (last item 13:10 + 60 min + 30 min grace = 14:40)
        ctx,pg,errs,pid=await page(b,'14:30')
        chk('14:30: still live', await pg.locator('.nowmark').count()==1)
        await ctx.close()
        ctx,pg,errs,pid=await page(b,'14:45')
        card=await pg.locator('.onnow a.nowrow').first.inner_text()
        chk('14:45: Finished for today, no On now mark', 'Finished for today' in card and await pg.locator('.nowmark').count()==0, card)
        await pg.goto(f'http://localhost:4173/?demo#/programmes/{pid}?s=during&t=live'); await pg.wait_for_timeout(1200)
        chk('Live says finished by the clock', await pg.get_by_text('Finished (by the clock)').count()==1)
        await pg.get_by_role('button',name='Still going? Keep it live').click(); await pg.wait_for_timeout(700)
        chk('"Keep it live" reopens it', await pg.get_by_text('Finished (by the clock)').count()==0)
        chk('no page errors (by the clock)', not errs, errs[:1]); await ctx.close()
        await b.close()
    raise SystemExit(bad)
asyncio.run(main())
