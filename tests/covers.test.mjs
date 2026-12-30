// Covers: a cover of a cover, undoing one after the session was edited, and copying a covered session to another day.
import { coverKey, lastCover, withCover, withPrayerCovers, withoutCovers, undoOnRota, isSuperseded, slotId } from '../src/lib/util.js';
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
process.exit(bad);
