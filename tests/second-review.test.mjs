/* Faults found in the second review before January 2027, kept fixed. Run with TZ=Africa/Lagos. */
import { isMeIn, endsWrong } from '../src/lib/util.js';
import { isMySession, people, personFor, withGmails } from '../src/lib/people.js';
import { parseByDate, parseList } from '../src/lib/schedule.js';
import { inOrder, expectedEnd, liveDate, todayItems, sortedPlan, dayLogTiming, followPlan } from '../src/lib/plan.js';
import { coverTime } from '../src/lib/sessions.js';

let failed = 0;
const t = (name, ok, got) => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(got))); if (!ok) failed++; };
const evening = { start: '17:00', end: '23:00' };
const read = (text, from = '2027-01-01', to = '2027-01-30') => parseByDate(text, from, to, evening);

/* whose session it is */
const me = [{ name: 'Pastor Ade', names: ['Pastor Ade'], email: 'ade@x' }];
t('a slot with an email belongs to that person only', !isMySession({ who: 'Sis. Joy Ade', email: 'joy@x' }, 'ade@x', ['Pastor Ade'], me) && isMySession({ who: 'Sis. Joy Ade', email: 'joy@x' }, 'joy@x', ['Joy'], []));
t('a slot with no email still goes by name', isMySession({ who: 'Pastor Ade', email: '' }, 'ade@x', ['Pastor Ade'], me));
const everyone = people({ teams: [{ id: 't', name: 'Music', people: [{ name: 'Bisi', phone: '080', email: '' }] }] }, [{ name: 'Bisi', email: 'bisi@x' }]);
t('a team contact with no email is the member of the same name', everyone.length === 1 && personFor('Bisi', '', everyone).email === 'bisi@x' && everyone[0].phone === '080', everyone);

/* pasted schedules */
const january = read('1. Ada\n28. Ben', '2026-12-28', '2027-01-30');
t('a day that comes twice in the run is asked about', january.rows.length === 1 && january.unread.length === 1, january);
t('a wrong weekday is asked about', read('Sat 1 Jan Ada').unread.length === 1 && read('Fri 1 Jan Ada').rows.length === 1);
t('"1- Ada" is read', read('1- Ada\n2- Ben').rows.length === 2 && parseList('1- Ada\n2- Ben', evening).leads.length === 2);
t('"5 - 7pm Ada" is still a time', parseList('5 - 7pm Ada\n7-9pm Ben', evening).leads[0].start === '17:00');
t('17.00-18 is a time, not a date', read('1 Jan\n17.00-18.00 Ada\n18.00-19.00 Ben').rows[0].leads.length === 2);

/* the order and the end of a day */
const item = (id, time, end = '') => ({ id, time, end, item: 'Item ' + id, who: 'Ada' });
const times = (list) => list.map((r) => r.time).join();
t('an item after a whole night stays after it', times(inOrder([item(1, '18:00', '06:00'), item(2, '06:00')])) === '18:00,06:00');
t('a misplaced item still goes first', times(inOrder([item(1, '22:00', '02:00'), item(2, '12:00')])) === '12:00,22:00');
const night = [item(1, '21:00', '22:00'), item(2, '23:30', '00:45'), item(3, '')];
t('an untimed closing item does not hide when the day ends', expectedEnd(night, {}) === 1440 + 45, expectedEnd(night, {}));
t('just after midnight the night programme is still on', liveDate({ start: '2027-01-04', end: '2027-01-04', runOrder: night }, {}, new Date(2027, 0, 5, 0, 10)) === '2027-01-04');
const sorted = sortedPlan({ runOrder: [item(1, '17:00'), item(2, '18:00'), item(3, '16:45')], specialDays: [] });
t('a plan typed out of order is put in order for the robot', times(sorted.runOrder) === '16:45,17:00,18:00' && !('specialDays' in sorted));
t('a plan already in order is not saved again', !Object.keys(sortedPlan({ runOrder: [item(1, '17:00'), item(2, '')] })).length);

/* prayer inside an adjusted day follows the rota */
const rota = [{ id: 'p1', date: '2027-01-04', start: '18:00', end: '19:00', title: 'Prayer', leads: [{ id: 'a', name: 'Tolu', start: '18:00', end: '19:00' }] }];
const live = { date: '2027-01-04', items: [item(1, '17:10'), { id: 'pr-p1-a', time: '18:00', item: 'Prayer', who: 'Ada', prayer: true }], adjusted: true };
const shown = todayItems({ runOrder: [], linkedPrayer: rota, linkedReady: true }, { live }, '2027-01-04').items;
t('the person now on the rota is shown', shown.length === 2 && shown[1].who === 'Tolu', shown);

/* the Day log */
const day = (sessions) => ({ days: [{ date: '2027-01-04', sessions }] });
t('nobody tapped End: no word on when it ended', dayLogTiming(day([{ ps: '17:00', pe: '18:00', as: '17:00', ae: '18:00' }, { ps: '18:00', pe: '19:00', as: '18:00', ae: '' }])).end === null);
const log = followPlan([], '2027-01-04', [item(1, '17:00'), item(2, '17:00'), item(3, '17:30')]);
t('two items at the same time both end at the next later one', log[0].sessions[0].pe === '17:30' && log[0].sessions[1].pe === '17:30', log);

/* covers */
t('a cover shows the time the slot has now', coverTime({ id: 'p1', start: '17:00', leads: [{ id: 'a', start: '18:30' }] }, { itemId: 'p1ia', date: '2027-01-04', time: '17:00' }) === '18:30');

/* third review */
const ada = [{ name: 'Ada Obi', names: ['Ada Obi'], email: 'ada.new@x' }];
t('a slot with a Gmail nobody has any more goes to the same full name', isMySession({ who: 'Ada Obi', email: 'ada.old@x' }, 'ada.new@x', ['Ada Obi'], ada));
t('Closing tapped a little early still ends the same night', expectedEnd([item(1, '20:00', '20:30'), item(2, '')], { started: { 2: '19:50' } }) === 1250, expectedEnd([item(1, '20:00', '20:30'), item(2, '')], { started: { 2: '19:50' } }));
t('an untimed item does not reset how late the day runs', expectedEnd([item(1, '17:00', '18:00'), item(2, ''), item(3, '19:00', '20:00')], { started: { 1: '18:00', 2: '19:00' } }) === 1260);
t('a start moved past its old end does not push the rest to tomorrow', times(inOrder([item(1, '19:00', '18:00'), item(2, '18:00'), item(3, '20:00')])) === '18:00,19:00,20:00');
const early = todayItems({ runOrder: [], linkedPrayer: rota, linkedReady: false }, { live: { ...live, items: [item(1, '17:10')] } }, '2027-01-04').items;
t('prayer saved on the phone shows before the server answers', early.length === 2, early);
const ended = (hour, min) => liveDate({ start: '2027-01-04', end: '2027-01-04', runOrder: night }, { live: { date: '2027-01-04', started: { 1: '21:00' }, ended: '00:50' } }, new Date(2027, 0, 5, hour, min));
t('a night just ended can still be reopened, for half an hour', ended(1, 5) === '2027-01-04' && ended(1, 40) === '2027-01-05');
t('a list by weekday asks for dates', parseList('Monday Ada\nTuesday Ben', evening).unread.length === 2 && parseList('Sunday Okafor\nBen', evening).leads.length === 2);

/* fourth review */
t('a longer name with another title is another person', !isMeIn('Sis. Joy Ade', 'Pastor Ade') && isMeIn('Ma Nifemi', 'Sis. Nifemi Ojo') && isMeIn('Bolatito Adebayo', 'Bolatito'));
t('a mistaken end is noticed, a late night is not', endsWrong('22:00', '21:00') && endsWrong('17:00', '17:00') && !endsWrong('23:30', '00:30') && !endsWrong('17:00', '23:00') && !endsWrong('22:00', '05:00') && !endsWrong('17:00', ''));
const morning = { start: '2027-01-04', end: '2027-01-08', runOrder: [item(1, '06:00', '08:00')] };
t('a morning that ended yesterday does not come back today', liveDate(morning, { live: { date: '2027-01-04', started: {}, ended: '08:02' } }, new Date(2027, 0, 5, 8, 10)) === '2027-01-05');
const filled = withGmails([{ id: 't', name: 'Music', people: [{ name: 'Bisi', email: '' }, { name: 'Guest', email: '' }] }], [{ name: 'Bisi', email: 'bisi@x' }]);
t('an empty Gmail in Teams is filled from People', filled[0].people[0].email === 'bisi@x' && filled[0].people[1].email === '' && withGmails(filled, [{ name: 'Bisi', email: 'bisi@x' }]) === null);

const crossover = { start: '2026-12-31', end: '2027-01-01', runOrder: [item(1, '22:00', '23:30'), item(2, '23:30', '02:00')] };
const nextDay = { live: { date: '2027-01-01', started: {}, counts: [{ n: 80 }] } };
t('a crossover night that ended does not go live again', liveDate({ ...crossover, board: { date: '2027-01-01', started: {} } }, nextDay, new Date(2027, 0, 1, 1, 0)) === '2027-01-01' && liveDate(crossover, null, new Date(2027, 0, 1, 1, 0)) === '2026-12-31');
t('"Fri 8 - 17:00-19:00 Ada" is asked about', (parseByDate('Fri 8 - 17:00-19:00 Ada', '2027-01-01', '2027-01-30', evening) || parseList('Fri 8 - 17:00-19:00 Ada', evening)).unread.length === 1);

process.exit(failed ? 1 : 0);
