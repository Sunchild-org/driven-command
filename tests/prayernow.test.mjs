import { prayerNow, slotState } from '../src/lib/prayernow.js';

let bad = 0;
const is = (name, got, want) => {
  const ok = got === want;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ': ' + got + ' instead of ' + want));
  bad += !ok;
};
const at = (day, time) => new Date('2027-01-' + day + 'T' + time + ':00');
const lead = (name, start, end) => ({ name, start, end });
const say = (session, now) => {
  const on = prayerNow(session, now);
  return on ? on.leads.map((l) => l.name).join('+') + ' until ' + on.until + ', next ' + (on.next ? on.next.leads.map((l) => l.name).join('+') : 'none') : 'off';
};

const evening = { date: '2027-01-01', start: '17:00', end: '23:00', leads: [
  lead('Ada', '17:00', '18:00'), lead('Ben', '17:00', '18:00'), lead('Chidi', '18:00', '19:00'), lead('Dayo', '22:00', '23:00')
] };
is('before it starts', say(evening, at('01', '16:59')), 'off');
is('the first minute', say(evening, at('01', '17:00')), 'Ada+Ben until 18:00, next Chidi');
is('the last minute of an hour', say(evening, at('01', '17:59')), 'Ada+Ben until 18:00, next Chidi');
is('the hour changes', say(evening, at('01', '18:00')), 'Chidi until 19:00, next Dayo');
is('an hour nobody leads', say(evening, at('01', '20:00')), ' until , next Dayo');
is('the last lead', say(evening, at('01', '22:30')), 'Dayo until 23:00, next none');
is('the minute it ends', say(evening, at('01', '23:00')), 'off');
is('the same time on another day', say(evening, at('02', '17:30')), 'off');

const night = { date: '2027-01-01', start: '22:00', end: '01:00', leads: [lead('Ada', '22:00', '00:00'), lead('Ben', '00:00', '01:00')] };
is('before midnight', say(night, at('01', '23:59')), 'Ada until 00:00, next Ben');
is('after midnight', say(night, at('02', '00:30')), 'Ben until 01:00, next none');
is('over after midnight', say(night, at('02', '01:00')), 'off');
is('early on its own date', say(night, at('01', '00:30')), 'off');

is('leads with no times', say({ date: '2027-01-01', start: '17:00', end: '19:00', leads: [lead('Ada'), lead('Ben')] }, at('01', '18:00')), 'Ada+Ben until 19:00, next none');
is('no leads at all', say({ date: '2027-01-01', start: '17:00', end: '19:00' }, at('01', '18:00')), ' until , next none');
is('a broken record', say({ date: '2027-01-01' }, at('01', '18:00')), 'off');
is('overlapping leads', say({ date: '2027-01-01', start: '17:00', end: '19:00', leads: [lead('Ada', '17:00', '19:00'), lead('Ben', '17:30', '18:00')] }, at('01', '17:45')), 'Ada+Ben until 18:00, next none');

const states = (now) => ['17:00 18:00', '18:00 19:00', '22:00 23:00'].map((s) => slotState(evening, { start: s.slice(0, 5), end: s.slice(6) }, now) || '-').join(' ');
is('marks on the day', states(at('01', '18:30')), 'past now -');
is('marks the day before', states(at('01', '09:00')), '- - -');
process.exit(bad);
