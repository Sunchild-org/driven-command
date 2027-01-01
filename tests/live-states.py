import asyncio, datetime
from playwright.async_api import async_playwright
U={'owner':None,'music':['demo-music','music@demo.local','Ada (Music director)'],'lead':['demo-lead','setman@demo.local','Setman (leadership view)']}
D=datetime.date.today().isoformat()
async def run(b, who, hh, mm, shot=None, theme='midnight', w=390, seed='12:00', nextday=False):
    ctx=await b.new_context(viewport={'width':w,'height':780},device_scale_factor=2)
    await ctx.add_init_script(f"try{{localStorage.setItem('dc-theme','{theme}')}}catch(e){{}}")
    pg=await ctx.new_page()
    await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D+'T'+seed+':00'))
    await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1300)
    if U[who]: await pg.evaluate("u=>localStorage.setItem('driven-command-demo-user',JSON.stringify({uid:u[0],email:u[1],displayName:u[2]}))",U[who])
    dd=(datetime.date.today()+datetime.timedelta(days=1 if nextday else 0)).isoformat()
    await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(f'{dd}T{hh:02d}:{mm:02d}:00'))
    await pg.reload(); await pg.wait_for_timeout(1500)
    card=pg.locator('.onnow a.nowrow').first
    txt=(await card.inner_text()).replace('\n',' | ') if await card.count() else 'NO CARD'
    badge=await pg.locator('.nowmark').count()
    print(f'{who:6} {"+1d " if nextday else ""}{hh:02d}:{mm:02d} live={badge}  {txt[:170]}')
    if shot: await pg.screenshot(path=shot)
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        for who in ['owner','music','lead']:
            for hh,mm in [(10,0),(12,0),(14,30)]:
                await run(b,who,hh,mm)
        await run(b,'owner',23,30,seed='23:30')
        await run(b,'music',23,30,seed='23:30')
        for who in ['owner','music','lead']:
            await run(b,who,0,30,seed='23:30',nextday=True)
            await run(b,who,4,30,seed='23:30',nextday=True)
        await run(b,'owner',12,0,None,'day',390)
        await run(b,'music',12,0,None,'midnight',360)
        await run(b,'lead',12,0,None)
        await b.close()
asyncio.run(main())
