"""Prayer rota: plan by date, select and change many sessions, delete many; Your sessions for a director; repeating tasks."""
import asyncio, datetime, json
from playwright.async_api import async_playwright
T=datetime.date.today(); D=T.isoformat()
BAD=[0]
def chk(ok,msg):
    print(('PASS ' if ok else 'FAIL ')+msg)
    if not ok: BAD[0]+=1
def day(n): return (T+datetime.timedelta(days=n))
async def as_(pg,uid,mail,nm,h):
    await pg.evaluate("localStorage.setItem('driven-command-demo-user',%s)"%json.dumps(json.dumps({'uid':uid,'email':mail,'displayName':nm})))
    await pg.goto('http://localhost:4173/?demo#'+h); await pg.reload(); await pg.wait_for_timeout(1500)
async def fill(pg,label,val,scope=None):
    sc=(scope or pg); el=sc.get_by_label(label,exact=True)
    el=(el if await el.count() else sc.get_by_label(label)).last
    await el.fill(val); await el.blur(); await pg.wait_for_timeout(150)
def store(raw): return json.loads(raw)
async def prayers(pg):
    db=store(await pg.evaluate("localStorage.getItem('driven-command-demo-v1')"))
    return [v for k,v in db.items() if k.startswith('prayers/')]
async def tasks(pg):
    db=store(await pg.evaluate("localStorage.getItem('driven-command-demo-v1')"))
    return {k:v for k,v in db.items() if k.startswith('tasks/')}
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        pg=await (await b.new_context(viewport={'width':390,'height':860})).new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1200)
        OW=('demo-owner','owner@demo.local','Demo Owner')
        await as_(pg,*OW,'/rhythms')
        # --- plan by date: 10 days from day 20, night session; day 22 already exists so it is skipped
        await pg.get_by_role('button',name='One session').click(); await pg.wait_for_timeout(300)
        sh=pg.locator('.sheet').last
        await fill(pg,'Date',day(22).isoformat(),sh); await fill(pg,'Starts','22:00',sh); await fill(pg,'Ends','22:30',sh)
        await sh.get_by_role('button',name='Add session').click(); await pg.wait_for_timeout(400)
        await pg.get_by_role('button',name='Plan sessions').click(); await pg.wait_for_timeout(300)
        sh=pg.locator('.sheet').last
        await fill(pg,'From',day(20).isoformat(),sh); await fill(pg,'To',day(29).isoformat(),sh)
        await fill(pg,'Starts','22:00',sh); await fill(pg,'Ends','22:30',sh)
        names=['Nifemi','Ibironke','Demola','Ella','Ore','Feranmi','Praise','Moserere','Fadeyi','Mercy']
        lines='\n'.join('%d. %s'%(day(20+i).day,n) for i,n in enumerate(names))
        await fill(pg,'Leads (optional)',lines,sh)
        chk(await sh.get_by_text('By date:').count()==1,'a dated list is read by date')
        chk(await sh.get_by_text('9 sessions will be created').count()==1,'9 created, 1 already there is left alone')
        await fill(pg,'Note (optional)','Prayers for 2027',sh)
        await sh.get_by_role('button',name='Create 9 sessions').click(); await pg.wait_for_timeout(800)
        ps=await prayers(pg)
        night=[x for x in ps if x['start']=='22:00']
        got={x['date']:(x['leads'][0]['name'] if x['leads'] else '') for x in night}
        want={day(20+i).isoformat():n for i,n in enumerate(names) if i!=2}
        chk(all(got.get(k)==v for k,v in want.items()),'every name is on its own date (no shift after the skipped date)')
        chk(got.get(day(22).isoformat())=='', 'the existing session was not touched')
        chk(all(x.get('note')=='Prayers for 2027' for x in night if x['date']!=day(22).isoformat()),'note goes on every new session')
        # --- select: all in range, change the time; then Mondays get a focus; then delete
        await pg.get_by_role('button',name='Select').click(); await pg.wait_for_timeout(300)
        card=pg.locator('.card',has_text='Select sessions')
        await fill(pg,'From',day(20).isoformat(),card); await fill(pg,'To',day(29).isoformat(),card)
        n=await card.locator('input[type=checkbox]').count()
        chk(n==10,'range shows the 10 night sessions (%d)'%n)
        await card.get_by_role('button',name='All 10').click()
        await card.get_by_role('button',name='Change 10').click(); await pg.wait_for_timeout(300)
        sh=pg.locator('.sheet').last
        await fill(pg,'Starts','21:30',sh); await fill(pg,'Ends','22:00',sh); await fill(pg,'Host','Tolu',sh)
        await sh.get_by_role('button',name='Apply to 10 sessions').click(); await pg.wait_for_timeout(700)
        ps=[x for x in await prayers(pg) if day(20).isoformat()<=x['date']<=day(29).isoformat()]
        chk(all(x['start']=='21:30' and x['end']=='22:00' and x['host']=='Tolu' for x in ps),'time and host changed on all 10')
        chk(all((not x['leads']) or (x['leads'][0]['start']=='21:30') for x in ps),'leads moved with the new time')
        # Mondays only
        await card.get_by_role('button',name='None').click()
        mon=[x for x in ps if datetime.date.fromisoformat(x['date']).weekday()==0]
        await card.get_by_role('button',name='Mons').click()
        await card.get_by_role('button',name='Change %d'%len(mon)).click(); await pg.wait_for_timeout(300)
        sh=pg.locator('.sheet').last
        await fill(pg,'Note (e.g. prayer focus)','Charge in tongues',sh)
        await sh.get_by_role('button',name='Apply to').click(); await pg.wait_for_timeout(600)
        ps=[x for x in await prayers(pg) if day(20).isoformat()<=x['date']<=day(29).isoformat()]
        chk(all((x['note']=='Charge in tongues')==(datetime.date.fromisoformat(x['date']).weekday()==0) for x in ps),'only Mondays got the focus (%d)'%len(mon))
        # delete all 10
        await card.get_by_role('button',name='All 10').click()
        await card.get_by_role('button',name='Delete 10').click(); await pg.wait_for_timeout(600); await card.get_by_role('button',name='Tap again').click(); await pg.wait_for_timeout(700)
        ps=[x for x in await prayers(pg) if day(20).isoformat()<=x['date']<=day(29).isoformat()]
        chk(len(ps)==0,'deleted all 10 at once')
        chk(len(await prayers(pg))>=7,'sessions outside the range are untouched')
        # --- Your sessions for a director (Ada leads prayer on odd days)
        await as_(pg,'demo-music','music@demo.local','Ada (Music director)','/')
        chk(await pg.get_by_text('Your sessions').count()==1,'director sees Your sessions')
        chk(await pg.locator('.li',has_text='Daily prayer').count()>=2,'her prayer slots are listed')
        # --- repeating task: owner gives a weekly task, Tolu marks it done, the owner's phone makes the next one
        await as_(pg,*OW,'/tasks')
        await pg.get_by_label('New task').click(); await pg.wait_for_timeout(300)
        sh=pg.locator('.sheet').last
        await fill(pg,'What needs doing','Weekly stream check',sh)
        await sh.get_by_label('Person responsible').select_option(label=None, index=0) if False else None
        opts=await sh.get_by_label('Person responsible').locator('option').all_inner_texts()
        tolu=[o for o in opts if o.startswith('Tolu')][0]
        await sh.get_by_label('Person responsible').select_option(label=tolu)
        await fill(pg,'Deadline',day(2).isoformat(),sh)
        await sh.get_by_label('Repeats').select_option('weekly')
        await sh.get_by_role('button',name='Add task').click(); await pg.wait_for_timeout(500)
        chk(await pg.get_by_text('↻ Weekly').count()>=1,'the task shows it repeats')
        await as_(pg,'demo-tech','tech@demo.local','Tolu (Technical director)','/')
        chk(await pg.get_by_text('repeats weekly').count()>=1,'Tolu sees it repeats')
        await pg.locator('.dcard',has_text='Weekly stream check').get_by_role('button',name='Mark done').click(); await pg.wait_for_timeout(600)
        await as_(pg,*OW,'/tasks'); await pg.wait_for_timeout(1200)
        ts=[v for v in (await tasks(pg)).values() if v.get('title')=='Weekly stream check']
        nxt=[v for v in ts if v['status']=='todo']
        chk(len(ts)==2 and len(nxt)==1 and nxt[0]['deadline']==day(9).isoformat(),'next week\'s copy made once, due a week later')
        await pg.reload(); await pg.wait_for_timeout(1500)
        ts=[v for v in (await tasks(pg)).values() if v.get('title')=='Weekly stream check']
        chk(len(ts)==2,'opening the app again does not make another copy')
        chk(not errs,'no page errors '+str(errs[:1]))
        await b.close()
    raise SystemExit(BAD[0])
asyncio.run(main())
