// What the robot does when things go wrong or change at the last minute. Run with TZ=Africa/Lagos, after `node robot/build.mjs`.
import { makeRobot, doc } from './robot-harness.mjs';

let bad = 0;
const t = (name, ok, extra = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra))); };

const date = '2026-12-14';
const at = (h, m, d = 14) => new Date(2026, 11, d, h, m).getTime();
const near = (ms, h, m, slack = 60e3) => ms >= at(h, m) && ms <= at(h, m) + slack;

const lead = (id, name, start) => ({ id, name, email: '', start, end: '' });
const session = (over = {}) => doc('prayers', over.id || 'p1', {
  date, start: '20:00', end: '21:00', title: 'Daily prayer', host: 'Tolu Tech',
  leads: [lead('a', 'Ada Obi', '20:00'), lead('b', 'Julius Eze', '20:30')], updatedAt: at(9, 0), ...over
});
const member = (email, name, role, more) => doc('members', email, { email, name, role, ...more });
const phone = (id, email) => doc('pushTokens', id, { email, name: email, token: 'tok-' + id, at: at(9, 0), testAt: 0 });
const world = (over = {}) => ({
  members: [
    member('own@x', 'Chidera Owner', 'owner'), member('ada@x', 'Ada Obi', 'director'),
    member('jul@x', 'Julius Eze', 'director'), member('tolu@x', 'Tolu Tech', 'director', { techLead: true })
  ],
  prayers: [session()], confirmations: [], tasks: [], programmes: [],
  pushTokens: [phone('own', 'own@x'), phone('ada', 'ada@x'), phone('jul', 'jul@x'), phone('tolu', 'tolu@x')],
  ...over
});
const ready = (email, itemId, when) => doc('confirmations', email, { email, name: email === 'ada@x' ? 'Ada Obi' : 'Julius Eze', progId: 'x', date, itemId, status: 'ready', at: when });

/* ---------- Firebase cannot be read ---------- */
{
  const r = makeRobot(world(), at(18, 30));
  r.runTo(at(20, 5), (now) => { r.fault.down = now >= at(19, 20) && now <= at(19, 55); });
  const on = r.sent.filter((s) => s.token === 'tok-ada' && /You are on at/.test(s.title));
  t('Firebase down for 35 minutes: "You are on" still arrives on time', on.length === 1 && near(on[0].at, 19, 50), on);
  t('and the failed runs show as Failed', /503/.test(r.failed || ''), r.failed);
}

/* ---------- one of two phones cannot be reached ---------- */
{
  const db = world();
  db.pushTokens.push(phone('ada2', 'ada@x'));
  const r = makeRobot(db, at(19, 30));
  r.fault.push = (token) => (token === 'tok-ada2' && r.clock.now < at(19, 53) ? [503, 'busy'] : null);
  r.runTo(at(20, 4));
  const on = r.sent.filter((s) => /You are on at 8:00/.test(s.title));
  t('the phone that got it does not get it again', on.filter((s) => s.token === 'tok-ada').length === 1, on);
  t('the other phone gets it as soon as it can be reached', on.filter((s) => s.token === 'tok-ada2' && near(s.at, 19, 53)).length === 1, on);
}

/* ---------- the connection to the push service drops altogether, right after a new assignment ---------- */
{
  const r = makeRobot(world({ prayers: [] }), at(12, 0));
  r.runTo(at(12, 6));
  r.db.prayers.push(session({ updatedAt: at(12, 6) + 30e3 }));
  r.fault.push = () => (r.clock.now < at(12, 20) ? [503, 'busy'] : null);
  r.runTo(at(12, 30));
  t('a "New assignment" that could not be sent is not lost', r.titles('tok-ada').filter((x) => /New assignment/.test(x)).length === 1, r.titles('tok-ada'));
}

/* ---------- a refused message does not silence the phone ---------- */
{
  const r = makeRobot(world(), at(18, 50));
  r.fault.push = () => (r.clock.now < at(19, 5) ? [400, '{"error":{"status":"INVALID_ARGUMENT","message":"bad field"}}'] : null);
  r.runTo(at(19, 55));
  t('one refused message, and the next alert still arrives', r.titles('tok-ada').some((x) => /You are on at/.test(x)), r.titles('tok-ada'));
  const gone = makeRobot(world(), at(18, 50));
  gone.fault.push = (token) => (token === 'tok-ada' ? [404, 'UNREGISTERED'] : null);
  gone.runTo(at(19, 10));
  t('a phone whose address is gone is skipped, and named in the log', gone.props['x:ada'] === 'tok-ada' && gone.logs.some((l) => /off and on again on the phone of: ada@x/.test(l)));
}
{
  const r = makeRobot(world(), at(19, 0));
  r.props['x:ada'] = 'tok-ada'; // the old version gave up on this phone
  r.runTo(at(19, 55));
  t('after the update, phones the old version gave up on work again', r.titles('tok-ada').length > 0, r.titles('tok-ada'));
}

/* ---------- phones that stop receiving ---------- */
{
  const r = makeRobot(world({ prayers: [] }), at(5, 50));
  r.fault.push = (token) => (token === 'tok-ada' ? [404, 'UNREGISTERED'] : null);
  r.runTo(at(6, 30));
  t('6am: every phone is checked without anyone\'s phone ringing', r.checks === 3 && r.sent.every((s) => !/check/.test(s.title)), [r.checks, r.sent.map((s) => s.title)]);
  t('the person with the dead phone gets one email with the link', r.mail.length === 1 && r.mail[0].to === 'ada@x' && /alerts\?fix=1/.test(r.mail[0].body), r.mail);
  t('the owner gets one alert naming them', r.titles('tok-own').filter((x) => x === 'Ada Obi is not receiving alerts').length === 1, r.titles('tok-own'));
  r.runTo(at(18, 30));
  t('and nobody is told twice', r.mail.length === 1 && r.titles('tok-own').filter((x) => /not receiving/.test(x)).length === 1);
  r.fault.push = null;
  r.db.pushTokens[1] = doc('pushTokens', 'ada', { email: 'ada@x', name: 'Ada', token: 'tok-new', at: r.clock.now, testAt: 0 });
  r.db.prayers.push(session({ updatedAt: r.clock.now }));
  r.runTo(at(19, 55));
  t('once the phone has a new address, alerts arrive again', r.titles('tok-new').some((x) => /You are on/.test(x)), r.titles('tok-new'));
}
{
  const r = makeRobot(world({ prayers: [] }), at(5, 50));
  r.fault.push = (token) => (token === 'tok-own' ? [404, 'UNREGISTERED'] : null);
  r.runTo(at(6, 30));
  t('the owner\'s own dead phone: the owner gets the email', r.mail.length === 1 && r.mail[0].to === 'own@x', r.mail);
  const quiet = makeRobot(world({ prayers: [] }), at(5, 50));
  quiet.fault.noMail = true;
  quiet.fault.push = (token) => (token === 'tok-ada' ? [404, 'UNREGISTERED'] : null);
  quiet.runTo(at(6, 30));
  t('emails not allowed: the robot carries on and the owner is asked to follow up', !quiet.failed && quiet.sent.some((s) => /ask them to open/.test(s.body)), quiet.sent);
}
{
  const db = world();
  const r = makeRobot(db, at(19, 45));
  r.fault.push = (token) => (token === 'tok-ada' ? [404, 'UNREGISTERED'] : null);
  r.runTo(at(19, 50), (now) => { if (now === at(19, 50)) db.pushTokens[1] = doc('pushTokens', 'ada', { email: 'ada@x', name: 'Ada', token: 'tok-new', at: now - 1000, testAt: 0 }); });
  r.runTo(at(19, 53));
  t('an address renewed at the last minute does not cost the alert', r.titles('tok-new').some((x) => /You are on/.test(x)), r.sent.map((s) => s.token + s.title));
}
{
  const db = world();
  db.members[1] = member('ada@x', 'Ada Obi', 'director', { active: false });
  db.settings = { teams: [{ id: 't', name: 'Music', people: [{ id: '1', name: 'Ada Obi', email: 'ada@x' }] }] };
  const r = makeRobot(db, at(18, 50));
  r.runTo(at(19, 55));
  t('someone paused gets nothing', !r.titles('tok-ada').length, r.titles('tok-ada'));
}

/* ---------- a slow calendar ---------- */
{
  const r = makeRobot(world(), at(18, 59));
  r.fault.slowCalendar = 45e3;
  r.runTo(at(19, 1));
  t('alerts go out before the calendar', r.order[0] === 'push' && r.order.includes('calendar'), r.order);
  const h1 = r.sent.find((s) => s.token === 'tok-ada' && /begins at/.test(s.title));
  t('so a slow calendar does not delay them', h1 && near(h1.at, 19, 0), h1);
}

/* ---------- anything new is noticed within a minute or two ---------- */
{
  const r = makeRobot(world({ prayers: [] }), at(12, 0));
  r.runTo(at(12, 1));
  const added = at(12, 2) + 20e3;
  r.runTo(at(12, 2));
  r.db.prayers.push(session({ start: '14:00', host: '', updatedAt: added, leads: [lead('a', 'Ada Obi', '14:00')] }));
  r.runTo(at(12, 6));
  const ada = r.sent.find((s) => /New assignment/.test(s.title));
  const host = r.sent.filter((s) => /Host needed/.test(s.title));
  t('"New assignment" arrives within a minute', ada && ada.at - added <= 60e3, ada);
  t('"Host needed" reaches the owner and the Technical lead', host.map((s) => s.token).sort().join() === 'tok-own,tok-tolu', host);
  t('the log names the alert and who got it', r.logs.some((l) => /Host needed: Daily prayer → own@x: 1 of 1 phone/.test(l)), r.logs.slice(-2));

  /* the time moves to 16:00: the host is needed again, for the new time */
  r.runTo(at(12, 10));
  r.db.prayers = [session({ start: '16:00', host: '', updatedAt: at(12, 10) + 20e3, leads: [lead('a', 'Ada Obi', '16:00')] })];
  r.runTo(at(13, 5));
  t('a new time sends "Host needed" again', r.titles('tok-own').filter((x) => /Host needed/.test(x)).length === 2, r.titles('tok-own'));
  t('and the lead hears the time changed', r.titles('tok-ada').some((x) => /Time changed/.test(x)));
}
{
  const r = makeRobot(world(), at(19, 45));
  r.runTo(at(19, 52));
  r.db.prayers = [session({ start: '22:00', updatedAt: at(19, 52) + 10e3, leads: [lead('a', 'Ada Obi', '22:00'), lead('b', 'Julius Eze', '22:30')] })];
  r.runTo(at(22, 1));
  t('a session moved after "You are on" alerts again at the new time', r.titles('tok-ada').includes('You are on at 10:00 pm'), r.titles('tok-ada'));
}

/* ---------- the order of the leads ---------- */
{
  const r = makeRobot(world({ confirmations: [ready('ada@x', 'p1ia', at(10, 0)), ready('jul@x', 'p1l1', at(10, 0))] }), at(12, 0));
  r.runTo(at(12, 6));
  const before = r.sent.length;
  r.db.prayers = [session({ updatedAt: at(12, 6) + 10e3, leads: [lead('c', 'Tolu Tech', '20:00'), lead('b', 'Julius Eze', '20:30'), lead('a', 'Ada Obi', '20:00')] })];
  r.runTo(at(12, 30));
  const others = r.sent.slice(before).filter((s) => s.token === 'tok-ada' || s.token === 'tok-jul');
  t('another order of leads tells nobody anything', others.length === 0, others.map((s) => s.title));
  r.runTo(at(19, 30));
  t('and a confirmed lead stays confirmed', !r.titles('tok-own').some((x) => /Awaiting confirmation: Ada/.test(x)), r.titles('tok-own'));
}
{
  const r = makeRobot(world(), at(12, 0));
  r.runTo(at(12, 6));
  r.db.prayers = [session({ updatedAt: at(12, 6) + 10e3, leads: [lead('b', 'Julius Eze', '20:30')] })];
  r.runTo(at(12, 12));
  r.db.prayers = [session({ updatedAt: at(12, 12) + 10e3 })];
  r.runTo(at(12, 18));
  const seen = r.titles('tok-ada');
  t('removed, then added back: told both times', seen.some((x) => /Schedule update/.test(x)) && seen.some((x) => /New assignment/.test(x)), seen);
}

/* ---------- a change made late at night ---------- */
{
  const r = makeRobot(world({ prayers: [] }), at(23, 10, 13));
  r.runTo(at(23, 30, 13));
  r.db.prayers = [session({ updatedAt: at(23, 30, 13) + 10e3 })];
  r.runTo(at(5, 58));
  t('a late-night assignment does not wake anyone', !r.titles('tok-ada').length, r.titles('tok-ada'));
  r.runTo(at(6, 6));
  const told = r.sent.find((s) => s.token === 'tok-ada' && /New assignment/.test(s.title));
  t('but is told at 6am, in that day\'s words', told && /8:00 pm tonight/.test(told.body), told || r.titles('tok-ada'));
}

/* ---------- invites already sent by the old version ---------- */
{
  const r = makeRobot(world(), at(12, 0));
  r.runTo(at(12, 1));
  t('one calendar invite per person', r.calendar.length === 3, r.calendar.length);
  const old = r.calendar.find((e) => /\|ia\|/.test(e.getTag('dckey')));
  old.setTag('dckey', old.getTag('dckey').replace('|ia|', '|l0|'));
  r.runTo(at(12, 12));
  t('an invite from the old version is kept, not sent again', r.calendar.length === 3 && r.calendar.includes(old));
}

/* ---------- a whole day with 24 directors ---------- */
{
  const people = Array.from({ length: 24 }, (_, i) => 'd' + i);
  const day = (n) => '2026-12-' + String(14 + n).padStart(2, '0');
  const db = {
    members: [member('own@x', 'Chidera Owner', 'owner'), ...people.map((p, i) => member(p + '@x', 'Name' + String.fromCharCode(97 + i) + 'x Fam' + String.fromCharCode(97 + i) + 'y', 'director'))],
    pushTokens: [phone('own', 'own@x'), ...people.map((p) => phone(p, p + '@x'))],
    prayers: Array.from({ length: 17 }, (_, n) => session({ id: 's' + n, date: day(n), start: '22:00', leads: [lead('a' + n, 'Name' + String.fromCharCode(97 + n) + 'x', '22:00')] })),
    tasks: Array.from({ length: 50 }, (_, i) => doc('tasks', 't' + i, { title: 'Task ' + i, status: 'todo', assigneeEmail: 'd' + (i % 24) + '@x', deadline: day(i % 9), createdAt: at(9, 0, 10), updatedAt: at(9, 0, 10), seenAt: at(9, 5, 10) })),
    programmes: Array.from({ length: 10 }, (_, i) => doc('programmes', 'e' + i, { name: 'Event ' + i, start: day(i), end: day(i), published: true, status: 'approved', updatedAt: at(9, 0, 10) })),
    confirmations: Array.from({ length: 10 }, (_, i) => doc('confirmations', 'c' + i, { email: 'd' + i + '@x', name: 'x', date: day(i % 3), itemId: 'x', status: 'ready', at: at(9, 0, 13) }))
  };
  const r = makeRobot(db, at(0, 0));
  let edits = 0;
  r.runTo(at(23, 59), (now) => { // 40 separate edits through the day
    if (new Date(now).getHours() >= 8 && new Date(now).getMinutes() % 24 === 0 && edits < 40) { edits++; db.tasks[edits] = doc('tasks', 't' + edits, { title: 'Task', status: 'doing', updatedAt: now - 20e3, createdAt: 1, seenAt: 2 }); }
  });
  const { reads, fetches, fullRuns } = r.count;
  const minutes = (1440 * 0.8 + fullRuns * 5 + 19 * 60 * 0.6) / 60;
  console.log(`     a full day: ${reads} Firebase reads, ${fetches} web requests, ${fullRuns} full runs, about ${Math.round(minutes)} minutes of running time`);
  t('a day with 24 directors stays under half of the free reads', reads < 25000, reads);
  t('and well under the 20,000 web requests', fetches < 14000, fetches);
}

/* ---------- the worst case for reads: six sessions a day ---------- */
{
  const day = (n) => new Date(2026, 11, 14 + n);
  const isoOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const db = world();
  db.prayers = Array.from({ length: 30 * 6 }, (_, i) => session({ id: 'x' + i, date: isoOf(day(Math.floor(i / 6))), start: 17 + (i % 6) + ':00', end: 18 + (i % 6) + ':00', leads: [lead('l' + i, i % 2 ? 'Ada Obi' : 'Julius Eze', 17 + (i % 6) + ':00')] }));
  const r = makeRobot(db, at(0, 0));
  r.runTo(at(23, 59));
  console.log('     six sessions a day: ' + r.count.reads + ' Firebase reads; the owner got ' + r.titles('tok-own').length + ' alerts, Ada ' + r.titles('tok-ada').length);
  t('six sessions a day stays under half of the free reads', r.count.reads < 25000, r.count.reads);
}

console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
