// The calendar robot's logic, with fake data (the Google calls themselves cannot be run outside Google).
const { decodeDoc, wantedInvites, planSync } = await import('../robot/core.js');
let bad = 0; const t = (n, ok, x = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ' ' + x)); };
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const D = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };

// Firestore's typed answer is turned back into a plain object
const d = decodeDoc({ name: 'projects/p/databases/(default)/documents/programmes/abc', fields: { name: { stringValue: 'Vigil' }, n: { integerValue: '3' }, pub: { booleanValue: true }, list: { arrayValue: { values: [{ stringValue: 'a' }, { mapValue: { fields: { x: { integerValue: '1' } } } }] } } } });
t('decodes a Firestore document', d.id === 'abc' && d.name === 'Vigil' && d.n === 3 && d.pub === true && d.list[0] === 'a' && d.list[1].x === 1);

const settings = { teams: [{ id: 't1', name: 'Music', people: [{ id: 'a', title: 'Director', name: 'Ada Obi', email: 'ada@x.com' }, { id: 'b', title: 'Assistant', name: 'Bisi', email: '' }] }] };
const members = [{ name: 'Tolu Ade', email: 'tolu@x.com' }];
const prog = { id: 'p1', name: 'Vigil', start: D(1), end: D(1), status: 'approved', published: true, runOrder: [
  { id: 'r1', time: '18:00', end: '19:00', item: 'Opening prayer', who: 'Ada' },
  { id: 'r2', time: '19:00', end: '', item: 'Message', who: 'Tolu, Bisi, Guest Minister' }] };
const base = { settings, members, progs: [prog], prayers: [] };

let { wanted, skipped } = wantedInvites(base);
t('one invite for each person with an email', wanted.length === 2 && wanted.some((w) => w.email === 'ada@x.com') && wanted.some((w) => w.email === 'tolu@x.com'), JSON.stringify(wanted.map((w) => w.email)));
t('people without an email, and guests, are reported not invited', skipped.includes('Bisi') && skipped.includes('Guest Minister'), String(skipped));
const ada = wanted.find((w) => w.email === 'ada@x.com');
t('the invite uses the real start and end', new Date(ada.end).getTime() - new Date(ada.start).getTime() === 60 * 60e3);
t('a session with no end time gets 45 minutes', (() => { const x = wanted.find((w) => w.email === 'tolu@x.com'); return x.end - x.start === 45 * 60e3; })());

t('an event that is not published sends nothing', wantedInvites({ ...base, progs: [{ ...prog, published: false }] }).wanted.length === 0);
t('an idea sends nothing', wantedInvites({ ...base, progs: [{ ...prog, status: 'idea' }] }).wanted.length === 0);
t('an event far away sends nothing yet', wantedInvites({ ...base, progs: [{ ...prog, start: D(40), end: D(40) }] }).wanted.length === 0);

// a cover moves the invite to the new person
const covered = { ...prog, covers: { [`${D(1)}_r1_ada`]: { name: 'Tolu Ade', email: 'tolu@x.com', from: 'Ada' } } };
const cw = wantedInvites({ ...base, progs: [covered] }).wanted.filter((w) => w.title.includes('Opening'));
t('after a cover the invite is for the person who took it', cw.length === 1 && cw[0].email === 'tolu@x.com', JSON.stringify(cw.map((w) => w.email)));

// what to do compared with what is on the calendar
const now = Date.now();
const ex = (w) => ({ eventId: 'e-' + w.key, key: w.key, start: w.start, end: w.end, title: w.title });
let s = planSync([], wanted, now);
t('nothing on the calendar: create all', s.create.length === 2 && !s.update.length && !s.remove.length);
s = planSync(wanted.map(ex), wanted, now);
t('already up to date: do nothing', !s.create.length && !s.update.length && !s.remove.length);
s = planSync(wanted.map((w) => ({ ...ex(w), start: w.start - 3600e3 })), wanted, now);
t('time changed: update, not create', s.update.length === 2 && !s.create.length && s.update[0].eventId.startsWith('e-'));
s = planSync([...wanted.map(ex), { eventId: 'old', key: 'gone|x@x.com', start: now + 5 * 3600e3, end: now + 6 * 3600e3, title: 'Old' }], wanted, now);
t('a session that no longer needs them: cancel', s.remove.length === 1 && s.remove[0].eventId === 'old');
s = planSync([{ eventId: 'past', key: 'gone|x@x.com', start: now - 5 * 3600e3, end: now - 4 * 3600e3, title: 'Past' }], [], now);
t('sessions already over are never cancelled', s.remove.length === 0);
process.exit(bad ? 1 : 0);
