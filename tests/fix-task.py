"""A fix from the issues log becomes a task; finishing the task marks the fix in place and ticks a checklist item (owner's phone does it)."""
import asyncio, datetime, json
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
BAD=[0]
def chk(ok,msg):
    print(('PASS ' if ok else 'FAIL ')+msg)
    if not ok: BAD[0]+=1
async def go_as(pg,uid,mail,nm,hash_):
    await pg.evaluate("localStorage.setItem('driven-command-demo-user',%s)"%json.dumps(json.dumps({'uid':uid,'email':mail,'displayName':nm})))
    await pg.goto('http://localhost:4173/?demo#'+hash_); await pg.reload(); await pg.wait_for_timeout(1800)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        pg=await (await b.new_context(viewport={'width':390,'height':800})).new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1200)
        raw=await pg.evaluate("localStorage.getItem('driven-command-demo-v1')"); db=json.loads(raw)
        paths=list(db.keys()) if isinstance(db,dict) else []
        pid=[k for k in paths if k.startswith('programmes/') and '/' not in k[len('programmes/'):]][0].split('/')[1]
        OW=('demo-owner','owner@demo.local','Demo Owner'); TO=('demo-tech','tech@demo.local','Tolu (Technical director)')
        await go_as(pg,*OW,'/programmes/%s?s=during&t=issues'%pid)
        await pg.get_by_placeholder('What went wrong?').fill('Mic crackled'); await pg.get_by_role('button',name='Log').click(); await pg.wait_for_timeout(500)
        await pg.locator('details summary',has_text='Mic crackled').click(); await pg.wait_for_timeout(300)
        await pg.get_by_label('Fix for next time').fill('Replace mic cable'); await pg.get_by_label('Fix for next time').blur(); await pg.wait_for_timeout(400)
        await pg.get_by_label('Fix owner').fill('Tolu'); await pg.get_by_label('Fix owner').blur(); await pg.wait_for_timeout(400)
        btn=pg.get_by_role('button',name='Give this fix as a task')
        chk(await btn.count()==1,'button shows once a fix is written')
        await btn.click(); await pg.wait_for_timeout(800)
        chk(await pg.get_by_text('Task given').count()>=1,'issue shows Task given')
        await go_as(pg,*OW,'/tasks')
        chk(await pg.get_by_text('Replace mic cable').count()>=1,'the task is in All tasks')
        await go_as(pg,*TO,'/')
        chk(await pg.get_by_text('Replace mic cable').count()>=1,'Tolu sees it in My tasks')
        await pg.locator('.dcard',has_text='Replace mic cable').get_by_role('button',name='Mark done').click(); await pg.wait_for_timeout(800)
        await go_as(pg,*OW,'/programmes/%s?s=during&t=issues'%pid); await pg.wait_for_timeout(1500)
        chk(await pg.get_by_text('Fixed').count()>=1,'finishing the task marks the fix in place')
        # checklist item -> task -> done by the owner
        await go_as(pg,*OW,'/programmes/%s?s=before&t=checklist'%pid)
        txt='Slides, scriptures and graphics requested'
        await pg.locator('.ck',has_text=txt).get_by_label('Turn into a task').click(); await pg.wait_for_timeout(400)
        await pg.locator('.sheet select, [role=dialog] select').first.select_option(index=1)
        await pg.get_by_role('button',name='Create task').click(); await pg.wait_for_timeout(700)
        chk(await pg.get_by_text('Task',exact=False).count()>=1,'checklist item carries a Task badge')
        await go_as(pg,*OW,'/tasks')
        await pg.get_by_text(txt.strip()).first.click(); await pg.wait_for_timeout(500)
        await pg.get_by_label('Status').select_option('done'); await pg.wait_for_timeout(500)
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(1500)
        await go_as(pg,*OW,'/programmes/%s?s=before&t=checklist'%pid); await pg.wait_for_timeout(1500)
        done=await pg.locator('.ck.done .txt',has_text=txt.strip()).count()
        chk(done>=1,'finished task ticks its checklist item')
        chk(not errs,'no page errors '+str(errs[:1]))
        await b.close()
    raise SystemExit(BAD[0])
asyncio.run(main())
