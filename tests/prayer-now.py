"""The "On now" card: who leads now and next, covers, the change of hour, and an event at the same time. Also the day view and "Your sessions"."""
import asyncio, datetime
from playwright.async_api import async_playwright
URL = 'http://localhost:4173/?demo'
bad = 0
def chk(ok, msg, extra=''):
    global bad
    print(('PASS ' if ok else 'FAIL ') + msg + ('' if ok else ': ' + str(extra)))
    bad += not ok

SETUP = """([who, role, event]) => {
  const k = 'driven-command-demo-v1', d = JSON.parse(localStorage[k]);
  Object.keys(d).filter((x) => x.startsWith('prayers/') || x.startsWith('programmes/')).forEach((x) => delete d[x]);
  const me = Object.values(d).find((v) => v && v.email && v.role === role);
  const names = [['Abel', 17], ['Bola', 17], ['Caleb', 18], ['Dele', 18], ['Esther', 19], ['Frank', 20]];
  const leads = names.map(([name, h], i) => ({ id: 'l' + i, name, email: name.toLowerCase() + '@x.com', start: h + ':00', end: h + 1 + ':00' }));
  if (who === 'leading') Object.assign(leads[0], { name: me.name, email: me.email });
  if (who === 'next') Object.assign(leads[2], { name: me.name, email: me.email });
  const covers = who === 'cover' ? { '2027-01-02_p1il0_abel': { itemId: 'p1il0', date: '2027-01-02', from: 'Abel', fromEmail: 'abel@x.com', name: 'Grace', email: 'grace@x.com', at: 5 } } : {};
  const prayer = { date: '2027-01-02', start: '17:00', end: '21:00', title: 'Daily prayer', host: '', moderator: '', programmeId: event === 'linked' ? 'e1' : '', covers, note: 'Prayer focus: Thanksgiving', leads, createdAt: 1, updatedAt: 1 };
  d['prayers/p1'] = prayer;
  for (const [id, date] of [['p8', '2027-01-08'], ['p12', '2027-01-12']]) d['prayers/' + id] = { ...prayer, date, covers: {} };
  if (event) {
    const runOrder = [{ id: 'r1', time: '16:00', item: 'Arrival', who: 'Henry' }, { id: 'r2', time: '17:00', item: 'Worship', who: 'Ada' }, { id: 'r3', time: '19:00', item: 'The word', who: 'Julius' }, { id: 'r4', time: '20:30', item: 'Closing', who: '' }];
    d['programmes/e1'] = { name: 'Youth Night', start: '2027-01-02', end: '2027-01-02', typeId: 'x', status: 'prep', published: true, year: 2027, runOrder, board: { date: '2027-01-02', items: runOrder }, createdAt: 1, updatedAt: 1 };
  }
  localStorage[k] = JSON.stringify(d);
  localStorage['driven-command-demo-user'] = JSON.stringify({ uid: 'u', email: me.email, displayName: me.name });
}"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        async def page(who, hour, minute=0, role='director', event='', theme='midnight'):
            ctx = await b.new_context(viewport={'width': 360, 'height': 760}, timezone_id='Africa/Lagos', device_scale_factor=2)
            await ctx.add_init_script(f"localStorage.setItem('dc-theme','{theme}')")
            pg = await ctx.new_page()
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.clock.install(time=datetime.datetime.fromisoformat(f'2027-01-02T{hour:02d}:{minute:02d}:00+01:00'))
            await pg.goto(URL); await pg.wait_for_timeout(1000)
            await pg.evaluate(SETUP, [who, role, event])
            await pg.goto(URL + '#/'); await pg.reload(); await pg.wait_for_timeout(1300)
            return pg
        row = lambda pg: pg.locator('.onnow a.nowrow', has_text='Daily prayer')
        text = lambda pg: row(pg).inner_text()

        pg = await page('', 17, 58, 'owner')
        t = await text(pg)
        chk('On now' in t and 'Abel and Bola' in t and 'Until 6:00 pm, then Caleb and Dele' in t, 'the owner sees who leads and who is next', t)
        chk('Focus: Thanksgiving' in t and 'Prayer focus' not in t, 'with the focus')
        chk((await pg.locator('.onnow').bounding_box())['y'] < 260, 'it is the first thing on the page')
        chk(await pg.locator('a.card', has_text='Daily prayer').count() == 0, "it is not repeated under Today's prayer")
        await pg.screenshot(path='/tmp/pn-owner.png')
        await pg.clock.run_for(150000); await pg.wait_for_timeout(300)
        t = await text(pg)
        chk('Caleb and Dele' in t.split('Until')[0], 'it moves to the next hour by itself', t)
        await pg.clock.fast_forward(3 * 3600 * 1000); await pg.wait_for_timeout(300)
        chk(await pg.locator('.onnow').count() == 0, 'it goes when prayer ends')

        for who, hour, minute, want in [('leading', 17, 30, "You're leading, with Bola"), ('next', 17, 30, "You're next, at 6:00 pm"), ('leading', 16, 46, 'You open, with Bola'), ('', 16, 46, 'Starts at 5:00 pm')]:
            pg = await page(who, hour, minute)
            t = await text(pg)
            chk(want in t, want, t)
            chk(await pg.evaluate('document.documentElement.scrollWidth') <= 360, 'fits a small phone')
            await pg.screenshot(path=f'/tmp/pn-{who or "soon"}-{hour}{minute}.png')
        pg = await page('', 16, 40)
        chk(await pg.locator('.onnow').count() == 0, 'nothing twenty minutes before')
        t = await text(await page('cover', 17, 30))
        chk('Grace and Bola' in t and 'Abel' not in t, 'a cover shows the person covering', t)

        pg = await page('leading', 9)
        mine = await pg.locator('.mysession').all_inner_texts()
        chk(len(mine) == 2, 'your sessions: one week, not two', mine)
        chk('With Bola' in mine[0] and 'Focus: Thanksgiving' in mine[0], 'with the partner and the focus', mine[0])
        chk('next 7 days' in await pg.inner_text('body'), 'and it says 7 days')
        await pg.locator('.mysession').first.scroll_into_view_if_needed(); await pg.screenshot(path='/tmp/pn-mine.png')
        pg = await page('leading', 9, 0, 'owner')
        chk('next 14 days' in await pg.inner_text('body') and await pg.locator('.mysession').count() == 3, 'Operations still looks 14 days ahead')

        pg = await page('', 17, 30, event='apart')
        rows = await pg.locator('.onnow a.nowrow').all_inner_texts()
        chk(len(rows) == 2 and 'Worship' in rows[0] and 'Abel and Bola' in rows[1], 'an event and prayer at once are two rows of one card', rows)
        await pg.screenshot(path='/tmp/pn-two.png')
        pg = await page('', 17, 30, 'leadership', 'apart', 'daybreak')
        await pg.goto(URL + '#/overview'); await pg.wait_for_timeout(700)
        chk(await pg.locator('.onnow a.nowrow').count() == 2, 'the overview shows it too')
        await pg.screenshot(path='/tmp/pn-light.png')
        pg = await page('', 17, 30, event='linked')
        rows = await pg.locator('.onnow a.nowrow').all_inner_texts()
        chk(len(rows) == 1 and 'Youth Night' in rows[0], "an event's own prayer is not shown twice", rows)
        await pg.screenshot(path='/tmp/pn-linked.png')

        for theme in ('midnight', 'daybreak'):
            pg = await page('next', 18, 30, theme=theme)
            await row(pg).click(); await pg.wait_for_timeout(700)
            now = pg.locator('.tl-item.is-now')
            t = await now.inner_text()
            chk(await now.count() == 1 and 'Now' in t and 'until 7:00 pm' in t, 'the day view marks the hour that is on', t)
            chk(await pg.locator('.tl-item.is-past').count() == 1, 'hours that are over fade')
            await pg.locator('.tl-session').screenshot(path=f'/tmp/pn-day-{theme}.png')
        chk(not errs, 'no errors', errs[:2])
        await b.close()
asyncio.run(main())
raise SystemExit(bad)
