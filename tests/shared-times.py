"""Two people with the same hour show as one row, on the rota, the day view, the plan preview and Today."""
import asyncio, datetime, json
from playwright.async_api import async_playwright
D = '2027-01-01'
ROTA = """1 Jan 5pm-6pm Tayo and Paul, 6pm-7pm Wale and Obed, 7pm-8pm Bisi and Gina, 8pm-9pm Clara and Nora, 9pm-10pm Abel and Bola, 10pm-11pm Lydia and Setman
2 Jan 5pm-6pm Henry and Victor, 6pm-7pm Caleb and Esther, 7pm-8pm Amos and Ebun, 8pm-9pm Uche and Ruth, 9pm-10pm Zara and Ivie, 10pm-11pm Frank and Setman
3 Jan 5pm-6pm Tayo and Bola, 6pm-7pm Clara and Wale, 7pm-8pm Abel and Paul, 8pm-9pm Lydia and Obed, 9pm-10pm Gina and Nora, 10pm-11pm Bisi and Setman"""
bad = 0
def chk(ok, msg):
    global bad
    print(('PASS ' if ok else 'FAIL ') + msg)
    bad += not ok
async def stored(pg):
    db = json.loads(await pg.evaluate("localStorage.getItem('driven-command-demo-v1')"))
    return sorted((v for k, v in db.items() if k.startswith('prayers/') and v['title'] == 'January prayer'), key=lambda v: v['date'])
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 360, 'height': 800})).new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.clock.set_fixed_time(datetime.datetime.fromisoformat(D + 'T12:00:00'))
        await pg.goto('http://localhost:4173/?demo'); await pg.wait_for_timeout(1200)
        await pg.goto('http://localhost:4173/?demo#/rhythms'); await pg.wait_for_timeout(1000)
        if not await pg.get_by_role('button', name='Plan sessions').count():
            await pg.evaluate("localStorage.setItem('driven-command-demo-user', JSON.stringify({uid:'demo-owner',email:'owner@demo.app',displayName:'Yemi'}))")
            await pg.reload(); await pg.wait_for_timeout(1200)
        await pg.get_by_role('button', name='Plan sessions').click()
        sh = pg.locator('.sheet')
        for label, v in [('Title', 'January prayer'), ('From', D), ('To', '2027-01-03'), ('Starts', '17:00'), ('Ends', '23:00'), ('Leads (optional)', ROTA)]:
            el = sh.get_by_label(label).first
            await el.fill(v); await el.blur(); await pg.wait_for_timeout(200)
        txt = await sh.inner_text()
        chk('Tayo and Paul' in txt and 'Frank and Setman' in txt, 'the preview puts pairs on one line')
        chk('3 sessions will be created' in txt, 'three sessions will be created')
        await pg.screenshot(path='/tmp/shared-plan.png')
        await sh.get_by_role('button', name='Create 3 sessions').click(); await pg.wait_for_timeout(800)
        made = await stored(pg)
        chk(len(made) == 3 and all(len(s['leads']) == 12 for s in made), 'each person is still saved on their own')
        day = pg.locator('.tl-session', has_text='January prayer')
        rows = await day.locator('.tl-item').all_inner_texts()
        chk(len(rows) == 6 and 'Tayo and Paul' in rows[0], 'the day view has six rows: ' + str([r.replace('\n', ' ') for r in rows]))
        await day.scroll_into_view_if_needed(); await pg.screenshot(path='/tmp/shared-day.png')
        await pg.get_by_text('List', exact=True).first.click(); await pg.wait_for_timeout(400)
        card = await pg.locator('button.card', has_text='January prayer').first.inner_text()
        chk(card.count('Tayo') == 1 and 'Tayo and Paul' in card and card.count(' and ') == 6, 'the list has one line per hour')
        await pg.screenshot(path='/tmp/shared-list.png')
        await pg.locator('button.card', has_text='January prayer').first.click(); await pg.wait_for_timeout(500)
        vals = await pg.locator('.sheet input').evaluate_all('els => els.map((e) => e.value)')
        chk('Tayo' in vals and 'Paul' in vals, 'the edit screen keeps one box per person')
        await pg.goto('http://localhost:4173/?demo#/today'); await pg.reload(); await pg.wait_for_timeout(1200)
        chk('Tayo and Paul (' in await pg.locator('main, body').first.inner_text(), 'Today names the pair together')
        wide = await pg.evaluate('document.documentElement.scrollWidth')
        chk(wide <= 360, 'nothing runs off a small phone')
        # a director who shares an hour, and a partner who marked the date away
        await pg.evaluate("""() => { const k = 'driven-command-demo-v1'; const db = JSON.parse(localStorage.getItem(k));
          const me = Object.entries(db).find(([p, v]) => p.startsWith('members/') && v.role === 'director')[1];
          const s = Object.values(db).find((v) => v.title === 'January prayer' && v.date === '2027-01-01');
          Object.assign(s.leads[0], { name: me.name, email: me.email });
          s.leads[1].email = 'halima@x.com';
          db['unavailable/u1'] = { email: 'halima@x.com', name: 'Paul', date: '2027-01-01', note: '' };
          localStorage.setItem(k, JSON.stringify(db));
          window.me = me; localStorage.setItem('shared-me', JSON.stringify(me)); }""")
        await pg.goto('http://localhost:4173/?demo#/rhythms'); await pg.reload(); await pg.wait_for_timeout(1200)
        rows = await pg.locator('.tl-session', has_text='January prayer').locator('.tl-item').all_inner_texts()
        chk('Unavailable' in rows[0] and rows[0].index('Paul') < rows[0].index('Unavailable'), 'the badge sits beside the person who is away')
        await pg.evaluate("() => { const m = JSON.parse(localStorage.getItem('shared-me')); localStorage.setItem('driven-command-demo-user', JSON.stringify({ uid: 'd', email: m.email, displayName: m.name })); }")
        await pg.reload(); await pg.wait_for_timeout(1300)
        first = pg.locator('.tl-session', has_text='January prayer').locator('.tl-item').first
        txt = await first.inner_text()
        chk('(you) and Paul' in txt and 'me' in (await first.get_attribute('class')).split(), 'a director sees "(you)" by their own name: ' + txt.replace('\n', ' '))
        await pg.screenshot(path='/tmp/shared-me.png')
        chk(not errs, 'no errors ' + str(errs[:2]))
        await b.close()
asyncio.run(main())
raise SystemExit(bad)
