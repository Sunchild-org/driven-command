"""All tasks page: owner sees every task, filters, groups, searches, gives a task; Setman and directors cannot open it."""
import asyncio, datetime, json
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
BAD=[0]
def chk(ok,msg):
    print(('PASS ' if ok else 'FAIL ')+msg)
    if not ok: BAD[0]+=1
async def page(b,uid,mail,nm):
    pg=await (await b.new_context(viewport={'width':390,'height':800})).new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
    await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1000)
    await pg.evaluate("localStorage.setItem('driven-command-demo-user',%s)"%json.dumps(json.dumps({'uid':uid,'email':mail,'displayName':nm})))
    await pg.goto('http://localhost:4173/?demo#/more'); await pg.reload(); await pg.wait_for_timeout(1500)
    return pg,errs
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        pg,errs=await page(b,'demo-owner','owner@demo.local','Demo Owner')
        tab=pg.locator('nav.nav a',has_text='Tasks')
        chk(await tab.count()==1,'owner has a Tasks tab in the bottom bar')
        await tab.click(); await pg.wait_for_timeout(800)
        chk(await pg.locator('h1',has_text='Tasks').count()==1,'page opens')
        rows=await pg.locator('.list .li').count(); chk(rows>0,'lists open tasks (%d)'%rows)
        n=int((await pg.locator('.stat b').first.inner_text()).strip()); chk(n==rows,'Open count matches rows (%d vs %d)'%(n,rows))
        for lab in ['By team','By event','By person']:
            await pg.get_by_role('tab',name=lab).click(); await pg.wait_for_timeout(300)
            chk(await pg.locator('.sec h2').count()>0,'groups '+lab)
        await pg.get_by_placeholder('Search a task').fill('zzzqqq'); await pg.wait_for_timeout(300)
        chk(await pg.get_by_text('Nothing matches').count()==1,'search with no match says so')
        await pg.get_by_placeholder('Search a task').fill('')
        await pg.get_by_role('button',name='Done').click(); await pg.wait_for_timeout(500)
        chk(await pg.get_by_text('Finished in the last 90 days').count()==1,'Done filter shows its note')
        await pg.get_by_role('button',name='Open',exact=False).first.click(); await pg.wait_for_timeout(300)
        await pg.locator('.list .li').first.click(); await pg.wait_for_timeout(500)
        chk(await pg.locator('.sheet, [role=dialog]').count()>0 or await pg.get_by_text('Changes save as you type').count()==1,'tapping a task opens it for editing')
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(300)
        await pg.get_by_label('New task').click(); await pg.wait_for_timeout(400)
        chk(await pg.get_by_text('What needs doing').count()==1,'+ opens a new task')
        await pg.keyboard.press('Escape')
        await pg.goto('http://localhost:4173/?demo#/'); await pg.wait_for_timeout(800)
        chk(await pg.get_by_role('link',name='All',exact=False).count()>=1,'Today links to all tasks')
        await pg.goto('http://localhost:4173/?demo#/overview'); await pg.wait_for_timeout(800)
        await pg.get_by_text('Open tasks').first.click(); await pg.wait_for_timeout(600)
        chk('#/tasks' in pg.url,'Overview Open tasks opens the page')
        chk(not errs,'no page errors (owner) '+str(errs[:1]))
        pg,errs=await page(b,'demo-lead','setman@demo.local','Setman')
        await pg.goto('http://localhost:4173/?demo#/tasks'); await pg.wait_for_timeout(1000)
        chk(await pg.get_by_text("isn't part of your view").count()==0 and await pg.get_by_role('heading',name='All tasks').count()==0,'Setman opening the tasks link gets his home screen')
        chk(not errs,'no page errors (Setman) '+str(errs[:1]))
        pg,errs=await page(b,'demo-tech','tech@demo.local','Tolu (Technical director)')
        await pg.goto('http://localhost:4173/?demo#/tasks'); await pg.wait_for_timeout(800)
        chk(await pg.get_by_text("isn't part of your view").count()==0 and await pg.get_by_role('heading',name='All tasks').count()==0,'a director opening the tasks link gets their home screen')
        await b.close()
    raise SystemExit(BAD[0])
asyncio.run(main())
