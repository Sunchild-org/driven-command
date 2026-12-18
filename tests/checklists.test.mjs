// Checklists by format: online, physical and hybrid get the right items, type extras are added,
// switching format keeps ticks and hand-added items, and the owner's own types are never changed.
import { buildChecklist, switchChecklist, sameItems, fits, standardChecklist } from '../src/lib/checklists.js';
import { defaultTypes, upgradeTypes, defaultSettings, NEWER_TYPES } from '../src/lib/defaults.js';

let bad = 0;
const t = (name, ok, extra = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + extra)); };
const texts = (cl) => cl.flatMap((ph) => ph.items.map((i) => i.t));
const has = (cl, re) => texts(cl).some((x) => re.test(x));
const phases = (cl) => cl.map((ph) => ph.name);

const type = defaultTypes().find((x) => x.id === 'physical-day');
const online = buildChecklist(type, 'Online');
const physical = buildChecklist(type, 'Physical');
const hybrid = buildChecklist(type, 'Hybrid');

t('online has the platform work', has(online, /meeting link/i) && has(online, /tech rehearsal/i) && has(online, /replay/i));
t('online has no venue work', !has(online, /venue|seating|first aid|supplies box/i), texts(online).filter((x) => /venue|seating/i.test(x)).join(' / '));
t('online has no setup or close-out phase', !phases(online).includes('Same day, after'), phases(online).join(', '));
t('physical has venue, safety, setup and close-out', has(physical, /venue booked/i) && has(physical, /safety plan/i) && has(physical, /venue set up/i) && has(physical, /handed back/i));
t('physical has no platform work', !has(physical, /meeting link|tech rehearsal|replay|chat/i), texts(physical).filter((x) => /link|chat|replay/i.test(x)).join(' / '));
t('hybrid has both, plus the livestream layer', has(hybrid, /venue booked/i) && has(hybrid, /meeting link/i) && has(hybrid, /livestream and a backup recording/i));
t('the livestream layer is hybrid only', !has(online, /livestream/i) && !has(physical, /livestream/i));
t('each format gets one run order lock and one second reminder',
  [online, physical].every((cl) => texts(cl).filter((x) => /locked$/i.test(x) || /^Run order (and seating layout )?locked/.test(x)).length === 1 && texts(cl).filter((x) => /^Second reminder/.test(x)).length === 1));
t('no phase is left empty', [online, physical, hybrid].every((cl) => cl.every((ph) => ph.items.length > 0)));
t('every phase keeps its timing', physical.find((p) => p.name === '1 week before').offset === -7 && physical.find((p) => p.name === 'Within 48 hours after').anchor === 'end');
t('phases stay short (at most 10 items)', [online, physical, hybrid].every((cl) => cl.every((ph) => ph.items.length <= 10)),
  [online, physical, hybrid].flatMap((cl) => cl.filter((ph) => ph.items.length > 10).map((ph) => ph.name + ' ' + ph.items.length)).join(', '));
console.log('     items: online ' + texts(online).length + ', physical ' + texts(physical).length + ', hybrid ' + texts(hybrid).length);

/* type extras */
const camp = defaultTypes().find((x) => x.id === 'camp');
t('a camp adds accommodation and check-in', has(buildChecklist(camp, 'Physical'), /accommodation/i) && has(buildChecklist(camp, 'Physical'), /check-in/i));
const series = defaultTypes().find((x) => x.id === 'series');
t('a series adds a lead for every day', has(buildChecklist(series, 'Online'), /every day of the series/i));
t('a hybrid type exists', defaultTypes().some((x) => x.id === 'hybrid-day' && x.format === 'Hybrid') && NEWER_TYPES().some((x) => x.id === 'hybrid-day'));

/* the older p:true flag still works */
t('older items marked p:true count as physical and hybrid', fits({ t: 'x', p: true }, 'Hybrid') && fits({ t: 'x', p: true }, 'Physical') && !fits({ t: 'x', p: true }, 'Online'));
t('a custom format counts as physical', fits({ t: 'x', f: 'venue' }, 'Outdoor') && !fits({ t: 'x', f: 'online' }, 'Outdoor'));

/* switching format */
const ticked = physical.map((ph) => ({ ...ph, items: ph.items.map((i) => ({ ...i, d: /approved|venue booked|invited/i.test(i.t) })) }));
ticked[1].items.push({ id: 'mine', t: 'Choir uniforms collected', d: true });
const toOnline = switchChecklist(ticked, type, 'Online');
const tickedIn = (cl) => texts(cl.map((ph) => ({ ...ph, items: ph.items.filter((i) => i.d) })));
t('ticks on items in both lists are kept', tickedIn(toOnline.checklist).some((x) => /approved/i.test(x)) && tickedIn(toOnline.checklist).some((x) => /invited/i.test(x)));
t('an item added by hand stays, in its phase', toOnline.checklist[1].items.some((i) => i.id === 'mine' && i.d));
t('ticked venue items are listed as lost', toOnline.lost.length === 1 && /venue booked/i.test(toOnline.lost[0]), JSON.stringify(toOnline.lost));
t('the new list has the online items', has(toOnline.checklist, /meeting link/i) && !has(toOnline.checklist, /seating/i));
const back = switchChecklist(toOnline.checklist, type, 'Physical');
t('switching back keeps the ticks that survived', tickedIn(back.checklist).some((x) => /approved/i.test(x)) && back.checklist.flat().length > 0);
t('the same format changes nothing', sameItems(switchChecklist(physical, type, 'Physical').checklist, physical));
t('a custom format name gets the physical list', sameItems(switchChecklist(physical, type, 'Outdoor').checklist, physical));

/* events made from the first version of the lists */
{
  const old = [
    { id: 'a', name: '4 weeks before', offset: -28, anchor: 'start', items: [{ id: 'i1', t: 'Date, time and platform or venue confirmed', d: true }, { id: 'i2', t: 'Speakers, ministers and MC confirmed', d: false }] },
    { id: 'b', name: '2 weeks before', offset: -14, anchor: 'start', items: [{ id: 'i3', t: 'Choir uniforms collected', d: true }] }
  ];
  const r = switchChecklist(old, type, 'Hybrid');
  const total = r.checklist.reduce((n, ph) => n + ph.items.length, 0);
  t('an old event switches to exactly the new list plus its own items (no doubling)', total === texts(hybrid).length + 1, total + ' vs ' + (texts(hybrid).length + 1));
  t('old template items are replaced, not kept', !has(r.checklist, /^Date, time and platform or venue confirmed$|^Speakers, ministers and MC confirmed$/));
  t('an item the team added by hand still stays', has(r.checklist, /Choir uniforms/));
  t('a ticked old template item is listed before it goes', r.lost.includes('Date, time and platform or venue confirmed'), JSON.stringify(r.lost));
}

/* the upgrade for owners with older settings */
const mine = { id: 'my-type', name: 'Youth hangout', format: 'Physical', checklist: [{ id: 'a', name: 'Week before', offset: -7, anchor: 'start', items: [{ t: 'Buy snacks' }] }] };
const oldBuiltIn = { id: 'physical-day', name: 'Sunday special', format: 'Physical', checklist: [{ id: 'b', name: 'Old', offset: -7, anchor: 'start', items: [{ t: 'Old item', p: true }] }] };
const up = upgradeTypes([oldBuiltIn, mine]);
t('the upgrade replaces built-in checklists', has(up[0].checklist, /safety plan/i) && !has(up[0].checklist, /old item/i));
t('and keeps the owner\'s name for it', up[0].name === 'Sunday special');
t('the owner\'s own types are untouched', JSON.stringify(up[1]) === JSON.stringify(mine));
t('new installs start on the new checklists', defaultSettings().checklistVersion === 2);
t('every standard item says which formats it is for', standardChecklist('camp').every((ph) => ph.items.every((i) => !!i.f)));

console.log(bad ? '\n' + bad + ' FAILED' : '\nall passed');
process.exit(bad ? 1 : 0);
