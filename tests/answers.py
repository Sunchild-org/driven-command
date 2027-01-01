"""Answering for sessions, "Which Ada?", and a night session after midnight (demo mode). Needs: npx vite preview --port 4173"""
import asyncio, sys, datetime as dt
from playwright.async_api import async_playwright
B = 'http://localhost:4173/?demo'
bad = 0
def ok(name, passed, extra=''):
    global bad
    bad += 0 if passed else 1
    print(('PASS ' if passed else 'FAIL ') + name + ('' if passed else ' :: ' + str(extra)[:300]))
KEY = 'driven-command-demo-v1'
SEED = """([list, members]) => { const K='driven-command-demo-v1'; const st=JSON.parse(localStorage.getItem(K));
 Object.keys(st).filter(k=>/^(prayers|programmes|tasks|confirmations|unavailable)\\//.test(k)).forEach(k=>delete st[k]);
 list.forEach((s,i)=>{st['prayers/b'+i]={title:'Prayer',programmeId:'',host:'Tolu',moderator:'',note:'',headcount:'',createdAt:1,...s};});
 members.forEach(m=>{st['members/'+m.email]={role:'director',active:true,teamIds:[],phone:'08030000000',...m};});
 localStorage.setItem(K,JSON.stringify(st)); }"""
STORE = "p => Object.entries(JSON.parse(localStorage.getItem('driven-command-demo-v1'))).filter(x=>x[0].startsWith(p)).map(x=>x[1])"
ADA = ['demo-music', 'music@demo.local', 'Ada (Music director)']
def lead(i, s, e, name='Ada', email='music@demo.local'): return {'id': 'l' + str(i), 'name': name, 'email': email, 'start': s, 'end': e}
async def page(b, now, seed, members=[], who=None):
    c = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    await c.add_init_script("localStorage.setItem('dc-theme','daybreak')")
    pg = await c.new_page(); pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    await pg.clock.set_fixed_time(now)
    await pg.goto(B); await pg.wait_for_timeout(1200); await pg.evaluate(SEED, [seed, members])
    if who: await pg.evaluate("u=>localStorage.setItem('driven-command-demo-user',JSON.stringify({uid:u[0],email:u[1],displayName:u[2]}))", who)
    await pg.reload(); await pg.wait_for_timeout(1200)
    return pg
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        d = '2027-01-05'
        blocks = [{'date': d, 'start': s, 'end': e, 'leads': [lead(i, s, e)]} for i, (s, e) in enumerate([('12:00', '14:00'), ('17:00', '19:00'), ('20:00', '22:00')])]
        pg = await page(b, dt.datetime(2027, 1, 5, 8, 5), blocks, who=ADA)
        ok('every session has its own buttons', await pg.locator('.mysession .answers .btn.pri').count() == 3)
        await pg.locator('.mysession').nth(2).get_by_role('button', name="Can't make it").click(); await pg.wait_for_timeout(700)
        conf = await pg.evaluate(STORE, 'confirmations/')
        ok('the 8pm one can be answered while noon is still ahead', len(conf) == 1 and conf[0]['itemId'] == 'b2il2' and conf[0]['status'] == 'cant', conf)
        await pg.locator('.snotice').get_by_text("I'm ready for all 2").click(); await pg.wait_for_timeout(700)
        conf = await pg.evaluate(STORE, 'confirmations/')
        ok('"ready for all" answers the other two and leaves the 8pm answer', sorted(c['status'] for c in conf) == ['cant', 'ready', 'ready'], conf)
        await pg.locator('.snotice [aria-label=Dismiss]').click(); await pg.wait_for_timeout(300)
        ok('closing the banner does not take the answers away', await pg.locator('.mysession .answers').count() == 3)
        await pg.screenshot(path='/tmp/audit/answers.png', full_page=True)
        ok('no sideways scroll', await pg.evaluate('document.documentElement.scrollWidth') <= 390)
        ok('no errors', not pg.errs, pg.errs)

        host = [{'date': d, 'start': '17:00', 'end': '23:00', 'host': 'Ada', 'leads': []}]
        pg = await page(b, dt.datetime(2027, 1, 5, 16, 30), host, who=ADA)
        t = await pg.inner_text('main')
        ok('a host is told they host', 'You host this' in t and 'You lead this' not in t, t[:300])

        two = [{'email': 'obi@x.com', 'name': 'Ada Obi'}, {'email': 'bello@x.com', 'name': 'Ada Bello'}, {'email': 'jul@x.com', 'name': 'Julius Eze'}]
        pg = await page(b, dt.datetime(2027, 1, 5, 9, 0), [{'date': d, 'start': '17:00', 'end': '23:00', 'leads': [{'id': 'q', 'name': '', 'email': '', 'start': '17:00', 'end': '18:00'}]}], two)
        await pg.goto(B + '#/rhythms'); await pg.wait_for_timeout(800)
        await pg.locator('.tl-head').first.click(); await pg.wait_for_timeout(500)
        box = pg.get_by_placeholder("Lead's name")
        await box.fill('Obi'); await box.blur(); await pg.wait_for_timeout(900)
        saved = (await pg.evaluate(STORE, 'prayers/'))[0]['leads'][0]
        ok('a short name that fits one person becomes the full name with their email', saved['name'] == 'Ada Obi' and saved['email'] == 'obi@x.com', saved)
        await box.fill('Bola'); await box.blur(); await pg.wait_for_timeout(900)
        saved = (await pg.evaluate(STORE, 'prayers/'))[0]['leads'][0]
        ok('a new name never keeps the last person\'s email', saved['name'] == 'Bola' and saved['email'] == '', saved)
        hostbox = pg.get_by_label('Host (Technical)')
        await hostbox.fill('Ada Obi'); await hostbox.blur(); await pg.wait_for_timeout(900)
        await box.fill('Ada O'); await box.blur(); await pg.wait_for_timeout(300)
        members = await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('driven-command-demo-v1'))).filter(k=>k.startsWith('members/'))")
        ok('errors: none while editing', not pg.errs, pg.errs)

        # nobody is simply called "Ada" here, so it must ask
        pg = await page(b, dt.datetime(2027, 1, 5, 9, 0), [{'date': d, 'start': '17:00', 'end': '23:00', 'leads': [{'id': 'q', 'name': '', 'email': '', 'start': '17:00', 'end': '18:00'}]}], [{'email': 'kk1@x.com', 'name': 'Kemi Alao'}, {'email': 'kk2@x.com', 'name': 'Kemi Bright'}])
        await pg.goto(B + '#/rhythms'); await pg.wait_for_timeout(800)
        await pg.locator('.tl-head').first.click(); await pg.wait_for_timeout(500)
        box = pg.get_by_placeholder("Lead's name")
        await box.fill('Kemi'); await box.blur(); await pg.wait_for_timeout(900)
        ok('two Kemis: it asks which one', await pg.locator('.which').get_by_text('Which Kemi?').count() == 1)
        await pg.screenshot(path='/tmp/audit/which.png')
        await pg.locator('.which .chip', has_text='Kemi Bright').click(); await pg.wait_for_timeout(700)
        saved = (await pg.evaluate(STORE, 'prayers/'))[0]['leads'][0]
        ok('the tap saves the full name and the right email', saved['name'] == 'Kemi Bright' and saved['email'] == 'kk2@x.com', saved)
        ok('and the question goes away', await pg.locator('.which').count() == 0)

        night = [{'date': '2027-01-01', 'start': '22:00', 'end': '04:00', 'leads': [lead(1, '22:00', '02:00', 'Julius', ''), lead(2, '02:00', '04:00')]}]
        pg = await page(b, dt.datetime(2027, 1, 2, 1, 40), night)
        t = await pg.inner_text('main')
        ok('1:40am: Today still shows the session that is on', 'Julius\nUntil 2:00 am' in t and 'No prayer session on the rota today' not in t, t[:400])
        pg = await page(b, dt.datetime(2027, 1, 2, 1, 40), night, who=ADA)
        t = await pg.inner_text('.snotice')
        ok('and her 2am turn has the right date', 'Sat 2 Jan' in t and '2:00 am' in t, t)
        await pg.goto(B + '#/rhythms'); await pg.wait_for_timeout(800)
        ok('the rota shows it under today too', '2:00 am' in await pg.inner_text('main'))
        await b.close()
asyncio.run(main()); sys.exit(1 if bad else 0)
