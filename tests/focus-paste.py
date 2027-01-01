"""Adding the prayer focus to many dates from one paste."""
import asyncio, datetime, json
from playwright.async_api import async_playwright
URL = 'http://localhost:4173/?demo'
KEY = 'driven-command-demo-v1'
bad = 0
def chk(ok, msg, extra=''):
    global bad
    print(('PASS ' if ok else 'FAIL ') + msg + ('' if ok else ': ' + str(extra)))
    bad += not ok

SETUP = """(k) => {
  const d = JSON.parse(localStorage[k]);
  Object.keys(d).filter((x) => x.startsWith('prayers/')).forEach((x) => delete d[x]);
  const add = (id, day, start, note) => { d['prayers/' + id] = { date: '2027-01-' + day, start, end: '20:00', title: 'Prayer', host: '', moderator: '', programmeId: '', note: note || '', leads: [], createdAt: 1, updatedAt: 1 }; };
  add('past', '01', '17:00', 'Opening'); add('a', '05', '07:00'); add('b', '05', '17:00'); add('c', '06', '17:00', 'Old focus'); add('d', '11', '17:00'); add('e', '12', '17:00');
  localStorage[k] = JSON.stringify(d);
}"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 360, 'height': 760}, timezone_id='Africa/Lagos', device_scale_factor=2)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.clock.install(time=datetime.datetime.fromisoformat('2027-01-02T09:00:00+01:00'))
        await pg.goto(URL); await pg.wait_for_timeout(1000)
        await pg.evaluate(SETUP, KEY)
        await pg.goto(URL + '#/rhythms'); await pg.reload(); await pg.wait_for_timeout(1200)
        await pg.screenshot(path='/tmp/fp-page.png')
        await pg.get_by_role('button', name='Add the prayer focus by date').click(); await pg.wait_for_timeout(500)
        sheet = pg.locator('.sheet')
        box = sheet.get_by_label('Focus for each date')
        button = sheet.locator('button.pri')
        chk(await button.is_disabled(), 'nothing to save before a paste')
        await box.fill('JANUARY FOCUS\n1 Jan: Opening again\n5 Jan: Thanksgiving\nMon 6 Jan: Families'); await pg.wait_for_timeout(900)
        t = await sheet.inner_text()
        chk('6 Jan is a Wednesday' in t and await button.is_disabled(), 'a wrong day is shown in red and stops the save', t)
        await box.fill('JANUARY FOCUS\n1 Jan: Opening again\n5 Jan: Thanksgiving\nWed 6 Jan: Families\n11 - 12 Jan: The nations\n14 Jan: Youth'); await pg.wait_for_timeout(900)
        t = await sheet.inner_text()
        chk('Add to 5 sessions' in t and 'Replaces: Old focus' in t and '14 Jan: Youth' in t, 'it shows what will be saved', t)
        chk(await pg.evaluate('document.documentElement.scrollWidth') <= 360, 'fits a small phone')
        await pg.screenshot(path='/tmp/fp-sheet.png')
        await button.scroll_into_view_if_needed(); await pg.screenshot(path='/tmp/fp-sheet2.png')
        await button.click(); await pg.wait_for_timeout(600)
        d = json.loads(await pg.evaluate('(k) => localStorage[k]', KEY))
        notes = {k[8:]: v['note'] for k, v in d.items() if k.startswith('prayers/')}
        chk(notes == {'past': 'Opening', 'a': 'Thanksgiving', 'b': 'Thanksgiving', 'c': 'Families', 'd': 'The nations', 'e': 'The nations'}, 'saved on the right sessions', notes)
        chk(all(v['start'] and v['title'] == 'Prayer' for k, v in d.items() if k.startswith('prayers/')), 'nothing else on them changed')
        await pg.goto(URL + '#/rhythms?d=2027-01-05'); await pg.reload(); await pg.wait_for_timeout(700)
        chk('Thanksgiving' in await pg.inner_text('body'), 'and it shows on the rota')
        await pg.evaluate("localStorage['driven-command-demo-user'] = JSON.stringify({ uid: 'demo-music', email: 'music@demo.local', displayName: 'Ada' })")
        await pg.reload(); await pg.wait_for_timeout(1200)
        chk(await pg.get_by_text('Add the prayer focus by date').count() == 0, 'directors do not see the button')
        chk(not errs, 'no errors', errs[:2])
        await b.close()
asyncio.run(main())
raise SystemExit(bad)
