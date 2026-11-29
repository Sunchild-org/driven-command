import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':390,'height':800})
        pg=await ctx.new_page()
        errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(2500)
        ready=await pg.evaluate("navigator.serviceWorker.ready.then(r=>!!r.active)")
        await pg.reload(); await pg.wait_for_timeout(1500)
        ctrl=await pg.evaluate("!!navigator.serviceWorker.controller")
        keys=await pg.evaluate("caches.keys().then(async k=>{const c=await caches.open(k[0]);return (await c.keys()).length})")
        print('sw active',ready,'controlling',ctrl,'cached files',keys)
        await ctx.set_offline(True)
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(2500)
        txt=await pg.inner_text('body')
        print('offline opens app:', len(txt)>100 and 'could not start' not in txt, txt[:80].replace('\n',' '))
        print('errors',errs[:3])
        await b.close()
asyncio.run(main())
