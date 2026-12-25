"""Ada says she can't make a session; other directors only see the banner within the hour; the first to tap takes it; the owner sees it and can undo."""
import asyncio, datetime, json
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
USERS={'ada':('demo-music','music@demo.local','Ada (Music director)'),'tolu':('demo-tech','tech@demo.local','Tolu (Technical director)'),'owner':('demo-owner','owner@demo.local','Demo Owner')}
bad=0
def chk(name,ok,extra=''):
    global bad; print(('PASS' if ok else 'FAIL')+' '+name+(' | '+extra if (extra and not ok) else '')); bad+=not ok
async def as_(pg,who,hhmm):
    await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T'+hhmm+':00'))
    u,e,n=USERS[who]
    await pg.evaluate("localStorage.setItem('driven-command-demo-user',%s)"%json.dumps(json.dumps({'uid':u,'email':e,'displayName':n})))
    await pg.goto('http://localhost:4173/?demo#/'); await pg.reload(); await pg.wait_for_timeout(1500)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await (await b.new_context(viewport={'width':390,'height':780})).new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(800)
        await as_(pg,'ada','12:00')   # the closing session is at 13:10 (70 minutes away)
        await pg.locator('.snotice').get_by_role('button',name="Can't make it").click(); await pg.wait_for_timeout(500)
        await as_(pg,'tolu','12:00')
        chk('70 minutes before: other directors do not see the banner', await pg.locator('.snotice.cover').count()==0)
        await as_(pg,'owner','12:00')
        chk('the owner sees it in Can\'t make it', await pg.get_by_text("Can't make it (1)").count()==1)
        await as_(pg,'tolu','12:30')  # 40 minutes before
        chk('within the hour: the director sees the banner', await pg.locator('.snotice.cover').count()==1, (await pg.inner_text('body'))[:300])
        await pg.get_by_role('button',name="I'll take it").click(); await pg.wait_for_timeout(800)
        chk('after taking it the banner is gone', await pg.locator('.snotice.cover').count()==0)
        chk('and the session is now his (he gets the leader notice)', await pg.locator('.snotice').count()>=1)
        chk('taking it counts as confirmed, so he is not asked again', await pg.locator('.snotice').get_by_role('button',name="I'm ready").count()==0)
        await as_(pg,'ada','12:30')
        chk('the original person is told who took over', await pg.get_by_text('for you').count()==1)
        chk('another director no longer sees a banner', await pg.get_by_text("I'll take it").count()==0)
        await as_(pg,'owner','12:30')
        covered=pg.locator('.li.static').filter(has_text='is leading')
        chk('the owner sees who covers it', await covered.count()==1)
        await pg.get_by_role('button',name='Undo').click(); await pg.wait_for_timeout(600)
        chk('undo removes the cover', await covered.count()==0)
        chk('no page errors', not errs, str(errs[:1]))
        await b.close()
    raise SystemExit(bad)
asyncio.run(main())
