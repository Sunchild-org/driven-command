"""The faults found in the check of 27 December: links, covers, Live, rota times, scrolling, access. Needs `vite preview --port 4173`."""
import asyncio, datetime, json, os
from playwright.async_api import async_playwright
T = datetime.date.today(); D = T.isoformat()
SHOTS = os.environ.get('SHOTS')
URL = 'http://localhost:4173/?demo'
USERS = {'owner': ('demo-owner', 'owner@demo.local', 'Demo Owner'), 'coowner': ('demo-co', 'co@demo.local', 'Programmes director'),
         'ada': ('demo-music', 'music@demo.local', 'Ada'), 'tolu': ('demo-tech', 'tech@demo.local', 'Tolu'), 'setman': ('demo-lead', 'setman@demo.local', 'Setman'),
         'zara': ('demo-zara', 'zara@demo.local', 'Zara')}
BAD = [0]
def chk(name, ok, extra=''):
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else ' | ' + str(extra)[:300]))
    BAD[0] += not ok
async def clock(pg, hhmm, day=0):
    await pg.clock.set_fixed_time(datetime.datetime.fromisoformat((T + datetime.timedelta(days=day)).isoformat() + 'T' + hhmm + ':00'))
async def fresh(b, hhmm='12:00', w=360):
    c = await b.new_context(viewport={'width': w, 'height': 740}, device_scale_factor=2)
    await c.route(lambda u: 'localhost' not in u, lambda r: r.abort())
    await c.add_init_script("try{localStorage.setItem('dc-theme','midnight')}catch(e){}")
    pg = await c.new_page(); pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    await clock(pg, hhmm); await pg.goto(URL); await pg.wait_for_timeout(900)
    return pg
async def as_(pg, who, path='/'):
    u, e, n = USERS[who]
    await pg.evaluate('(u) => localStorage.setItem("driven-command-demo-user", u)', json.dumps({'uid': u, 'email': e, 'displayName': n}))
    await pg.goto(URL + '#' + path); await pg.reload(); await pg.wait_for_timeout(900)
async def db(pg): return json.loads(await pg.evaluate("localStorage.getItem('driven-command-demo-v1')"))
async def put(pg, change):
    s = await db(pg); change(s)
    await pg.evaluate("(s) => localStorage.setItem('driven-command-demo-v1', s)", json.dumps(s))
async def shot(pg, name):
    if SHOTS: await pg.screenshot(path=SHOTS + '/' + name + '.png')

async def links(b):
    pg = await fresh(b)
    for who in [u for u in USERS if u != 'zara']:
        for link in ['/', '/reminders', '/rhythms', '/tasks', '/settings/people', '/alerts?fix=1']:
            if who in ('ada', 'tolu', 'setman') and link == '/settings/people': continue  # only the owner is ever sent this one
            await as_(pg, who, link)
            chk(who + ' can open ' + link, "isn't part of your view" not in await pg.inner_text('main') and await pg.locator('.nav a.on').count() == 1)
    chk('links: no page errors', not pg.errs, pg.errs)

async def covers(b):
    pg = await fresh(b)
    def rota(s):
        for k in [k for k in s if k.startswith('prayers/')]: del s[k]
        s['prayers/p1'] = {'date': D, 'start': '17:00', 'end': '18:00', 'title': 'Prayer', 'programmeId': '', 'host': 'Tolu', 'moderator': '', 'note': '', 'headcount': '',
                           'leads': [{'id': 'a1', 'name': 'Ada', 'email': 'music@demo.local', 'start': '17:00', 'end': '18:00'}]}
        s['members/zara@demo.local'] = {'email': 'zara@demo.local', 'name': 'Zara', 'role': 'director', 'teamIds': [], 'techLead': False, 'phone': '', 'active': True}
        s['confirmations/c1'] = {'email': 'music@demo.local', 'name': 'Ada', 'progId': 'x', 'date': D, 'itemId': 'p1ia1', 'item': 'Prayer', 'status': 'cant', 'at': 1}
    await put(pg, rota); await clock(pg, '16:30')
    await as_(pg, 'setman')
    chk('Setman is not asked to take a session over', await pg.get_by_role('button', name="I'll take it").count() == 0)
    await as_(pg, 'tolu')
    await pg.context.set_offline(True)
    await pg.get_by_role('button', name="I'll take it").click(); await pg.wait_for_timeout(400)
    chk('offline: the cover is refused, not promised', 'You are offline' in await pg.locator('.toast').inner_text())
    await pg.context.set_offline(False)
    await pg.get_by_role('button', name="I'll take it").click(); await pg.wait_for_timeout(500)
    chk('Tolu takes it', len((await db(pg))['prayers/p1'].get('covers', {})) == 1)
    s = await db(pg); s['confirmations/c2'] = {**s['confirmations/c1'], 'email': 'tech@demo.local', 'name': 'Tolu', 'at': 2}
    await pg.evaluate("(s) => localStorage.setItem('driven-command-demo-v1', s)", json.dumps(s))
    await as_(pg, 'zara')
    chk('Tolu cannot make it either: others are asked', await pg.get_by_text("Tolu can't make it").count() == 1)
    await pg.get_by_role('button', name="I'll take it").click(); await pg.wait_for_timeout(500)
    await as_(pg, 'owner', '/rhythms')
    chk('the rota shows the second cover', 'Zara' in await pg.locator('.tl').inner_text(), await pg.locator('.tl').inner_text())
    await as_(pg, 'ada')
    chk('Ada is told who has it now', await pg.get_by_text('Zara is leading Prayer for you').count() == 1)
    await as_(pg, 'owner')
    await shot(pg, 'covered')
    chk('the owner sees one line, the person who has it', await pg.get_by_text('Covered (1)').count() == 1 and await pg.get_by_text('Zara is leading').count() == 1)
    await pg.get_by_role('button', name='Undo').click(); await pg.wait_for_timeout(500)
    chk('undo steps back to Tolu', await pg.get_by_text('Tolu is leading').count() == 1)
    # editing the session writes the coverer into the plan; undo must still give it back to Ada
    await as_(pg, 'owner', '/rhythms'); await pg.locator('.tl-head').first.click(); await pg.wait_for_timeout(300)
    await pg.get_by_role('button', name='+ Add lead').click(); await pg.wait_for_timeout(300)
    leads = (await db(pg))['prayers/p1']['leads']
    chk('a new lead does not start when the session ends', leads[1]['start'] == '' and leads[1]['end'] == '', leads)
    await as_(pg, 'owner'); await pg.get_by_role('button', name='Undo').click(); await pg.wait_for_timeout(500)
    p1 = (await db(pg))['prayers/p1']
    chk('undo after an edit gives it back to Ada', p1['leads'][0]['name'] == 'Ada' and p1['leads'][0]['email'] == 'music@demo.local' and not p1['covers'], p1)
    # naming the first person yourself settles it
    await as_(pg, 'tolu'); await pg.get_by_role('button', name="I'll take it").click(); await pg.wait_for_timeout(400)
    await as_(pg, 'owner', '/rhythms'); await pg.locator('.tl-head').first.click(); await pg.wait_for_timeout(300)
    box = pg.get_by_placeholder("Lead's name").first
    chk('the sheet shows who covers', await box.input_value() == 'Tolu')
    await box.fill('Ada'); await box.blur(); await pg.wait_for_timeout(500)
    p1 = (await db(pg))['prayers/p1']
    chk('typing Ada back makes it hers again', p1['leads'][0]['name'] == 'Ada' and not p1['covers'], p1)
    await pg.get_by_role('button', name='Copy to next day').click(); await pg.wait_for_timeout(300)
    chk('a second tap cannot copy twice', await pg.get_by_role('button', name='Copied').is_disabled())
    copy = [v for k, v in (await db(pg)).items() if k.startswith('prayers/') and k != 'prayers/p1']
    chk('the copy carries no covers', len(copy) == 1 and 'covers' not in copy[0] and 'hostEmail' not in copy[0], copy)
    chk('covers: no page errors', not pg.errs, pg.errs)

async def rota(b):
    pg = await fresh(b); await as_(pg, 'owner', '/rhythms')
    await pg.get_by_role('button', name='Plan sessions').click(); await pg.wait_for_timeout(300)
    d = [T + datetime.timedelta(days=i) for i in range(20, 24)]
    line = lambda x: f'{x.day} {x:%b}'
    for label, v in (('From', d[0].isoformat()), ('To', d[3].isoformat()), ('Starts', '17:00'), ('Ends', '23:00'), ('Title', 'January prayer')):
        el = pg.locator('.sheet').get_by_label(label, exact=True); await el.fill(v); await el.blur(); await pg.wait_for_timeout(120)
    box = pg.get_by_label('Leads (optional)')
    await box.fill(f'*30 DAYS OF PRAYER*\n{line(d[0])} 17:00-19:00 Ada, 19:00-23:00 Tolu\nBisi\n{line(d[2])} Kunle'); await box.blur(); await pg.wait_for_timeout(300)
    btn = pg.locator('.sheet .btn.pri.block')
    chk('a line with no date is shown and Create waits', await btn.is_disabled() and 'Fix the red line' in await btn.inner_text() and await pg.locator('.sheet .warn.err').get_by_text('Bisi').count() == 1)
    await pg.locator('.sheet .warn.err').scroll_into_view_if_needed(); await shot(pg, 'rota-red')
    chk('a name nobody has is pointed out', await pg.get_by_text('Not in People or Teams:').count() == 1)
    await box.fill(f'30 DAYS OF PRAYER\n{line(d[0])} 17:00-19:00 Ada, 19:00-23:00 Tolu\n{line(d[1])} Bisi'); await box.blur(); await pg.wait_for_timeout(300)
    await shot(pg, 'rota-ok')
    await btn.dblclick(); await pg.wait_for_timeout(500)
    made = sorted([v for v in (await db(pg)).values() if v.get('title') == 'January prayer'], key=lambda v: v['date'])
    got = [[(l['name'], l['start'], l['end']) for l in v['leads']] for v in made]
    chk('each date gets its own leads and times, once', got == [[('Ada', '17:00', '19:00'), ('Tolu', '19:00', '23:00')], [('Bisi', '17:00', '23:00')]], got)
    # change the start: the slots follow
    s = await db(pg); key = next(k for k, v in s.items() if v.get('title') == 'January prayer' and len(v['leads']) == 2)
    await as_(pg, 'owner', '/rhythms?d=' + d[0].isoformat()); await pg.locator('.tl-head').first.click(); await pg.wait_for_timeout(300)
    for v in ('01:00', '18:00'):
        await pg.locator('.sheet').get_by_label('Starts', exact=True).fill(v); await pg.wait_for_timeout(1100)
    leads = [(l['start'], l['end']) for l in (await db(pg))[key]['leads']]
    chk('starting an hour later moves the first slot only', leads == [('18:00', '19:00'), ('19:00', '23:00')], leads)
    chk('rota: no page errors', not pg.errs, pg.errs)

async def live(b):
    pg = await fresh(b)
    def two_days(s):
        for k in [k for k in s if k.startswith(('programmes/', 'prayers/'))]: del s[k]
        s['programmes/e1'] = {'name': 'Headstart', 'format': 'Physical', 'typeId': '', 'status': 'approved', 'published': True, 'start': D, 'end': (T + datetime.timedelta(days=1)).isoformat(), 'meet': {},
                              'runOrder': [{'id': 'i1', 'time': '17:00', 'end': '18:00', 'item': 'Opening', 'who': ''}, {'id': 'i2', 'time': '18:00', 'end': '20:00', 'item': 'Word', 'who': ''}, {'id': 'i3', 'time': '20:00', 'end': '21:00', 'item': 'Prayer', 'who': ''}]}
        s['programmes/e1/private/main'] = {'checklist': [], 'days': [], 'attendance': [], 'issues': [], 'review': {'ratings': {}}}
    await put(pg, two_days); await clock(pg, '17:02')
    await as_(pg, 'owner', '/programmes/e1?s=during&t=live')
    if not await pg.locator('.liveacts .main').count(): await pg.get_by_role('tab', name='Live').click(); await pg.wait_for_timeout(300)
    main = pg.locator('.liveacts .main')
    chk('two minutes in, the button starts the item running now', 'Start this item' in await main.inner_text(), await main.inner_text())
    await shot(pg, 'live')
    await main.click(); await pg.wait_for_timeout(300)
    chk('it stamps Opening, not Word', (await db(pg))['programmes/e1/private/main']['live']['started'] == {'i1': '17:02'})
    chk('and then offers the next', 'Start next item' in await main.inner_text())
    await main.click(); await pg.wait_for_timeout(200)
    chk('a quick second tap starts nothing', (await db(pg))['programmes/e1/private/main']['live']['started'] == {'i1': '17:02'})
    await pg.wait_for_timeout(2100); await clock(pg, '18:01'); await main.click(); await pg.wait_for_timeout(2100)
    await clock(pg, '20:00'); await main.dblclick(); await pg.wait_for_timeout(700)
    chk('a double tap on the last start does not end the programme', not (await db(pg))['programmes/e1/private/main']['live'].get('ended'))
    await main.click(); await pg.wait_for_timeout(600); await main.click(); await pg.wait_for_timeout(400)
    chk('asked twice, the day ends', (await db(pg))['programmes/e1/private/main']['live']['ended'] == '20:00')
    await clock(pg, '17:01', 1); await pg.reload(); await pg.wait_for_timeout(900)
    await pg.locator('.liveacts .main').click(); await pg.wait_for_timeout(300)
    lv = (await db(pg))['programmes/e1/private/main']['live']
    chk('the second day starts clean', lv['started'] == {'i1': '17:01'} and not lv.get('ended'), lv)
    # rehearsal
    await clock(pg, '17:02', -1); before = json.dumps((await db(pg))['programmes/e1/private/main'].get('days')); board = json.dumps((await db(pg))['programmes/e1'].get('board'))
    await pg.reload(); await pg.wait_for_timeout(900)
    chk('before the day it says Practice', await pg.get_by_text('Practice.').count() == 1)
    await pg.locator('.liveacts .main').click(); await pg.wait_for_timeout(300)
    s = await db(pg)
    chk('practice stays out of the Day log and off the board', json.dumps(s['programmes/e1/private/main'].get('days')) == before and json.dumps(s['programmes/e1'].get('board')) == board)
    chk('live: no page errors', not pg.errs, pg.errs)

async def layout(b):
    pg = await fresh(b); await as_(pg, 'owner', '/')
    await pg.evaluate('scrollTo(0, 600)'); await pg.wait_for_timeout(200)
    await pg.locator('.nav a', has_text='Events').click(); await pg.wait_for_timeout(300)
    chk('a new page opens at the top', await pg.evaluate('scrollY') == 0)
    chk('with its + button showing', not await pg.evaluate("document.body.classList.contains('scroll-down')"))
    await as_(pg, 'owner', '/rhythms'); await pg.locator('.tl-head').first.click(); await pg.wait_for_timeout(200)
    await pg.get_by_role('button', name='Paste').click(); await pg.wait_for_timeout(200)
    for _ in range(2): await pg.locator('.sheet button[aria-label="Close"]').last.click(); await pg.wait_for_timeout(200)
    chk('after two sheets the page scrolls again', await pg.evaluate('document.body.style.overflow') == '')
    await pg.context.set_offline(True); await pg.evaluate("dispatchEvent(new Event('offline'))"); await pg.wait_for_timeout(200)
    await pg.evaluate("document.querySelector('.pill .ell').textContent = 'Offline · saved'")
    for w in (320, 360, 390):
        await pg.set_viewport_size({'width': w, 'height': 740}); await pg.wait_for_timeout(150)
        chk(f'offline at {w}: nothing runs off the side', await pg.evaluate('document.documentElement.scrollWidth') <= w, await pg.evaluate('document.documentElement.scrollWidth'))
        if w == 360: await shot(pg, 'offline')
    await pg.context.set_offline(False)
    await as_(pg, 'ada', '/alerts'); await pg.get_by_text('Alerts without data').scroll_into_view_if_needed(); await shot(pg, 'calendar')
    await as_(pg, 'owner', '/rhythms?d=' + (T + datetime.timedelta(days=1)).isoformat()); await shot(pg, 'day')
    chk('layout: no page errors', not pg.errs, pg.errs)

async def access(b):
    pg = await fresh(b)
    await as_(pg, 'owner', '/settings/people'); await pg.get_by_role('button', name='Add a person').click()
    await pg.get_by_label('Gmail address').fill('Owner@demo.local'); await pg.get_by_label('Name', exact=True).fill('Oops'); await pg.wait_for_timeout(700)
    await pg.get_by_role('button', name='Give access').last.click(); await pg.wait_for_timeout(300)
    m = (await db(pg))['members/owner@demo.local']
    chk('adding someone twice changes nothing', m['role'] == 'owner' and m['name'] == 'Demo Owner' and 'already on the list' in await pg.locator('.toast').inner_text(), m)
    await put(pg, lambda s: s['members/music@demo.local'].update(active=False))
    await as_(pg, 'ada'); await shot(pg, 'paused')
    chk('a paused person is told so', 'Your access is paused' in await pg.inner_text('body'))
    chk('access: no page errors', not pg.errs, pg.errs)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for part in (links, covers, rota, live, layout, access):
            try: await part(b)
            except Exception as e: chk(part.__name__ + ' ran to the end', False, e)
        await b.close()
    raise SystemExit(BAD[0])
asyncio.run(main())
