// Covers: a cover of a cover, undoing one after the session was edited, and copying a covered session to another day.
import { coverKey, lastCover, withCover, withPrayerCovers, withoutCovers, undoOnRota, isSuperseded, slotId, placeCover, holderOf } from '../src/lib/util.js';
let bad = 0;
const is = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n   got  ' + JSON.stringify(got) + '\n   want ' + JSON.stringify(want))); if (!ok) bad++; };
const D = '2027-01-05';
const mail = (n) => n.toLowerCase() + '@x.com';
const covers = (itemId, ...pairs) => Object.fromEntries(pairs.map(([from, name], i) => [coverKey(D, itemId, from), { from, fromEmail: mail(from), name, email: mail(name), at: i + 1, date: D, itemId }]));
const slot = 's1' + slotId({ id: 'a' }, 0);
const rota = (c, names = ['Ada', 'Zoe']) => ({ id: 's1', date: D, host: 'Hal', leads: names.map((n, i) => ({ id: 'ab'[i], name: n, email: mail(n) })), covers: c });
const who = (s) => withPrayerCovers(s).leads.map((l) => l.name).join();

/* one after another */
is('one cover', who(rota(covers(slot, ['Ada', 'Ben']))), 'Ben,Zoe');
is('the cover is covered', who(rota(covers(slot, ['Ada', 'Ben'], ['Ben', 'Cy']))), 'Cy,Zoe');
is('and that one too', who(rota(covers(slot, ['Ada', 'Ben'], ['Ben', 'Cy'], ['Cy', 'Dan']))), 'Dan,Zoe');
is('the email follows the name', withPrayerCovers(rota(covers(slot, ['Ada', 'Ben'], ['Ben', 'Cy']))).leads[0].email, 'cy@x.com');
is('it can come back to the first person without going round for ever', who(rota(covers(slot, ['Ada', 'Ben'], ['Ben', 'Ada']))), 'Ada,Zoe');
is('the host too', withPrayerCovers(rota(covers('s1host', ['Hal', 'Ben'], ['Ben', 'Cy']))).host, 'Cy');
is('an event item too', withCover('Ada & Zoe', covers('it', ['Ada', 'Ben'], ['Ben', 'Cy']), D, 'it'), 'Cy, Zoe');
is('another day is untouched', withCover('Ada', covers('it', ['Ada', 'Ben']), '2027-01-06', 'it'), 'Ada');
is('older covers saved by position still count', who(rota(covers('s1l0', ['Ada', 'Ben']))), 'Ben,Zoe');
const two = covers(slot, ['Ada', 'Ben'], ['Ben', 'Cy']);
is('only the last one says who has it', Object.values(two).map((c) => isSuperseded(two, c)), [true, false]);
is('nobody covered', lastCover({}, D, [slot], 'Ada'), null);

/* undo */
const undone = (s, key) => { const c = { ...s.covers }; const patch = undoOnRota(s, key); delete c[key]; return who({ ...s, ...patch, covers: c }); };
const ada = coverKey(D, slot, 'Ada'), ben = coverKey(D, slot, 'Ben');
is('undo gives it back', undone(rota(covers(slot, ['Ada', 'Ben'])), ada), 'Ada,Zoe');
is('undo leaves the plan alone when it was never edited', undoOnRota(rota(covers(slot, ['Ada', 'Ben'])), ada), {});
is('undo after the session was edited still gives it back', undone(rota(covers(slot, ['Ada', 'Ben']), ['Ben', 'Zoe']), ada), 'Ada,Zoe');
is('and puts the email back', undoOnRota(rota(covers(slot, ['Ada', 'Ben']), ['Ben', 'Zoe']), ada).leads[0].email, 'ada@x.com');
is('undo the second of two', undone(rota(two), ben), 'Ben,Zoe');
is('undo a host after an edit', undoOnRota({ ...rota(covers('s1host', ['Hal', 'Ben'])), host: 'Ben' }, coverKey(D, 's1host', 'Hal')), { host: 'Hal' });

/* copy to the next day */
const copy = withoutCovers(withPrayerCovers(rota({ ...two, ...covers('s1host', ['Hal', 'Ben']) })));
is('a copy has the people first planned', [copy.leads.map((l) => l.name).join(), copy.leads[0].email, copy.host], ['Ada,Zoe', 'ada@x.com', 'Hal']);
is('and carries no covers', ['covers' in copy, 'hostEmail' in copy], [false, false]);

/* taking turns: the real way covers are added, one after another, on the newest copy */
const take = (s, from, name, now = 1) => {
  const cover = { from, fromEmail: mail(from), name, email: mail(name), at: now, date: D, itemId: slot };
  const spot = placeCover(s, cover);
  return spot.taken ? { ...s, refused: spot.taken } : { ...s, refused: null, covers: { ...(s.covers || {}), [spot.key]: { ...cover, at: spot.at } } };
};
let g = rota(undefined);
g = take(g, 'Ada', 'Ben'); is('Ben takes it', who(g), 'Ben,Zoe');
g = take(g, 'Ben', 'Ada'); is('it comes back to Ada', [who(g), g.refused], ['Ada,Zoe', null]);
g = take(g, 'Ada', 'Cy'); is('and Ada can be covered a second time', [who(g), g.refused], ['Cy,Zoe', null]);
is('a second tap by someone else is told who has it', take(g, 'Ada', 'Dan').refused, 'Cy');
is('exactly one cover says who has it', Object.values(g.covers).filter((c) => !isSuperseded(g.covers, c)).map((c) => c.name), ['Cy']);
/* saving the session in between writes the person covering into the plan */
const save = (s) => ({ ...s, leads: withPrayerCovers(s).leads });
g = take(save(take(rota(undefined), 'Ada', 'Ben')), 'Ben', 'Ada'); is('cover, edit, cover back', who(g), 'Ada,Zoe');
g = take(save(take(take(rota(undefined), 'Ada', 'Ben'), 'Ben', 'Cy')), 'Cy', 'Ben'); is('two covers, edit, back to the first of them', who(g), 'Ben,Zoe');
/* many random evenings: whoever took it last always has it */
const people = ['Ada', 'Ben', 'Cy', 'Dan'];
let wrong = 0;
for (let n = 0; n < 20000; n++) {
  let s = rota(undefined), has = 'Ada';
  for (let step = 0; step < 6; step++) {
    if (Math.random() < 0.3) { s = save(s); continue; }
    const next = people.filter((x) => x !== has)[Math.floor(Math.random() * 3)];
    s = take(s, has, next, Math.floor(Math.random() * 5)); // phones with clocks that disagree
    has = next;
    if (withPrayerCovers(s).leads[0].name !== has) { wrong++; break; }
  }
}
is('20,000 random evenings', wrong, 0);
/* two leads of one event item */
const both = { ...covers('it', ['Ada', 'Cy'], ['Ben', 'Ada']) };
is('Cy covers Ada, then Ada takes Ben\'s part', withCover('Ada, Ben', both, D, 'it'), 'Cy, Ada');
/* someone put on the slot since, by hand */
is('undo leaves a person named since alone', undoOnRota(rota(covers(slot, ['Ada', 'Ben']), ['Dan', 'Zoe']), ada), {});
is('a session moved to another day has nobody covering', holderOf({ ...rota(undefined), date: '2027-01-09' }, { date: D, itemId: slot }), '');
process.exit(bad);
