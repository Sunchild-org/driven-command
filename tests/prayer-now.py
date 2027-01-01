"""The card that says prayer is on: who leads now, who is next, covers, and the change of hour, on a small phone."""
import asyncio, datetime, json
from playwright.async_api import async_playwright
URL = 'http://localhost:4173/?demo'
bad = 0
def chk(ok, msg):
    global bad
    print(('PASS ' if ok else 'FAIL ') + msg)
    bad += not ok

SETUP = """(who) => {
  const k = 'driven-command-demo-v1', d = JSON.parse(localStorage[k]);
  Object.keys(d).filter((x) => x.startsWith('prayers/') || x.startsWith('programmes/')).forEach((x) => delete d[x]);
  const me = Object.values(d).find((v) => v && v.email && v.role === (who === 'owner' ? 'owner' : 'director'));
  const names = [['Abel', 17], ['Bola', 17], ['Caleb', 18], ['Dele', 18], ['Esther', 19], ['Frank', 20]];
  const leads = names.map(([name, h], i) => ({ id: 'l' + i, name, email: name.toLowerCase() + '@x.com', start: h + ':00', end: h + 1 + ':00' }));
  if (who === 'leading') Object.assign(leads[0], { name: me.name, email: me.email });
  if (who === 'next') Object.assign(leads[2], { name: me.name, email: me.email });
  const covers = who === 'cover' ? { c1: { itemId: 'p1l0', date: '2027-01-01', from: 'Abel', fromEmail: 'abel@x.com', name: 'Grace', email: 'grace@x.com', at: 5 } } : {};
  d['prayers/p1'] = { date: '2027-01-01', start: '17:00', end: '21:00', title: 'Daily prayer', host: 'Henry', moderator: '', programmeId: '', covers, note: 'Focus: thanksgiving', leads, createdAt: 1, updatedAt: 1 };
  localStorage[k] = JSON.stringify(d);
  localStorage['driven-command-demo-user'] = JSON.stringify({ uid: 'u', email: me.email, displayName: me.name });
}"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        async def page(who, hour, minute=0):
            pg = await (await b.new_context(viewport={'width': 360, 'height': 760}, timezone_id='Africa/Lagos')).new_page()
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.clock.install(time=datetime.datetime.fromisoformat(f'2027-01-01T{hour:02d}:{minute:02d}:00+01:00'))
            await pg.goto(URL); await pg.wait_for_timeout(1000)
            await pg.evaluate(SETUP, who)
            await pg.goto(URL + '#/today'); await pg.reload(); await pg.wait_for_timeout(1200)
            return pg
        card = lambda pg: pg.locator('a.evcard.islive', has_text='Daily prayer')

        pg = await page('owner', 17, 58)
        txt = await card(pg).inner_text()
        chk('Abel and Bola' in txt and 'until 6:00 pm' in txt and 'Next: Caleb and Dele at 6:00 pm' in txt, 'the owner sees who leads and who is next')
        chk('Henry' in txt and 'Focus: thanksgiving' in txt, 'with the host and the focus')
        box = await card(pg).bounding_box()
        chk(box['y'] < 260, 'it is the first thing on the page')
        await pg.screenshot(path='/tmp/pn-owner.png')
        await pg.clock.run_for(150e3); await pg.wait_for_timeout(300)
        chk('Caleb and Dele' in (await card(pg).inner_text()).split('Next')[0], 'it moves to the next hour by itself')
        await pg.clock.run_for(3 * 3600e3); await pg.wait_for_timeout(300)
        chk(await card(pg).count() == 0, 'it goes when prayer ends')

        pg = await page('leading', 17, 30)
        chk('You are leading now' in await card(pg).inner_text(), 'the person leading is told so')
        await pg.screenshot(path='/tmp/pn-lead.png')
        await card(pg).click(); await pg.wait_for_timeout(700)
        day = pg.locator('.tl-session', has_text='Daily prayer')
        chk('LIVE' in await day.inner_text() and await day.locator('.tl-item.now').count() == 1, 'the day view marks the hour that is on')
        pg2 = await page('next', 17, 30)
        chk("You're next, at 6:00 pm" in await card(pg2).inner_text(), 'the next person is told so')
        pg3 = await page('cover', 17, 30)
        txt = await card(pg3).inner_text()
        chk('Grace and Bola' in txt and 'Abel' not in txt, 'a cover shows the person covering')
        pg4 = await page('next', 19, 30)
        await pg4.goto(URL + '#/rhythms'); await pg4.wait_for_timeout(700)
        chk(await pg4.locator('.tl-item.past').count() == 2 and await pg4.locator('.tl-item.now').count() == 1, 'finished hours fade')
        await pg4.screenshot(path='/tmp/pn-day.png', full_page=True)
        pg5 = await page('owner', 16, 30)
        chk(await card(pg5).count() == 0, 'nothing before it starts')
        for x in (pg, pg2, pg4):
            chk(await x.evaluate('document.documentElement.scrollWidth') <= 360, 'fits a small phone')
        chk(not errs, 'no errors ' + str(errs[:2]))
        await b.close()
asyncio.run(main())
raise SystemExit(bad)
