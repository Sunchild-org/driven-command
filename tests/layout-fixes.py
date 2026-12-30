"""Layout and clean-up fixes: director tasks first, owner Needs you before Not confirmed, tappable warnings,
unavailable leaders in events (14 days), team and event deletes clean up, copying a year twice does not double it."""
import asyncio, datetime, json
from playwright.async_api import async_playwright
T=datetime.date.today(); D=T.isoformat()
BAD=[0]
def chk(ok,msg):
    print(('PASS ' if ok else 'FAIL ')+msg)
    if not ok: BAD[0]+=1
OW=('demo-owner','owner@demo.local','Demo Owner'); ADA=('demo-music','music@demo.local','Ada (Music director)')
async def as_(pg,u,m,n,h):
    await pg.evaluate("localStorage.setItem('driven-command-demo-user',%s)"%json.dumps(json.dumps({'uid':u,'email':m,'displayName':n})))
    await pg.goto('http://localhost:4173/?demo#'+h); await pg.reload(); await pg.wait_for_timeout(1600)
async def db(pg): return json.loads(await pg.evaluate("localStorage.getItem('driven-command-demo-v1')"))
async def put(pg,path,doc):
    await pg.evaluate("([p,d])=>{const s=JSON.parse(localStorage.getItem('driven-command-demo-v1'));s[p]=d;localStorage.setItem('driven-command-demo-v1',JSON.stringify(s));}",[path,doc])
async def y(pg,text):
    el=pg.get_by_text(text,exact=True).first
    return (await el.bounding_box() or {}).get('y',1e9) if await el.count() else 1e9
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        pg=await (await b.new_context(viewport={'width':390,'height':860})).new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1200)
        # 1. director: tasks before sessions
        await as_(pg,*ADA,'/')
        chk(await y(pg,'Open tasks') < await y(pg,'Your sessions'),'director: Open tasks come before Your sessions')
        chk(await y(pg,'Your sessions') < await y(pg,'Calendar backup'),'director: Calendar backup sits after the sessions')
        # 2. owner: Needs you before Not confirmed yet
        await as_(pg,*OW,'/')
        nc=pg.get_by_text('Not confirmed yet',exact=False)
        if await nc.count():
            chk(await y(pg,'Needs you') < (await nc.first.bounding_box())['y'],'owner: Needs you comes before Not confirmed yet')
        else: chk(True,'owner: (no Not confirmed list today)')
        # 3/4. Ada unavailable today: she leads Closing in the live event -> warning lists it and links to its Plan
        await put(pg,'unavailable/t1',{'email':'music@demo.local','name':'Ada','date':D,'note':'','by':'x','createdAt':1})
        await as_(pg,*OW,'/')
        w=pg.locator('.warn',has_text='leading but unavailable')
        chk(await w.count()==1,'owner sees "leading but unavailable"')
        chk(await w.get_by_text('Closing and announcements',exact=False).count()==1,'an event session is caught, not only prayer')
        chk(await w.get_by_text('Daily prayer',exact=False).count()>=1,'the prayer slot 3 days ahead is caught too')
        chk(await w.get_by_text('Opening prayer',exact=False).count()==0,'a session already over today is not flagged')
        await w.get_by_text('Daily prayer',exact=False).first.click(); await pg.wait_for_timeout(900)
        chk('#/rhythms?d=' in pg.url and await pg.locator('.wk-cell.sel').count()==1,'tapping a prayer warning opens the rota on that day')
        await as_(pg,*OW,'/')
        await pg.locator('.warn',has_text='leading but unavailable').get_by_text('Closing and announcements',exact=False).click(); await pg.wait_for_timeout(900)
        chk('t=run' in pg.url,'tapping an event warning opens its Plan')
        # 5a. delete an event: its linked prayer stays on the rota, unlinked
        d=await db(pg)
        pid=[k.split('/')[1] for k,v in d.items() if k.startswith('programmes/') and k.count('/')==1 and v.get('name','').startswith('Head Start')][0]
        await put(pg,'prayers/linked1',{'date':D,'start':'20:00','end':'20:30','title':'Head Start prayer','programmeId':pid,'host':'','moderator':'','leads':[]})
        await as_(pg,*OW,'/programmes/'+pid)
        await pg.get_by_role('button',name='Delete',exact=True).click(); await pg.wait_for_timeout(600); await pg.get_by_role('button',name='Tap again',exact=False).click(); await pg.wait_for_timeout(900)
        d=await db(pg)
        chk(('programmes/'+pid) not in d and d.get('prayers/linked1',{}).get('programmeId')=='','event gone; its prayer session stays, unlinked')
        # 5b. remove a team: its tasks stay, with no team
        tech=[t for t in (await db(pg))['settings/main']['teams'] if t['name']=='Technical'][0]['id']
        before=[k for k,v in (await db(pg)).items() if k.startswith('tasks/') and v.get('teamId')==tech]
        await as_(pg,*OW,'/settings/teams')
        await pg.get_by_text('Technical',exact=True).first.click(); await pg.wait_for_timeout(400)
        await pg.get_by_role('button',name='Remove team').click(); await pg.wait_for_timeout(600); await pg.get_by_role('button',name='Tap again',exact=False).click(); await pg.wait_for_timeout(900)
        d=await db(pg)
        chk(len(before)>0 and all(k in d and d[k]['teamId']=='' for k in before),'removed team: %d tasks kept, with no team'%len(before))
        chk(all(tech not in (v.get('teamIds') or []) for k,v in d.items() if k.startswith('members/')),'nobody still belongs to the removed team')
        # 6. copy a year twice
        await as_(pg,*OW,'/year')
        yr=T.year+1 if T.month>=11 else T.year
        await pg.get_by_role('button',name='Copy a past year').click(); await pg.wait_for_timeout(400)
        sh=pg.locator('.sheet').last
        btn=sh.get_by_role('button',name='Copy',exact=False).last; label=await btn.inner_text()
        await btn.click(); await pg.wait_for_timeout(1500)
        n1=len([1 for k,v in (await db(pg)).items() if k.startswith('programmes/') and k.count('/')==1])
        await pg.get_by_role('button',name='Copy a past year').click(); await pg.wait_for_timeout(400)
        sh=pg.locator('.sheet').last
        chk(await sh.get_by_text('will be skipped',exact=False).count()==1,'second copy says they are already there ('+label+')')
        chk(await sh.get_by_role('button',name='Copy 0 events').is_disabled(),'and copies nothing')
        chk(not errs,'no page errors '+str(errs[:1]))
        await b.close()
    raise SystemExit(BAD[0])
asyncio.run(main())
