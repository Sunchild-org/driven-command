"""The whole of January pasted once, on a small phone: 96 sessions, each at its own time; a second paste adds nothing."""
import asyncio, datetime, json, pathlib
from playwright.async_api import async_playwright
HERE = pathlib.Path(__file__).parent
MONTH = (HERE / 'january-schedule.txt').read_text()
WANT = json.loads((HERE / 'january-schedule.json').read_text())
bad = 0
def chk(ok, msg):
    global bad
    print(('PASS ' if ok else 'FAIL ') + msg)
    bad += not ok
def key(s): return (s['date'], s['start'], s['end'], s.get('title') or 'Daily prayer', tuple((l['name'], l['start'], l['end']) for l in s['leads']))
async def stored(pg):
    db = json.loads(await pg.evaluate("localStorage.getItem('driven-command-demo-v1')"))
    return [v for k, v in db.items() if k.startswith('prayers/')]
async def open_plan(pg, to='2027-01-30', text=MONTH, frm='2027-01-01'):
    await pg.get_by_role('button', name='Plan sessions').click()
    sh = pg.locator('.sheet')
    for label, v in [('From', frm), ('To', to), ('Leads (optional)', text)]:
        el = sh.get_by_label(label).first
        await el.fill(v); await el.blur(); await pg.wait_for_timeout(250)
    return sh
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 360, 'height': 800})).new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat('2027-01-01T13:00:00'))
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1200)
        await pg.evaluate("() => { const k = 'driven-command-demo-v1'; const db = JSON.parse(localStorage.getItem(k)); Object.keys(db).filter((x) => x.startsWith('prayers/')).forEach((x) => delete db[x]); localStorage.setItem(k, JSON.stringify(db)); }")
        await pg.goto('http://localhost:4173/?demo#/rhythms'); await pg.reload(); await pg.wait_for_timeout(1200)
        sh = await open_plan(pg)
        txt = await sh.inner_text()
        chk('96 sessions will be created' in txt, '96 sessions offered')
        chk('to correct' not in txt, 'no line in red')
        chk(await sh.get_by_label('Starts').count() == 0, 'Starts and Ends step aside')
        await sh.get_by_text('Show all 29 to check').click(); await pg.wait_for_timeout(200)
        txt = await sh.inner_text()
        chk('Recharge Session: Tayo, Mark and Setman' in txt and '8:40 pm to 9:40 pm Bola and Zara' in txt, 'the preview shows every date')
        await sh.get_by_text('Use the times in the schedule').scroll_into_view_if_needed(); await pg.screenshot(path='/tmp/month-plan.png')
        await sh.get_by_role('button', name='Create 96 sessions').click(); await pg.wait_for_timeout(1000)
        got = await stored(pg)
        chk(sorted(map(key, got)) == sorted(map(key, WANT)), 'saved exactly as written: ' + str(len(got)))
        sh = await open_plan(pg)
        txt = await sh.inner_text()
        chk('0 sessions will be created' in txt and await sh.get_by_role('button', name='Create 0').is_disabled(), 'pasting again adds nothing')
        await pg.keyboard.press('Escape'); await pg.reload(); await pg.wait_for_timeout(1200)
        # one evening session, written the old way, stays one session
        sh = await open_plan(pg, '2027-02-02', '1 Feb 5pm-6pm Ada, 6pm-7pm Ben\n2 Feb 5pm-6pm Chidi, 6pm-7pm Dayo', '2027-02-01')
        for label, v in [('Starts', '17:00'), ('Ends', '19:00')]:
            if await sh.get_by_label(label).count():
                await sh.get_by_label(label).first.fill(v); await sh.get_by_label(label).first.blur(); await pg.wait_for_timeout(150)
        chk('2 sessions will be created' in await sh.inner_text(), 'a plain evening rota still works')
        await pg.reload(); await pg.wait_for_timeout(1200)
        for r in ['rhythms?d=2027-01-05', 'rhythms?d=2027-01-14', 'today', 'overview']:
            await pg.goto('http://localhost:4173/?demo#/' + r); await pg.reload(); await pg.wait_for_timeout(900)
            chk(await pg.evaluate('document.documentElement.scrollWidth') <= 360, r + ' fits a small phone')
            if '05' in r: await pg.evaluate("document.querySelector('.tl-session').scrollIntoView()"); await pg.screenshot(path='/tmp/month-day.png')
        # a prayer focus added afterwards
        await pg.goto('http://localhost:4173/?demo#/rhythms?d=2027-01-05'); await pg.reload(); await pg.wait_for_timeout(1000)
        await pg.locator('.tl-head').first.click(); await pg.wait_for_timeout(400)
        note = pg.locator('.sheet').get_by_label('Note').first
        await note.fill('Focus: thanksgiving'); await note.blur(); await pg.wait_for_timeout(500)
        s = [v for v in await stored(pg) if v['date'] == '2027-01-05' and v['start'] == '06:00'][0]
        chk(s['note'] == 'Focus: thanksgiving' and len(s['leads']) == 4, 'a prayer focus goes on without touching the leads')
        await pg.reload(); await pg.wait_for_timeout(1000)
        chk('Focus: thanksgiving' in await pg.locator('.tl-session').first.inner_text(), 'the focus shows on the rota')
        await pg.locator('.tl-session').first.scroll_into_view_if_needed(); await pg.screenshot(path='/tmp/month-focus.png')
        chk(not errs, 'no errors ' + str(errs[:2]))
        await b.close()
asyncio.run(main())
raise SystemExit(bad)
