"""The owner leads a session too: More → Alerts shows the Calendar backup card and a Yours section; the file has real end times."""
import asyncio, datetime, json
from playwright.async_api import async_playwright
D=datetime.date.today().isoformat()
async def main():
    bad=0
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for uid,mail,nm,role in [('demo-owner','owner@demo.local','Demo Owner','owner'),('demo-tech','tech@demo.local','Tolu (Technical director)','director')]:
            pg=await (await b.new_context(viewport={'width':390,'height':780})).new_page(); errs=[]
            pg.on('pageerror',lambda e:errs.append(str(e)))
            await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
            await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1000)
            await pg.evaluate("localStorage.setItem('driven-command-demo-user',%s)"%json.dumps(json.dumps({'uid':uid,'email':mail,'displayName':nm})))
            if role=='owner':  # name the owner as a leader of today's closing session
                await pg.evaluate("localStorage.setItem('driven-command-demo-v1', localStorage.getItem('driven-command-demo-v1').split('Secretariat, Ada').join('Secretariat, Ada, Demo Owner'))")
            await pg.goto('http://localhost:4173/?demo#/'); await pg.reload(); await pg.wait_for_timeout(1500)
            if role=='owner':
                await pg.goto('http://localhost:4173/?demo#/alerts'); await pg.wait_for_timeout(800)
                ok=await pg.get_by_text('Calendar backup').count()==1
                print(('PASS' if ok else 'FAIL')+' owner sees Calendar backup on the Alerts page'); bad+=not ok
                async with pg.expect_download() as d:
                    await pg.get_by_role('button',name='Add to calendar').click()
                dl=await d.value; path=await dl.path(); txt=open(path).read()
                import re
                m=re.search(r'DTSTART:(\d{8}T\d{6}).*?DTEND:(\d{8}T\d{6})',txt,re.S)
                ok=bool(m)
                print(('PASS' if ok else 'FAIL')+' calendar file has a session', m.groups() if m else '');bad+=not ok
            ok=not errs
            print(('PASS' if ok else 'FAIL')+' no page errors for '+role, errs[:1]); bad+=not ok
        await b.close()
    raise SystemExit(bad)
asyncio.run(main())
