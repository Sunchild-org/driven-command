// The lighter robot: it touches the calendar only when something differs, recovers by itself, and slows down without going blind.
import { makeRobot, doc } from './robot-harness.mjs';

let bad = 0;
const t = (name, ok, extra = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra))); };
const at = (d, h, m = 0) => new Date(2027, 0, d, h, m).getTime();
const made = at(1, 12);
const people = ['ada', 'ben', 'chidi'];
const session = (x = {}) => ({ date: '2027-01-05', start: '17:00', end: '19:00', title: 'Prayer', host: '', moderator: '', programmeId: '', covers: {}, note: '', createdAt: made, updatedAt: made,
  leads: [{ id: 'a', name: 'Ada Obi', email: 'ada@x.com', start: '17:00', end: '18:00' }, { id: 'b', name: 'Ben Eze', email: 'ben@x.com', start: '18:00', end: '19:00' }], ...x });
const world = () => ({
  settings: { teams: [] }, tasks: [], confirmations: [], unavailable: [], programmes: [],
  members: [['Ada Obi', 'ada'], ['Ben Eze', 'ben'], ['Chidi Ade', 'chidi']].map(([name, e]) => doc('members', e + '@x.com', { name, email: e + '@x.com', role: 'director', active: true, teamIds: [] })),
  pushTokens: people.map((e) => doc('pushTokens', 'd-' + e, { email: e + '@x.com', name: e, token: e, at: made, seen: made, testAt: 0 })),
  prayers: [doc('prayers', 'p1', session())]
});
const invites = (r) => r.calendar.map((e) => e.getTag('dckey').split('|').pop() + ' ' + e.getTitle() + ' ' + new Date(+e.getStartTime()).getHours()).sort().join(', ');

{
  const db = world();
  const r = makeRobot(db, at(5, 3));
  r.runTo(at(5, 7));
  t('both invites are made once, 12 hours before', invites(r) === 'ada@x.com Prayer 17, ben@x.com Prayer 18' && r.count.events === 2, invites(r));
  t('the real calendar was read once', r.count.calendarReads === 1, r.count.calendarReads);

  db.prayers[0] = doc('prayers', 'p1', session({ title: 'Night prayer', updatedAt: r.clock.now }));
  r.runTo(r.clock.now + 3 * 60e3);
  t('a change reaches the calendar within 3 minutes', invites(r) === 'ada@x.com Night prayer 17, ben@x.com Night prayer 18' && r.count.events === 2, invites(r));

  const gone = session({ title: 'Night prayer', updatedAt: r.clock.now });
  gone.leads = [gone.leads[0], { ...gone.leads[1], name: 'Chidi Ade', email: 'chidi@x.com' }];
  db.prayers[0] = doc('prayers', 'p1', gone);
  r.runTo(r.clock.now + 3 * 60e3);
  t('a new lead gets an invite and the old one is cancelled', invites(r) === 'ada@x.com Night prayer 17, chidi@x.com Night prayer 18', invites(r));
  t('still without reading the whole calendar again', r.count.calendarReads === 1, r.count.calendarReads);

  r.calendar.splice(0, 1); // someone deletes an invite by hand, then the session changes
  db.prayers[0] = doc('prayers', 'p1', { ...gone, title: 'Vigil', updatedAt: r.clock.now });
  r.runTo(r.clock.now + 15 * 60e3);
  t('an invite deleted by hand comes back when its session changes', invites(r) === 'ada@x.com Vigil 17, chidi@x.com Vigil 18', invites(r));
  db.prayers = [];
  r.runTo(r.clock.now + 12 * 60e3);
  t('a deleted session leaves the calendar', r.calendar.length === 0, invites(r));
}
{
  /* Google stops the run after the first invite */
  const r = makeRobot(world(), at(5, 4, 50));
  let made1 = 0;
  r.fault.beforeInvite = () => { if (++made1 === 2) throw new Error('stopped'); };
  r.runTo(at(5, 7));
  r.fault.beforeInvite = null;
  r.runTo(at(5, 7, 30));
  t('cut off halfway: everyone has one invite, nobody two', invites(r) === 'ada@x.com Prayer 17, ben@x.com Prayer 18', invites(r));
}
{
  /* a day that has used a lot of time */
  const db = world();
  const r = makeRobot(db, at(5, 9));
  r.runTo(at(5, 9, 5));
  const use = (minutes) => { const k = JSON.parse(r.props.tick); k.ms = minutes * 60e3; r.props.tick = JSON.stringify(k); };
  use(62);
  const looks = r.count.looks;
  r.runTo(at(5, 9, 35));
  t('after 60 minutes: it looks every 3 minutes, not every minute', r.count.looks - looks >= 8 && r.count.looks - looks <= 11, r.count.looks - looks);
  db.confirmations.push(doc('confirmations', 'c1', { email: 'ada@x.com', name: 'Ada Obi', progId: 'x', date: '2027-01-05', itemId: 'p1ia', item: 'Prayer', status: 'ready', at: r.clock.now }));
  const full = r.count.fullRuns;
  r.runTo(r.clock.now + 4 * 60e3);
  t('and still sees a change within 3 minutes', r.count.fullRuns > full, r.count.fullRuns - full);
  use(80);
  r.runTo(r.clock.now + 2 * 60e3);
  t('after 75 minutes: it wakes every 5 minutes', r.wakeEvery.join() === '5', r.wakeEvery);
  r.runTo(at(6, 0, 3));
  t('after midnight: every minute again, counting from zero', r.wakeEvery.join() === '5,1' && JSON.parse(r.props.tick).ms < 60e3, [r.wakeEvery, r.props.tick]);
}
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
