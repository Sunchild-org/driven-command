import { parseByDate, planRota, moveLeads, onWeekdays, sharedTimes, sessionsByTime, OWN_TIMES } from '../src/lib/rota.js';
import { readFileSync } from 'node:fs';
import { andList } from '../src/lib/util.js';
let bad = 0;
const t = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) bad++; };
const dec = ['Kelechi','Ibironke','Demola','Ella','Ore','Segun','Praise','24hrs Prayerthon','Chinwe','Segun','Fadeyi','Mercy','Uju','Dickson','Lois','Anita','Fadeyi','Jethro','Obinna Oladeji','Kelechi','Semilore','Ibironke','Demola','Feyishola','Ayomikun','Praise','Uju','Fadeyi','Lois','Ore','Crossover'];
const txt = dec.map((n, i) => (i + 1) + '. ' + n).join('\n');
const r = parseByDate(txt, '2026-12-01', '2026-12-31');
t('reads all 31 numbered lines as dates', r && r.rows.length === 31 && !r.unmatched.length);
t('8 Dec is the Prayerthon', r.rows.find((x) => x.date === '2026-12-08').names[0] === '24hrs Prayerthon');
t('31 Dec is Crossover', r.rows.find((x) => x.date === '2026-12-31').names[0] === 'Crossover');
t('19 Dec keeps a two-word name', r.rows.find((x) => x.date === '2026-12-19').names[0] === 'Obinna Oladeji');
const f = parseByDate('1 Dec Kelechi\nDec 2 - Ibironke\nThu 3rd: Demola\n2026-12-04 Ella\n5th Ore & Praise', '2026-12-01', '2026-12-31');
t('reads "1 Dec", "Dec 2 -", "Thu 3rd:", ISO dates', f && f.rows.map((x) => x.date).join() === '2026-12-01,2026-12-02,2026-12-03,2026-12-04,2026-12-05');
t('two names on one date become two leads', f.rows[4].names.join('|') === 'Ore|Praise');
t('plain names are not a dated list', parseByDate('Kelechi\nIbironke', '2026-12-01', '2026-12-31') === null);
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

is('dates written 01/01', show(jan('01/01 Kelechi\n02/01/2027 - Julius')), '01 Kelechi | 02 Julius');
is('WhatsApp bold and bullets', show(jan('*1 Jan* Kelechi\n• 2 Jan: _Julius_\n✅ 3 Jan Ada')), '01 Kelechi | 02 Julius | 03 Ada');
is('two timed leads on one line', show(jan('1 Jan 17:00-19:00 Kelechi, 19:00-23:00 Julius')), '01 17:00-19:00 Kelechi + 19:00-23:00 Julius');
is('one start time runs to the end', show(jan('2 Jan 18:00 Zainab')), '02 18:00-23:00 Zainab');
is('start times only: each ends when the next starts', show(jan('2 Jan 5pm Ada, 7pm Ben, 9pm Cy')), '02 17:00-19:00 Ada + 19:00-21:00 Ben + 21:00-23:00 Cy');
is('times after the name, with pm once', show(jan('3 Jan Kelechi (5-7pm), Julius (7-11pm)')), '03 17:00-19:00 Kelechi + 19:00-23:00 Julius');
is('5:00-7:00 in an evening session means pm', show(jan('4 Jan 5:00-7:00 Kelechi, 7:00-11:00 Julius')), '04 17:00-19:00 Kelechi + 19:00-23:00 Julius');
is('a date with the leads under it', show(jan('Friday 1 January\n5pm-7pm Kelechi\n7pm-11pm Julius\n\nSaturday 2 January\nAda')), '01 17:00-19:00 Kelechi + 19:00-23:00 Julius | 02 Ada');
is('the same date on two lines is one session', show(jan('1 Jan 17:00-19:00 Kelechi\n1 Jan 19:00-23:00 Julius')), '01 17:00-19:00 Kelechi + 19:00-23:00 Julius');
is('Day 1, Day 2', show(jan('Day 1 - Kelechi\nDay 2: Julius')), '01 Kelechi | 02 Julius');
is('Day 1 with its date', show(jan('Day 1 (Fri 1 Jan) - Kelechi')), '01 Kelechi');
is('weekday after the date', show(jan('1 Jan (Friday): Kelechi\n2nd January, Saturday - Julius')), '01 Kelechi | 02 Julius');
is('two people sharing a time', show(jan('1 Jan 5pm-7pm Kelechi & Ada')), '01 17:00-19:00 Kelechi + 17:00-19:00 Ada');
is('past midnight', show(jan('1 Jan 10pm-12am Ada, 12am-1am Ben', { start: '22:00', end: '01:00' })), '01 22:00-00:00 Ada + 00:00-01:00 Ben');
is('May is a month, Mayowa is a person', show(jan('1 Mayowa\n2 Junior\n3 Marcus')), '01 Mayowa | 02 Junior | 03 Marcus');

const heads = jan('30 DAYS OF PRAYER\nJANUARY 2027\nWeek 1\n1 Jan Kelechi\nWeek 2: 8-14 Jan\n8 Jan Julius');
is('headings are never names', show(heads) + ' / ' + heads.titles.length + ' / ' + heads.unread.length, '01 Kelechi | 08 Julius / 4 / 0');
const mix = jan('1 Jan Kelechi\nJulius\n3 Jan Ada');
is('a line with no date is reported, not spread over every day', show(mix) + ' / ' + mix.unread.map((u) => u.line).join(), '01 Kelechi | 03 Ada / Julius');
is('a time outside the session is reported', jan('1 Jan 2pm-4pm Kelechi').unread.length + '', '1');
is('a date with nobody under it is reported', jan('1 Jan\n2 Jan Ada').unread.map((u) => u.line + ' ' + u.why).join(), '1 Jan no name for this date');
is('a range of dates is reported', jan('1 Jan Ada\n2-4 Jan Ben').unread.map((u) => u.line).join(), '2-4 Jan Ben');
t('"5 pm Kelechi" is a time, not the 5th', jan('5 pm Kelechi\n7 pm Julius') === null);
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
is('two at the same time are one line', together('1 Jan 5pm-6pm Tayo and Paul, 6pm-7pm Wale and Obed'), '17:00 Tayo and Paul | 18:00 Wale and Obed');
is('four at the same time are one line', together('1 Jan 9pm-11pm Clara, Bisi, Frank and Setman'), '21:00 Clara, Bisi, Frank and Setman');
is('same start, different end stay apart', sharedTimes([{ name: 'A', start: '17:00', end: '18:00' }, { name: 'B', start: '17:00', end: '19:00' }]).length + '', '2');
is('leads with no time stay apart', sharedTimes([{ name: 'A' }, { name: 'B' }]).length + '', '2');
is('no leads', sharedTimes(undefined).length + '', '0');

/* ---- a month with different times each day ---- */
const own = (text) => parseByDate(text, '2027-01-01', '2027-01-31', OWN_TIMES);
const cut = (text) => sessionsByTime(own(text).rows).map((s) => s.date.slice(8) + ' ' + s.start + '-' + s.end + (s.title ? ' [' + s.title + ']' : '') + ' ' + s.leads.map((l) => l.name).join('+')).join(' | ');
is('a break starts a new session', cut('5 Jan 6am-8am Ada, 4pm-5pm Ben, 5pm-6pm Chidi'), '05 06:00-08:00 Ada | 05 16:00-18:00 Ben+Chidi');
is('blocks in any order', cut('5 Jan 9pm-11pm Ada, 6am-8am Ben'), '05 06:00-08:00 Ben | 05 21:00-23:00 Ada');
is('an hour that fills the break joins both sides', cut('5 Jan 5pm-6pm Ada, 7pm-8pm Ben, 6pm-7pm Chidi'), '05 17:00-20:00 Ada+Chidi+Ben');
is('past midnight stays with its evening', cut('5 Jan 10pm-12am Ada, 12am-1am Ben'), '05 22:00-01:00 Ada+Ben');
is('midnight at the start of the day is its own', cut('5 Jan 12am-1am Ben, 10pm-12am Ada'), '05 00:00-01:00 Ben | 05 22:00-00:00 Ada');
is('uneven slots', cut('26 Jan 8pm-8:40pm Ada and Ben, 8:40pm-9:40pm Chidi, 10:40pm-11pm Dayo'), '26 20:00-21:40 Ada+Ben+Chidi | 26 22:40-23:00 Dayo');
is('a named session', cut('14 Jan 6am-8am Ada, 4pm-6pm Recharge Session: Ben, Chidi and Dayo, 9pm-11pm Efe'), '14 06:00-08:00 Ada | 14 16:00-18:00 [Recharge Session] Ben+Chidi+Dayo | 14 21:00-23:00 Efe');
t('a time with no end is reported, not stretched', own('18 Jan 7am Ada, 10am Ben').unread.length === 1);
t('a name with no time is reported', own('18 Jan 7am-8am Ada\n19 Jan Ben').unread.length === 1);
t('"5-7" without am or pm is reported', own('18 Jan 5-7 Ada').unread.length === 1);
const key = (s) => [s.date, s.start, s.end, s.title || '', s.leads.map((l) => l.name + l.start + l.end)].join('|');
const month = own(readFileSync(new URL('./january-schedule.txt', import.meta.url), 'utf8'));
const wanted = JSON.parse(readFileSync(new URL('./january-schedule.json', import.meta.url), 'utf8'));
is('January 2027, all of it', sessionsByTime(month.rows).map(key).join('\n') + month.unread.length, wanted.map(key).join('\n') + '0');
process.exit(bad);
