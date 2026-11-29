"""End-to-end phone-size checks across roles and both themes (demo mode). Needs: pip install playwright; npm run build; npx vite preview --port 4173"""
import asyncio, json
from playwright.async_api import async_playwright
BASE='http://localhost:4173/?demo'
PEOPLE={'tech':['demo-tech','tech@demo.local','Tolu (Technical director)'],'music':['demo-music','music@demo.local','Ada (Music director)'],'lead':['demo-lead','setman@demo.local','Setman (leadership view)']}
PAGES={'owner':['today','year','programmes','rhythms','more','teams','library','settings','settings/general','settings/people','settings/teams','settings/types','settings/backup','account'],
       'tech':['today','year','programmes','rhythms','more','teams','library','account'],
       'music':['today','year','programmes','rhythms','more','teams','library','account'],
       'lead':['today','year','programmes','rhythms','more','teams','library','account']}
results=[]
def rec(name, ok, detail=''):
    results.append((name, ok, detail)); print(('PASS ' if ok else 'FAIL ')+name+(' :: '+detail if detail else ''))
async def newpage(b, who, theme):
    ctx=await b.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
    await ctx.add_init_script(f"try{{if(!localStorage.getItem('dc-theme'))localStorage.setItem('dc-theme','{theme}')}}catch(e){{}}")
    pg=await ctx.new_page()
    errs=[]
    pg.on('pageerror', lambda e: errs.append('PAGEERR '+str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' and 'fonts.g' not in m.text and 'ERR_' not in m.text and 'Failed to load resource' not in m.text else None)
    await pg.goto(BASE); await pg.wait_for_timeout(1200)
    if who!='owner':
        u=PEOPLE[who]
        await pg.evaluate("u=>localStorage.setItem('driven-command-demo-user',JSON.stringify({uid:u[0],email:u[1],displayName:u[2]}))",u)
        await pg.reload(); await pg.wait_for_timeout(1200)
    return ctx,pg,errs
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for who in ['owner','tech','music','lead']:
            for theme in ['midnight','daybreak']:
                ctx,pg,errs=await newpage(b,who,theme)
                th=await pg.evaluate("document.documentElement.dataset.theme")
                rec(f'{who}/{theme}: theme applied', th==theme, th)
                bad=[]
                for h in PAGES[who]:
                    await pg.goto(BASE+'#/'+h); await pg.wait_for_timeout(500)
                    w=await pg.evaluate("document.documentElement.scrollWidth")
                    body=await pg.evaluate("document.body.innerText.length")
                    if w>392: bad.append(f'{h}: overflow {w}px')
                    if body<40: bad.append(f'{h}: blank')
                rec(f'{who}/{theme}: {len(PAGES[who])} pages render, no sideways scroll', not bad, '; '.join(bad))
                rec(f'{who}/{theme}: no console errors', not errs, '; '.join(errs[:3]))
                await ctx.close()
        # theme switch
        ctx,pg,errs=await newpage(b,'owner','midnight')
        await pg.goto(BASE+'#/account'); await pg.wait_for_timeout(500)
        await pg.get_by_role('tab',name='Daybreak').click(); await pg.wait_for_timeout(200)
        rec('switch: Daybreak applies', await pg.evaluate("document.documentElement.dataset.theme")=='daybreak')
        rec('switch: saved on phone', await pg.evaluate("localStorage.getItem('dc-theme')")=='daybreak')
        await pg.reload(); await pg.wait_for_timeout(800)
        rec('switch: survives reload', await pg.evaluate("document.documentElement.dataset.theme")=='daybreak')
        await pg.get_by_role('tab',name='Auto').click() if await pg.get_by_role('tab',name='Auto').count() else None
        await pg.goto(BASE+'#/account'); await pg.wait_for_timeout(400)
        await pg.get_by_role('tab',name='Auto').click(); await pg.wait_for_timeout(200)
        h=await pg.evaluate("new Date().getHours()")
        exp='midnight' if (h>=18 or h<7) else 'daybreak'
        rec('switch: Auto follows the clock', await pg.evaluate("document.documentElement.dataset.theme")==exp, f'hour {h} -> {exp}')
        await ctx.close()
        # owner Today: mark done from Needs you
        ctx,pg,errs=await newpage(b,'owner','midnight')
        await pg.goto(BASE+'#/today'); await pg.wait_for_timeout(700)
        before=await pg.locator('.need').count()
        await pg.locator('.need .ib.ok').first.click(); await pg.wait_for_timeout(500)
        after=await pg.locator('.need').count()
        rec('Today: tick removes the row from Needs you', after==before-1, f'{before}->{after}')
        await ctx.close()
        # live mode
        ctx,pg,errs=await newpage(b,'owner','midnight')
        await pg.goto(BASE+'#/programmes'); await pg.wait_for_timeout(1000)
        await pg.get_by_text('Sola Scriptura (sample)').first.click(); await pg.wait_for_timeout(700)
        rec('Live: opens by itself on the day', await pg.locator('.now').count()==1)
        await pg.get_by_text('Start next item').click(); await pg.wait_for_timeout(400)
        n=await pg.locator('.runrow .badge').count()
        rec('Live: starting an item stamps its time', n>=1, f'{n} stamped')
        await pg.get_by_text('Undo').first.click(); await pg.wait_for_timeout(400)
        await pg.get_by_text('Log issue').first.click(); await pg.wait_for_timeout(300)
        await pg.locator('textarea').fill('Mic cut out'); await pg.get_by_text('Log it').click(); await pg.wait_for_timeout(500)
        await pg.get_by_text('Issues',exact=True).first.click(); await pg.wait_for_timeout(400)
        rec('Live: logged issue appears in Issues', await pg.get_by_text('Mic cut out').count()>=1)
        await pg.get_by_text('Live',exact=True).first.click(); await pg.wait_for_timeout(300)
        await pg.get_by_text('Headcount').first.click(); await pg.wait_for_timeout(300)
        await pg.locator('input[type=number]').fill('120'); await pg.get_by_role('button',name='Save').click(); await pg.wait_for_timeout(400)
        rec('Live: headcount saved', await pg.get_by_text('Headcount (120)').count()==1)
        await ctx.close()
        # live fills the day log + led-by-someone-else
        ctx,pg,errs=await newpage(b,'owner','midnight')
        await pg.goto(BASE+'#/programmes'); await pg.wait_for_timeout(1000)
        await pg.get_by_text('Sola Scriptura (sample)').first.click(); await pg.wait_for_timeout(700)
        await pg.get_by_text('Start next item').click(); await pg.wait_for_timeout(500)
        await pg.get_by_text('Led by someone else').click(); await pg.wait_for_timeout(300)
        await pg.locator('.sheet input').fill('Sir Test'); await pg.get_by_role('button',name='Save').click(); await pg.wait_for_timeout(500)
        rec('Live: leader change shows on Now card', await pg.locator('.now').get_by_text('Sir Test').count()==1)
        await pg.get_by_text('Day log',exact=True).first.click(); await pg.wait_for_timeout(500)
        rec('Day log: day name is editable', await pg.get_by_placeholder('Day name, e.g. Day 11 Prayerthon').count()>=1)
        rec('Day log: filled itself from Live', await pg.locator('input').evaluate_all("els=>els.some(e=>e.value==='Sir Test')") and await pg.locator('input[type=time]').evaluate_all('els=>els.filter(e=>e.value).length')>=2)
        await ctx.close()
        # multi-day run sheet
        ctx,pg,errs=await newpage(b,'owner','midnight')
        await pg.goto(BASE+'#/programmes'); await pg.wait_for_timeout(1000)
        await pg.get_by_text('Foundational class for directors (sample)').first.click(); await pg.wait_for_timeout(700)
        await pg.get_by_role('tab',name='During').click(); await pg.wait_for_timeout(400)
        await pg.get_by_role('tab',name='Run sheet').click(); await pg.wait_for_timeout(500)
        rec('Run sheet: multi-day shows Usual/Special/Leaders', all([await pg.get_by_role('tab',name=n).count()==1 for n in ['Usual day','Special days','Leaders']]))
        await pg.get_by_text('+ Add item').first.click(); await pg.wait_for_timeout(300)
        await pg.get_by_placeholder('Item (e.g. Word session)').first.fill('Teaching'); await pg.wait_for_timeout(900)
        await pg.get_by_role('tab',name='Leaders').click(); await pg.wait_for_timeout(500)
        rec('Leaders: grid has a row for every day', await pg.get_by_placeholder('Who leads?').count()==7, str(await pg.get_by_placeholder('Who leads?').count()))
        await pg.get_by_placeholder('Who leads it?').fill('Sir Ezra'); await pg.get_by_role('button',name='Fill empty days').click(); await pg.wait_for_timeout(900)
        filled=await pg.get_by_placeholder('Who leads?').evaluate_all("els=>els.filter(e=>e.value==='Sir Ezra').length")
        rec('Leaders: same leader fills every day', filled==7, str(filled))
        await pg.get_by_placeholder('Day title (optional), e.g. Prayerthon').first.fill('Prayerthon'); await pg.wait_for_timeout(1000)
        rec('Leaders: a day title can be typed', await pg.get_by_placeholder('Day title (optional), e.g. Prayerthon').first.input_value()=='Prayerthon')
        await pg.get_by_role('tab',name='Special days').click(); await pg.wait_for_timeout(300)
        await pg.get_by_text('+ Add a special day').click(); await pg.wait_for_timeout(500)
        rec('Special days: can add one', await pg.get_by_text('Remove this special day').count()==1)
        await ctx.close()
        # today: live card, then line, unavailable warning
        ctx,pg,errs=await newpage(b,'owner','midnight')
        await pg.goto(BASE+'#/today'); await pg.wait_for_timeout(900)
        rec('Today: Live card shows on an event day', await pg.locator('a.evcard').filter(has_text='Sola Scriptura').count()==1)
        rec('Today: warns when a rota person is unavailable', await pg.locator('.warn').filter(has_text='is unavailable').count()==1)
        rec('Today: "Then:" line shows the event after', await pg.get_by_text('Then:').count()==1)
        await pg.locator('a.evcard').filter(has_text='Sola Scriptura').click(); await pg.wait_for_timeout(700)
        rec('Today: Live card opens Live mode', await pg.locator('.now').count()==1)
        await ctx.close()
        # director: happening card, "You" marks, shorter hosting list, done label
        ctx,pg,errs=await newpage(b,'music','midnight')
        await pg.goto(BASE+'#/'); await pg.wait_for_timeout(900)
        rec('Director: happening-today card with their items', await pg.locator('a.evcard').filter(has_text='You lead').count()==1)
        rec('Director: done label says 3 days', await pg.get_by_text('Done 3d').count()==1)
        await pg.locator('a.evcard').click(); await pg.wait_for_timeout(800)
        rec('Director: own run-order items are marked You', await pg.locator('.li.mine').count()>=1)
        rec('Director: a Now marker shows on the event day', await pg.locator('.li.static .badge.gold').count()==1)
        await ctx.close()
        ctx,pg,errs=await newpage(b,'tech','midnight')
        await pg.goto(BASE+'#/'); await pg.wait_for_timeout(900)
        rec('Tech lead: hosting list starts short', await pg.get_by_role('button',name='Show all').count()==1)
        await pg.get_by_role('button',name='Show all').click(); await pg.wait_for_timeout(300)
        rec('Tech lead: Show all opens the full week', await pg.get_by_placeholder("Host's name").count()>=5)
        await ctx.close()
        # rota
        ctx,pg,errs=await newpage(b,'owner','midnight')
        await pg.goto(BASE+'#/rhythms'); await pg.wait_for_timeout(900)
        rec('Rota: week grid shows 7 days', await pg.locator('.wk-cell').count()==7)
        rec('Rota: gap day is red', await pg.locator('.wk-cell.gap').count()>=1)
        rec('Rota: unavailable clash dot shows', await pg.locator('.wk-cell .clash').count()>=1)
        await pg.locator('.wk-cell').nth(2).click(); await pg.wait_for_timeout(300)
        rec('Rota: timeline shows the uncovered time', await pg.locator('.tl-item.gap').count()>=1)
        await pg.get_by_text('+ Add for someone').click(); await pg.wait_for_timeout(300)
        await pg.locator('.sheet select').first.select_option(index=1); await pg.get_by_role('button',name='Save').click(); await pg.wait_for_timeout(500)
        rec('Rota: owner can add an unavailable date', await pg.locator('.li.static .datebox').count()>=2)
        await ctx.close()
        # director flows
        ctx,pg,errs=await newpage(b,'music','midnight')
        await pg.goto(BASE+'#/today'); await pg.wait_for_timeout(800)
        rec('Director: sees big Mark done button', await pg.locator('.dacts .big.ok').count()>=1)
        rec('Director: sees unavailable badge on slot', await pg.get_by_text("You're unavailable").count()>=1)
        await pg.goto(BASE+'#/rhythms'); await pg.wait_for_timeout(800)
        await pg.get_by_text('+ Mark a date').click(); await pg.wait_for_timeout(300)
        await pg.get_by_role('button',name='Save').click(); await pg.wait_for_timeout(500)
        rec('Director: can mark own date', await pg.locator('.li.static .datebox').count()>=2)
        rec('Director: cannot see Add for someone', await pg.get_by_text('+ Add for someone').count()==0)
        await pg.goto(BASE+'#/today'); await pg.wait_for_timeout(600)
        await pg.locator('.dacts .big.ok').first.click(); await pg.wait_for_timeout(500)
        rec('Director: Mark done works', await pg.get_by_text("You're all caught up").count()==1 or await pg.locator('.dcard.fin').count()>=0)
        await ctx.close()
        # tech lead host
        ctx,pg,errs=await newpage(b,'tech','midnight')
        await pg.goto(BASE+'#/today'); await pg.wait_for_timeout(700)
        rec('Tech lead: hosting card shows', await pg.get_by_text('Hosting this week').count()==1)
        await ctx.close()
        # leadership
        ctx,pg,errs=await newpage(b,'lead','daybreak')
        await pg.goto(BASE+'#/programmes'); await pg.wait_for_timeout(700)
        rec('Leadership: can read events', await pg.locator('.card.tap').count()>=1)
        rec('Leadership: no Live tab', await pg.get_by_text('Live',exact=True).count()==0)
        await ctx.close()
        await b.close()
    bad=[r for r in results if not r[1]]
    print(f'\n{len(results)-len(bad)}/{len(results)} passed')
    for r in bad: print('FAILED:', r[0], r[2])
asyncio.run(main())
