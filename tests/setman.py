"""Setman follows events and reports, and does not see checklists, event tasks, day logs, attendance, reviews or All tasks."""
import asyncio, json
from playwright.async_api import async_playwright
bad=0
def chk(name,ok,extra=''):
    global bad; print(('PASS' if ok else 'FAIL')+' '+name+(' | '+extra if (extra and not ok) else '')); bad+=not ok
SETMAN={'uid':'demo-lead','email':'setman@demo.local','displayName':'Setman'}
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(); pg=await (await b.new_context(viewport={'width':390,'height':780})).new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1000)
        await pg.evaluate("localStorage.setItem('driven-command-demo-user',%s)"%json.dumps(json.dumps(SETMAN)))
        async def open_(h):
            await pg.goto('http://localhost:4173/?demo'+h); await pg.reload(); await pg.wait_for_timeout(1200)
            return await pg.inner_text('body')
        body=await open_('#/overview')
        chk('Overview has no open task count', 'Open tasks' not in body)
        chk('Overview keeps the preparation figure', 'Preparation' in body, body[:400])
        chk('and no task count beside it', 'tasks done' not in body)
        await pg.screenshot(path='/tmp/setman-overview.png')
        body=await open_('#/more'); chk('More has no All tasks', 'All tasks' not in body)
        body=await open_('#/tasks'); chk('the All tasks address is closed', 'by person' not in body.lower(), body[:300])
        body=await open_('#/programmes'); chk('Events list has no checklist wording', 'checklist items' not in body, body[:400])
        await pg.locator('.card.tap').first.click(); await pg.wait_for_timeout(1200)
        link=pg.url.split('#')[1].split('?')[0]
        for stage,want in (('before',['Details']),('during',['Live','Plan']),('after',['Report'])):
            await open_('#'+link+'?s='+stage)
            tabs=[t.strip() for t in await pg.locator('.stickyhead button').all_inner_texts()][3:]
            chk(stage+': only '+', '.join(want), tabs==want, str(tabs))
        body=await open_('#'+link+'?s=before&t=checklist'); chk('an old checklist link lands on Details', 'Edit checklist' not in body and 'Objective' in body, body[:400])
        await pg.screenshot(path='/tmp/setman-event.png')
        chk('no page errors', not errs, str(errs[:3]))
        await b.close()
    print('failures:',bad)
asyncio.run(main())
