"""Nothing runs past the edge of the screen, or gets cut off, on narrow phones (320, 360 and 390 wide)."""
import asyncio
import json
from playwright.async_api import async_playwright

SITE = 'http://localhost:4173/?demo'
PEOPLE = {
    'owner': {'uid': 'demo-owner', 'email': 'owner@demo.local', 'displayName': 'Demo Owner'},
    'director': {'uid': 'demo-music', 'email': 'music@demo.local', 'displayName': 'Ada'},
    'setman': {'uid': 'demo-lead', 'email': 'setman@demo.local', 'displayName': 'Setman'},
}
OWNER_PAGES = ['/', '/programmes', '/year', '/rhythms', '/tasks', '/more', '/overview', '/alerts', '/teams', '/library',
               '/settings', '/settings/people', '/settings/teams', '/reminders']
OTHER_PAGES = ['/', '/programmes', '/year', '/rhythms', '/more', '/alerts', '/teams', '/library']
EVENT_TABS = ['before&t=details', 'before&t=checklist', 'before&t=tasks', 'before&t=briefings', 'during&t=live', 'during&t=run',
              'during&t=days', 'during&t=attendance', 'during&t=issues', 'after&t=review', 'after&t=finance', 'after&t=report']
# anything past the right edge, unless it sits in something made to scroll sideways
PAST_EDGE = """() => {
  const scrolls = (x) => { for (let p = x.parentElement; p; p = p.parentElement) { if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX) && p !== document.body && !p.matches('.sheet')) return true; } return false; };
  return [...document.querySelectorAll('body *')]
    .filter((x) => { const r = x.getBoundingClientRect(); return r.width && r.height && r.right > innerWidth + 1 && !scrolls(x); })
    .slice(0, 4).map((x) => x.tagName + '.' + x.className + ' "' + (x.textContent || x.value || '').trim().slice(0, 25) + '" ' + Math.round(x.getBoundingClientRect().right));
}"""
# a rating's name must not be wider than the space it has, or sit under the numbers
RATING_CUT = """() => [...document.querySelectorAll('.rating')].filter((row) => {
  const [name, scores] = row.children;
  const a = name.getBoundingClientRect(), b = scores.getBoundingClientRect();
  const overlaps = a.right > b.left + 1 && a.bottom > b.top + 1;
  return name.scrollWidth > name.clientWidth + 1 || overlaps;
}).map((row) => row.children[0].textContent)"""
failures = 0


def check(name, ok, extra=''):
    global failures
    if not ok:
        failures += 1
    if not ok or extra == 'show':
        print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else ' | ' + str(extra)))


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for width in (320, 360, 390):
            for who, user in PEOPLE.items():
                context = await browser.new_context(viewport={'width': width, 'height': 740}, is_mobile=True, has_touch=True)
                await context.route(lambda url: 'localhost' not in url, lambda r: r.abort())
                page = await context.new_page()
                await page.goto(SITE)
                await page.wait_for_timeout(900)
                await page.evaluate('(u) => localStorage.setItem("driven-command-demo-user", u)', json.dumps(user))
                event = await page.evaluate("Object.entries(JSON.parse(localStorage.getItem('driven-command-demo-v1'))).find(([k, v]) => /^programmes\\/[^/]+$/.test(k) && v.name.startsWith('Sola'))[0]")
                pages = OWNER_PAGES + [f'/{event}?s={t}' for t in EVENT_TABS] if who == 'owner' else OTHER_PAGES + [f'/{event}']
                for path in pages:
                    await page.goto(SITE + '#' + path)
                    await page.reload()
                    await page.wait_for_timeout(500)
                    found = await page.evaluate(PAST_EDGE)
                    check(f'{width} {who} {path}', not found, found)
                    if 'review' in path:
                        rows = await page.locator('.rating').count()
                        cut = await page.evaluate(RATING_CUT)
                        check(f'{width} review: {rows} ratings, every name shows in full', rows > 0 and not cut, cut or 'show')
                if who == 'owner':
                    for path, button in (('/rhythms', 'Plan sessions'), ('/rhythms', 'One session'), ('/programmes', None), ('/tasks', None)):
                        await page.goto(SITE + '#' + path)
                        await page.reload()
                        await page.wait_for_timeout(500)
                        await (page.get_by_role('button', name=button) if button else page.locator('.fab')).first.click()
                        await page.wait_for_timeout(400)
                        found = await page.evaluate(PAST_EDGE)
                        check(f'{width} sheet: {button or "+ on " + path}', not found, found or 'show')
                await context.close()
        await browser.close()
    print('failures:', failures)

asyncio.run(main())
