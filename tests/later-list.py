"""Moving an event's dates, renaming it, pasted lists, long-range swaps and switching checklists."""
import asyncio, datetime, json, os, re
from playwright.async_api import async_playwright
S = os.environ.get('SITE', 'http://localhost:4173/?demo')
bad = 0
def chk(name, ok, extra=''):
    global bad; bad += not ok; print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else ' | ' + str(extra)[:400]))
D = lambda n: (datetime.date.today() + datetime.timedelta(n)).isoformat()
def session(n, who): return {'date': D(n), 'start': '17:00', 'end': '23:00', 'title': 'Prayer', 'host': '', 'programmeId': '', 'covers': {}, 'createdAt': 1, 'updatedAt': 1, 'leads': [{'id': who, 'name': who, 'email': '', 'start': '17:00', 'end': '23:00'}]}
DATA = {
    'programmes/e1': {'name': 'Camp', 'typeId': 'physical-day', 'format': 'Physical', 'start': D(10), 'end': D(12), 'status': 'approved', 'published': True, 'createdAt': 1, 'updatedAt': 1, 'runOrder': [], 'leaders': {D(10): {'i1': 'Ada'}, D(11): {'i1': 'Tolu'}}, 'dayTitles': {D(11): 'Prayerthon'}, 'specialDays': [{'id': 's', 'date': D(12), 'label': 'Last', 'items': []}]},
    'programmes/e1/private/main': {'checklist': [], 'days': [], 'attendance': [], 'issues': [], 'briefings': {}, 'review': {}, 'venue': {}, 'series': []},
    'programmes/e2': {'name': 'One day', 'typeId': 'physical-day', 'format': 'Physical', 'start': D(10), 'end': D(10), 'status': 'approved', 'published': True, 'createdAt': 1, 'updatedAt': 1, 'runOrder': []},
    'programmes/e2/private/main': {'checklist': [], 'days': [], 'attendance': [], 'issues': [], 'briefings': {}, 'review': {}, 'venue': {}, 'series': []},
    'tasks/a': {'title': 'Open one', 'status': 'todo', 'programmeId': 'e1', 'programmeName': 'Camp', 'programmeDate': D(10), 'assigneeEmail': '', 'assigneeName': '', 'teamId': '', 'deadline': '', 'notes': [], 'createdAt': 1, 'updatedAt': 1},
    'tasks/b': {'title': 'Done one', 'status': 'done', 'programmeId': 'e1', 'programmeName': 'Camp', 'programmeDate': D(10), 'assigneeEmail': '', 'assigneeName': '', 'teamId': '', 'deadline': '', 'notes': [], 'createdAt': 1, 'updatedAt': 1},
    'prayers/near': session(1, 'Ada'), 'prayers/far': session(30, 'Faraway Lead'),
}
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); c = await b.new_context(viewport={'width': 360, 'height': 740}); await c.route(lambda u: 'localhost' not in u, lambda r: r.abort())
        pg = await c.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: '[RULES]' in m.text and errs.append(m.text))
        await pg.goto(S); await pg.wait_for_timeout(1500)
        await pg.evaluate("(s) => { const K = 'driven-command-demo-v1', d = JSON.parse(localStorage[K]); for (const k in d) if (k.startsWith('prayers/')) delete d[k]; localStorage[K] = JSON.stringify(Object.assign(d, s)); }", DATA)
        await pg.reload(); await pg.wait_for_timeout(1200)
        db = lambda: pg.evaluate("JSON.parse(localStorage['driven-command-demo-v1'])")
        async def to(h): await pg.evaluate("(h) => { location.hash = '#/' + h }", h); await pg.wait_for_timeout(900)
        async def date(label, v): e = pg.get_by_label(label, exact=True); await e.fill(v); await e.blur(); await pg.wait_for_timeout(900)
        await to('programmes/e2?s=before&t=details'); await date('Starts', D(7)); e = (await db())['programmes/e2']
        chk('a one-day event simply moves', (e['start'], e['end']) == (D(7), D(7)), e)
        await to('programmes/e1?s=before&t=details'); await date('Starts', D(20)); chk('several days: it asks', await pg.get_by_text('Move the whole event').count() == 1 and await pg.get_by_text('Only change the first day').count() == 0)
        await pg.get_by_text('Move the whole event').click(); await pg.wait_for_timeout(700); d = await db(); e = d['programmes/e1']
        chk('the end, leaders, titles and special days move too', e['end'] == D(22) and sorted(e['leaders']) == [D(20), D(21)] and e['dayTitles'] == {D(21): 'Prayerthon'} and e['specialDays'][0]['date'] == D(22), e)
        chk('open tasks follow, finished ones stay', d['tasks/a']['programmeDate'] == D(20) and d['tasks/b']['programmeDate'] == D(10) and d['tasks/b']['updatedAt'] == 1)
        await date('Starts', D(19)); await pg.get_by_text('Only change the first day').click(); await pg.wait_for_timeout(700); e = (await db())['programmes/e1']; chk('or only the first day changes', (e['start'], e['end']) == (D(19), D(22)) and sorted(e['leaders']) == [D(20), D(21)], e)
        await date('Starts', D(25)); await pg.get_by_label('Close').click(); await pg.wait_for_timeout(500); chk('closing the question changes nothing', await pg.get_by_label('Starts', exact=True).input_value() == D(19) and (await db())['programmes/e1']['start'] == D(19))
        n = pg.get_by_label('Event name'); await n.fill('Camp 2027'); await n.blur(); await pg.wait_for_timeout(900); d = await db(); chk('renaming reaches its open tasks', d['tasks/a']['programmeName'] == 'Camp 2027' and d['tasks/b']['programmeName'] == 'Camp')
        await to('programmes/e2?s=during&t=run'); await pg.get_by_role('button', name='Paste a list').click(); await pg.locator('.sheet textarea').fill('10am Opening prayer - Ada\n11:30-12:30pm Teaching\n1:40 Lunch'); await pg.wait_for_timeout(300)
        chk('a pasted run order is shown before it is added', '1:40 pm · Lunch' in await pg.locator('.sheet').inner_text(), await pg.locator('.sheet').inner_text()); await pg.get_by_role('button', name='Add 3 items').click(); await pg.wait_for_timeout(700)
        r = (await db())['programmes/e2']['runOrder']; chk('with the right times', [(x['time'], x['end'], x['item'], x['who']) for x in r] == [('10:00', '', 'Opening prayer', 'Ada'), ('11:30', '12:30', 'Teaching', ''), ('13:40', '', 'Lunch', '')], r)
        await to('programmes/e2?s=after&t=finance'); await pg.get_by_role('tab', name='In', exact=True).click(); await pg.get_by_role('button', name='Paste many').click(); box = pg.get_by_placeholder('').locator('visible=true').last; box = pg.locator('main textarea').last
        await box.fill('Femi 5k\nBola\nAda N2,500 paid'); await pg.get_by_role('button', name='Add these rows').click(); await pg.wait_for_timeout(900); f = (await db())['programmes/e2/finance/main']['inflow']
        chk('pasted money: nothing is dropped', [(x['from'], x['amount']) for x in f] == [('Femi', '5000'), ('Ada paid', '2500')] and await pg.locator('main textarea').last.input_value() == 'Bola', f)
        await to('rhythms?d=' + D(1)); await pg.locator('.tl-head').first.click(); await pg.get_by_label('Swap with another lead').first.click(); await pg.wait_for_timeout(900); far = pg.locator('.sheet .li').filter(has_text='Faraway Lead'); chk('a swap can reach the end of the month', await far.count() == 1); await far.click(); await pg.wait_for_timeout(700); d = await db()
        chk('and both sessions change', d['prayers/near']['leads'][0]['name'] == 'Faraway Lead' and d['prayers/far']['leads'][0]['name'] == 'Ada')
        chk('no errors, nothing refused', not errs, errs); await b.close()
    raise SystemExit(bad)
asyncio.run(main())
