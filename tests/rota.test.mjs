import { parseByDate, planRota, moveLeads, onWeekdays, sharedTimes } from '../src/lib/rota.js';
import { andList } from '../src/lib/util.js';
let bad = 0;
const t = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) bad++; };
const dec = ['Nifemi','Ibironke','Demola','Ella','Ore','Feranmi','Praise','24hrs Prayerthon','Moserere','Feranmi','Fadeyi','Mercy','Nene','Dickson','Lois','Anita','Fadeyi','Jethro','Ayomide Oladeji','Nifemi','Semilore','Ibironke','Demola','Feyishola','Ayomikun','Praise','Nene','Fadeyi','Lois','Ore','Crossover'];
const txt = dec.map((n, i) => (i + 1) + '. ' + n).join('\n');
const r = parseByDate(txt, '2026-12-01', '2026-12-31');
t('reads all 31 numbered lines as dates', r && r.rows.length === 31 && !r.unmatched.length);
t('8 Dec is the Prayerthon', r.rows.find((x) => x.date === '2026-12-08').names[0] === '24hrs Prayerthon');
t('31 Dec is Crossover', r.rows.find((x) => x.date === '2026-12-31').names[0] === 'Crossover');
t('19 Dec keeps a two-word name', r.rows.find((x) => x.date === '2026-12-19').names[0] === 'Ayomide Oladeji');
const f = parseByDate('1 Dec Nifemi\nDec 2 - Ibironke\nThu 3rd: Demola\n2026-12-04 Ella\n5th Ore & Praise', '2026-12-01', '2026-12-31');
t('reads "1 Dec", "Dec 2 -", "Thu 3rd:", ISO dates', f && f.rows.map((x) => x.date).join() === '2026-12-01,2026-12-02,2026-12-03,2026-12-04,2026-12-05');
t('two names on one date become two leads', f.rows[4].names.join('|') === 'Ore|Praise');
t('plain names are not a dated list', parseByDate('Nifemi\nIbironke', '2026-12-01', '2026-12-31') === null);
t('timed lead lines are not a dated list', parseByDate('05:00-05:20 Joy\n05:20-05:40 Femi', '2026-12-01', '2026-12-31') === null);
const out = parseByDate('1. A\n40. B', '2026-12-01', '2026-12-31');
t('a date outside the range is not silently placed', out === null || out.unmatched.length === 1);
const g = parseByDate('5 Jan Ade', '2026-12-01', '2026-12-31');
t('a month that is not in the range is reported, not misplaced', g === null || (g.rows.length === 0 || g.unmatched.length === 1));
// the turns bug: a skipped date must not move the names after it
const dates = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
const p = planRota({ dates, turns: ['A', 'B', 'C', 'D'].map((name) => [{ name }]), mode: 'turns', existing: new Set(['2026-12-02']) });
t('turns: skipping 2 Dec keeps C on 3 Dec', p.map((x) => x.date + x.leads[0].name).join() === '2026-12-01A,2026-12-03C,2026-12-04D');
const pd = planRota({ dates, mode: 'date', byDate: r, existing: new Set(['2026-12-01']) });
t('by date: existing dates are left out, the rest keep their names', pd.length === 30 && pd[0].date === '2026-12-02' && pd[0].names[0] === 'Ibironke');
const pa = planRota({ dates, turns: [[{ name: 'A' }], [{ name: 'B' }]], mode: 'all' });
t('all: every lead on every date', pa.length === 4 && pa.every((x) => x.leads.length === 2));
const s = { start: '22:00', end: '22:30', leads: [{ name: 'A', start: '22:00', end: '22:30' }] };
t('time change: a whole-session lead follows', JSON.stringify(moveLeads(s, '21:30', '22:15').map((l) => [l.start, l.end])) === '[["21:30","22:15"]]');
const s2 = { start: '22:00', end: '23:00', leads: [{ name: 'A', start: '22:00', end: '22:30' }, { name: 'B', start: '22:30', end: '23:00' }] };
t('time change: slot leads move with the start', JSON.stringify(moveLeads(s2, '21:00', '22:00').map((l) => [l.start, l.end])) === '[["21:00","21:30"],["21:30","22:00"]]');
t('leads with no times stay without times', JSON.stringify(moveLeads({ start: '22:00', end: '22:30', leads: [{ name: 'A', start: '', end: '' }] }, '21:00', '21:30')[0]) === JSON.stringify({ name: 'A', start: '', end: '' }));
t('weekday pick finds Mondays', onWeekdays([{ date: '2026-12-07' }, { date: '2026-12-08' }, { date: '2026-12-14' }], [1]).length === 2);

/* ---- January's 30 days of prayer: the ways the schedule may be pasted ---- */
const jan = (text, within = { start: '17:00', end: '23:00' }) => parseByDate(text, '2027-01-01', '2027-01-30', within);
const show = (x) => x && x.rows.map((r) => r.date.slice(8) + ' ' + r.leads.map((l) => (l.start ? l.start + '-' + l.end + ' ' : '') + l.name).join(' + ')).join(' | ');
const is = (name, got, want) => { t(name, got === want); if (got !== want) console.log('     got: ' + got + '\n    want: ' + want); };

is('dates written 01/01', show(jan('01/01 Nifemi\n02/01/2027 - Julius')), '01 Nifemi | 02 Julius');
is('WhatsApp bold and bullets', show(jan('*1 Jan* Nifemi\n• 2 Jan: _Julius_\n✅ 3 Jan Ada')), '01 Nifemi | 02 Julius | 03 Ada');
is('two timed leads on one line', show(jan('1 Jan 17:00-19:00 Nifemi, 19:00-23:00 Julius')), '01 17:00-19:00 Nifemi + 19:00-23:00 Julius');
is('one start time runs to the end', show(jan('2 Jan 18:00 Zainab')), '02 18:00-23:00 Zainab');
is('start times only: each ends when the next starts', show(jan('2 Jan 5pm Ada, 7pm Ben, 9pm Cy')), '02 17:00-19:00 Ada + 19:00-21:00 Ben + 21:00-23:00 Cy');
is('times after the name, with pm once', show(jan('3 Jan Nifemi (5-7pm), Julius (7-11pm)')), '03 17:00-19:00 Nifemi + 19:00-23:00 Julius');
is('5:00-7:00 in an evening session means pm', show(jan('4 Jan 5:00-7:00 Nifemi, 7:00-11:00 Julius')), '04 17:00-19:00 Nifemi + 19:00-23:00 Julius');
is('a date with the leads under it', show(jan('Friday 1 January\n5pm-7pm Nifemi\n7pm-11pm Julius\n\nSaturday 2 January\nAda')), '01 17:00-19:00 Nifemi + 19:00-23:00 Julius | 02 Ada');
is('the same date on two lines is one session', show(jan('1 Jan 17:00-19:00 Nifemi\n1 Jan 19:00-23:00 Julius')), '01 17:00-19:00 Nifemi + 19:00-23:00 Julius');
is('Day 1, Day 2', show(jan('Day 1 - Nifemi\nDay 2: Julius')), '01 Nifemi | 02 Julius');
is('Day 1 with its date', show(jan('Day 1 (Fri 1 Jan) - Nifemi')), '01 Nifemi');
is('weekday after the date', show(jan('1 Jan (Friday): Nifemi\n2nd January, Saturday - Julius')), '01 Nifemi | 02 Julius');
is('two people sharing a time', show(jan('1 Jan 5pm-7pm Nifemi & Ada')), '01 17:00-19:00 Nifemi + 17:00-19:00 Ada');
is('past midnight', show(jan('1 Jan 10pm-12am Ada, 12am-1am Ben', { start: '22:00', end: '01:00' })), '01 22:00-00:00 Ada + 00:00-01:00 Ben');
is('May is a month, Mayowa is a person', show(jan('1 Mayowa\n2 Junior\n3 Marcus')), '01 Mayowa | 02 Junior | 03 Marcus');

const heads = jan('30 DAYS OF PRAYER\nJANUARY 2027\nWeek 1\n1 Jan Nifemi\nWeek 2: 8-14 Jan\n8 Jan Julius');
is('headings are never names', show(heads) + ' / ' + heads.titles.length + ' / ' + heads.unread.length, '01 Nifemi | 08 Julius / 4 / 0');
const mix = jan('1 Jan Nifemi\nJulius\n3 Jan Ada');
is('a line with no date is reported, not spread over every day', show(mix) + ' / ' + mix.unread.map((u) => u.line).join(), '01 Nifemi | 03 Ada / Julius');
is('a time outside the session is reported', jan('1 Jan 2pm-4pm Nifemi').unread.length + '', '1');
is('a date with nobody under it is reported', jan('1 Jan\n2 Jan Ada').unread.map((u) => u.line + ' ' + u.why).join(), '1 Jan no name for this date');
is('a range of dates is reported', jan('1 Jan Ada\n2-4 Jan Ben').unread.map((u) => u.line).join(), '2-4 Jan Ben');
t('"5 pm Nifemi" is a time, not the 5th', jan('5 pm Nifemi\n7 pm Julius') === null);
t('a numbered list whose numbers are not dates stays a list', parseByDate('1. A\n2. B', '2027-01-10', '2027-01-20') === null);

/* ---- a time change keeps every slot inside the session ---- */
const slots = (s, a, b) => moveLeads(s, a, b).map((l) => l.start + '-' + l.end).join(' ');
const six = { start: '17:00', end: '23:00', leads: [{ start: '17:00', end: '19:00' }, { start: '19:00', end: '21:00' }, { start: '21:00', end: '23:00' }] };
is('starts later: the first slot is cut', slots(six, '18:00', '23:00'), '18:00-19:00 19:00-21:00 21:00-23:00');
is('ends earlier: the last slot is cut', slots(six, '17:00', '22:00'), '17:00-19:00 19:00-21:00 21:00-22:00');
is('ends later: the last slot is stretched', slots(six, '17:00', '23:30'), '17:00-19:00 19:00-21:00 21:00-23:30');
is('starts after a whole slot: everyone keeps a share', slots(six, '20:00', '23:00'), '20:00-21:00 21:00-22:00 22:00-23:00');
is('both ends change: everyone keeps a share', slots(six, '20:00', '22:00'), '20:00-20:40 20:40-21:20 21:20-22:00');
is('past midnight', slots({ start: '22:00', end: '00:00', leads: [{ start: '22:00', end: '23:00' }, { start: '23:00', end: '00:00' }] }, '22:00', '01:00'), '22:00-23:00 23:00-01:00');

/* ---- people who share a time are shown together ---- */
const together = (text) => sharedTimes(jan(text).rows[0].leads).map((x) => x.start + ' ' + andList(x.leads.map((l) => l.name))).join(' | ');
is('two at the same time are one line', together('1 Jan 5pm-6pm Oyin and Omoh, 6pm-7pm Rere and Nifemi'), '17:00 Oyin and Omoh | 18:00 Rere and Nifemi');
is('four at the same time are one line', together('1 Jan 9pm-11pm Tolu, Tofunmi, Feranmi and Setman'), '21:00 Tolu, Tofunmi, Feranmi and Setman');
is('same start, different end stay apart', sharedTimes([{ name: 'A', start: '17:00', end: '18:00' }, { name: 'B', start: '17:00', end: '19:00' }]).length + '', '2');
is('leads with no time stay apart', sharedTimes([{ name: 'A' }, { name: 'B' }]).length + '', '2');
is('no leads', sharedTimes(undefined).length + '', '0');
process.exit(bad);
