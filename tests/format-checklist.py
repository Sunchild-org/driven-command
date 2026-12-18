"""Changing an event's format asks before swapping its checklist; Switch gives the new list, Cancel changes nothing;
Settings shows a 'For' picker on every checklist item; the old-settings upgrade card appears and works."""
import asyncio, re
from playwright.async_api import async_playwright

BASE = 'http://localhost:4173/?demo'

async def checklist_text(pg):
    await pg.get_by_role('tab', name='Checklist').click(); await pg.wait_for_timeout(600)
    return await pg.locator('main').inner_text()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 780})).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        ok = lambda m, c: print(('PASS ' if c else 'FAIL ') + m)

        await pg.goto(BASE + '#/programmes'); await pg.wait_for_timeout(1500)
        await pg.get_by_text('Head Start (sample)').first.click(); await pg.wait_for_timeout(900)
        t = await checklist_text(pg)
        ok('a hybrid event has venue and livestream items', 'Venue booked' in t and 'livestream' in t)

        # Cancel: nothing changes
        await pg.get_by_role('tab', name='Details').click(); await pg.wait_for_timeout(500)
        fmt = pg.locator('label.f', has_text='Format').locator('select')
        await fmt.select_option('Online'); await pg.wait_for_timeout(700)
        sheet = await pg.locator('.sheet').inner_text() if await pg.locator('.sheet').count() else ''
        ok('changing the format asks first', 'Switch to the Online checklist?' in sheet)
        await pg.screenshot(path='/tmp/fmt-sheet.png')
        await pg.get_by_role('button', name='Cancel').click(); await pg.wait_for_timeout(700)
        ok('cancel leaves the format as it was', await fmt.input_value() == 'Hybrid')

        # Switch
        await fmt.select_option('Online'); await pg.wait_for_timeout(700)
        await pg.get_by_role('button', name='Switch checklist').click(); await pg.wait_for_timeout(900)
        t = await checklist_text(pg)
        ok('after switching, the checklist is the online one', 'meeting link' in t and 'Venue booked' not in t and 'Lost property' not in t)

        # Keep: format changes, checklist stays
        await pg.get_by_role('tab', name='Details').click(); await pg.wait_for_timeout(500)
        await pg.locator('label.f', has_text='Format').locator('select').select_option('Physical'); await pg.wait_for_timeout(700)
        await pg.get_by_role('button', name='Change format, keep this checklist').click(); await pg.wait_for_timeout(900)
        t = await checklist_text(pg)
        ok('"keep this checklist" changes the format only', 'meeting link' in t and 'Venue booked' not in t)

        # Settings: the For picker
        await pg.goto(BASE + '#/settings/types'); await pg.wait_for_timeout(1200)
        await pg.get_by_text('One-day hybrid').first.click(); await pg.wait_for_timeout(800)
        n = await pg.locator('select.for-sel').count()
        ok(f'every item has a For picker ({n})', n >= 40)
        labels = await pg.locator('select.for-sel').first.locator('option').all_inner_texts()
        ok('the picker offers all six choices', len(labels) == 6 and 'Online and hybrid' in labels)
        await pg.screenshot(path='/tmp/fmt-settings.png')
        await pg.keyboard.press('Escape'); await pg.wait_for_timeout(400)

        # The upgrade card, for settings made before these checklists
        await pg.evaluate("""async () => {
          const m = await import('/src/lib/db.js').catch(() => null);
        }""")
        ok('no page errors', not errs)
        if errs: print(errs)
        await b.close()

asyncio.run(main())


async def upgrade():
    """Settings saved before these checklists: the owner is offered the upgrade, and their own types stay."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 780})).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        ok = lambda m, c: print(('PASS ' if c else 'FAIL ') + m)
        await pg.goto(BASE + '#/programmes'); await pg.wait_for_timeout(1500)
        key = await pg.evaluate("Object.keys(localStorage).find((k) => localStorage.getItem(k).includes('settings/main'))")
        await pg.evaluate("""(key) => {
          const s = JSON.parse(localStorage.getItem(key));
          const st = s['settings/main'];
          delete st.checklistVersion;
          st.types = st.types.map((t) => t.id === 'physical-day' ? { ...t, checklist: [{ id: 'o', name: 'Old phase', offset: -7, anchor: 'start', items: [{ t: 'Old item', p: true }] }] } : t);
          st.types.push({ id: 'mine', name: 'Youth hangout', format: 'Physical', checklist: [{ id: 'm', name: 'Week before', offset: -7, anchor: 'start', items: [{ t: 'Buy snacks' }] }] });
          localStorage.setItem(key, JSON.stringify(s));
        }""", key)
        await pg.reload(); await pg.wait_for_timeout(1500)
        t = await pg.locator('main').inner_text()
        ok('the owner is offered the new checklists on Events', 'New checklists for online, physical and hybrid events' in t)
        await pg.screenshot(path='/tmp/fmt-upgrade.png')
        btn = pg.get_by_role('button', name='Use the new checklists')
        await btn.click(); await pg.wait_for_timeout(300); await pg.get_by_role('button', name=re.compile('Tap again')).click(); await pg.wait_for_timeout(1200)
        t = await pg.locator('main').inner_text()
        ok('after choosing, the offer goes away', 'New checklists for online' not in t)
        st = await pg.evaluate("(key) => JSON.parse(localStorage.getItem(key))['settings/main']", key)
        phys = next(x for x in st['types'] if x['id'] == 'physical-day')
        mine = next(x for x in st['types'] if x['id'] == 'mine')
        ok('the built-in type has the new list', any('Safety plan' in i['t'] for ph in phys['checklist'] for i in ph['items']))
        ok('the owner\'s own type is untouched', mine['checklist'][0]['items'][0]['t'] == 'Buy snacks')
        ok('no page errors (upgrade)', not errs)
        await b.close()

asyncio.run(upgrade())
