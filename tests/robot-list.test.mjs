// The January robot list: covers, lead needed, new people, answers, wording, events.
import { makeRobot, doc } from './robot-harness.mjs';
import { planAlerts as plan, when, atWhen } from '../robot/alerts.js';

let bad = 0;
const t = (name, ok, extra = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(extra))); };
const at = (d, h, m = 0) => new Date(2027, 0, d, h, m).getTime();
const made = at(3, 12);
const MIN = 60e3;
/** planAlerts on a chosen day: the shared code asks the clock what day it is. */
const planAlerts = (data, now) => {
  const Real = globalThis.Date;
  globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
  try { return plan(data, now); } finally { globalThis.Date = Real; }
};
const people = [['Owner One', 'owner', 'owner'], ['Ada Obi', 'ada', 'director'], ['Ben Eze', 'ben', 'director'], ['Chidi Ade', 'chidi', 'director'], ['Set Man', 'set', 'leadership']];
const lead = (id, who, start, end) => { const p = people.find((x) => x[1] === who); return { id, name: p[0], email: who + '@x.com', start, end }; };
const prayer = (x = {}) => ({ date: '2027-01-05', start: '17:00', end: '19:00', title: 'Prayer', host: 'Ben Eze', moderator: '', programmeId: '', covers: {}, note: '', createdAt: made, updatedAt: made,
  leads: [lead('a', 'ada', '17:00', '18:00'), lead('b', 'ben', '18:00', '19:00')], ...x });
const world = (p = prayer()) => ({
  settings: { teams: [] }, tasks: [], confirmations: [], unavailable: [], programmes: [],
  members: people.map(([name, e, role]) => doc('members', e + '@x.com', { name, email: e + '@x.com', role, active: true, teamIds: [] })),
  pushTokens: people.map(([name, e]) => doc('pushTokens', 'd-' + e, { email: e + '@x.com', name, token: e, at: made, seen: made, testAt: 0 })),
  prayers: [doc('prayers', 'p1', p)]
});
const answer = (db, who, itemId, status, time, date = '2027-01-05') => {
  const id = 'x_' + date + '_' + itemId + '_' + who;
  db.confirmations = db.confirmations.filter((c) => !c.name.endsWith('/' + id)).concat(doc('confirmations', id, { email: who + '@x.com', name: people.find((p) => p[1] === who)[0], progId: 'x', date, itemId, item: 'Prayer', status, at: time }));
};
const cover = (from, who, time, x = {}) => ({ from: people.find((p) => p[1] === from)[0], fromEmail: from + '@x.com', name: people.find((p) => p[1] === who)[0], email: who + '@x.com', at: time, item: 'Prayer', date: '2027-01-05', itemId: 'p1ia', time: '17:00', event: 'Prayer', ref: 'prayers/p1', ...x });
const got = (r, who, re) => r.sent.filter((s) => s.token === who && re.test(s.title + ' ' + s.body));

{
  const db = world();
  const r = makeRobot(db, at(5, 7, 50));
  r.runTo(at(5, 9));
  answer(db, 'ada', 'p1ia', 'cant', r.clock.now);
  r.runTo(at(5, 9, 3));
  t("can't make it: the owner hears within 3 minutes", got(r, 'owner', /Cover needed/).length === 1);
  answer(db, 'ada', 'p1ia', 'ready', r.clock.now); r.runTo(at(5, 9, 10));
  answer(db, 'ada', 'p1ia', 'cant', r.clock.now); r.runTo(at(5, 9, 14));
  t("saying it a second time: the owner hears again", got(r, 'owner', /Cover needed/).length === 2, r.titles('owner'));

  r.runTo(at(5, 16, 3));
  t('1 hour before: a director is asked to take it', got(r, 'chidi', /Cover needed/).length === 1, r.titles('chidi'));
  t('Setman is not asked', got(r, 'set', /cover/i).length === 0, r.titles('set'));

  /* Chidi takes it, cannot make it either, and Ben takes it from him */
  let covers = { '2027-01-05_p1ia_adaobi': cover('ada', 'chidi', r.clock.now) };
  db.prayers[0] = doc('prayers', 'p1', prayer({ covers })); answer(db, 'chidi', 'p1ia', 'ready', r.clock.now);
  r.runTo(at(5, 16, 7));
  t('the first cover is announced', got(r, 'owner', /Cover confirmed.*Chidi/).length === 1, r.titles('owner'));
  answer(db, 'chidi', 'p1ia', 'cant', r.clock.now); r.runTo(at(5, 16, 12));
  t('the person covering cannot make it: the owner hears', got(r, 'owner', /Chidi Ade is unable/).length === 1, r.titles('owner'));
  covers = { ...covers, '2027-01-05_p1ia_chidiade': cover('chidi', 'ben', r.clock.now) };
  db.prayers[0] = doc('prayers', 'p1', prayer({ covers })); answer(db, 'ben', 'p1ia', 'ready', r.clock.now);
  r.runTo(at(5, 17, 1));
  t('the second cover gets "You are on"', got(r, 'ben', /You are on at 5:00 pm/).length === 1, r.titles('ben'));
  t('the other two do not', !got(r, 'ada', /You are on/).length && !got(r, 'chidi', /You are on/).length);
  t('nobody hears "Still no cover"', !r.sent.some((s) => /Still no cover/.test(s.title)), r.titles('owner'));
}
{
  /* taken one minute before "Still no cover", and only the session says so (the answer did not arrive) */
  const db = world();
  answer(db, 'ada', 'p1ia', 'cant', at(5, 12));
  const r = makeRobot(db, at(5, 15));
  r.runTo(at(5, 16, 29));
  db.prayers[0] = doc('prayers', 'p1', prayer({ covers: { '2027-01-05_p1ia_adaobi': cover('ada', 'chidi', r.clock.now) } }));
  r.runTo(at(5, 16, 50));
  t('taken a minute before: no "Still no cover"', !got(r, 'owner', /Still no cover/).length, r.titles('owner'));
}
{
  const db = world();
  answer(db, 'ada', 'p1ia', 'cant', at(5, 12));
  const r = makeRobot(db, at(5, 15));
  r.runTo(at(5, 16, 40));
  t('nobody took it: "Still no cover" comes', got(r, 'owner', /Still no cover/).length === 1, r.titles('owner'));
}
{
  const db = world(prayer({ host: '' }));
  const r = makeRobot(db, at(5, 15));
  r.runTo(at(5, 15, 55));
  db.prayers = [];
  r.runTo(at(5, 17, 5));
  t('a session deleted 5 minutes before its alert: no "begins at"', !got(r, 'ada', /begins at|You are on/).length, r.titles('ada'));
}
{
  /* taking a session over is a yes, even if the earlier no is still saved */
  const covers = { a: undefined, '2027-01-05_p1ia_adaobi': cover('ada', 'chidi', at(5, 13)), '2027-01-05_p1ia_chidiade': cover('chidi', 'ada', at(5, 14)) };
  delete covers.a;
  const result = planAlerts({ settings: { teams: [] }, members: people.map(([name, e, role]) => ({ name, email: e + '@x.com', role })), progs: [], tasks: [],
    prayers: [{ id: 'p1', ...prayer({ covers }) }], confirmations: [{ id: 'c', email: 'ada@x.com', name: 'Ada Obi', date: '2027-01-05', itemId: 'p1ia', status: 'cant', at: at(5, 12) }] }, at(5, 15));
  t('took it back: counted as ready, no "Cover needed"', !result.alerts.some((a) => /^cant|^nocover/.test(a.id)) && result.alerts.some((a) => a.id.startsWith('m10|') && a.to[0] === 'ada@x.com'));
}
{
  const db = world(prayer({ host: '', leads: [lead('a', 'ada', '17:00', '18:00')] }));
  const r = makeRobot(db, at(4, 15));
  r.runTo(at(4, 18, 3));
  t('an hour nobody leads: the owner hears at 6pm the day before', got(r, 'owner', /Lead needed.*The part at 6:00 pm tomorrow has nobody leading/).length === 1, r.titles('owner'));
  db.prayers.push(doc('prayers', 'p2', prayer({ date: '2027-01-05', start: '20:00', end: '21:00', title: 'Vigil', host: '', leads: [], updatedAt: r.clock.now })));
  r.runTo(at(4, 18, 30));
  t('a session with no leads at all too', got(r, 'owner', /Vigil.*8:00 pm tomorrow has nobody/).length === 1, r.sent.filter((s) => s.token === 'owner').map((s) => s.body));
  r.runTo(at(5, 16));
  t('once each', got(r, 'owner', /Lead needed|Nobody is leading/).length === 2, r.titles('owner'));
}
{
  /* Dayo is added, turns alerts on and is put on the rota two minutes later */
  const db = world(prayer({ host: '' }));
  const r = makeRobot(db, at(5, 15));
  r.runTo(at(5, 15, 32));
  db.members.push(doc('members', 'dayo@x.com', { name: 'Dayo Bello', email: 'dayo@x.com', role: 'director', active: true, teamIds: [] }));
  db.pushTokens.push(doc('pushTokens', 'd-dayo', { email: 'dayo@x.com', name: 'Dayo', token: 'dayo', at: r.clock.now, seen: r.clock.now, testAt: r.clock.now }));
  r.runTo(r.clock.now + 3 * MIN);
  t('someone just added gets their test alert within 3 minutes', got(r, 'dayo', /Alerts are on/).length === 1, r.titles('dayo'));
}
{
  /* a cover on an event running now, which does not change the event's own time of change */
  const db = world();
  db.prayers = [];
  const event = (x = {}) => ({ name: 'Headstart', start: '2027-01-05', end: '2027-01-05', status: 'approved', published: true, format: 'Hybrid', callTime: '', venueName: 'Hall', updatedAt: made, runOrder: [{ id: 'i1', time: '10:00', end: '11:00', item: 'Word', who: 'Ada Obi' }], ...x });
  db.programmes = [doc('programmes', 'e1', event())];
  const r = makeRobot(db, at(5, 8));
  r.runTo(at(5, 9, 40));
  db.programmes[0] = doc('programmes', 'e1', event({ covers: { '2027-01-05_i1_adaobi': cover('ada', 'ben', r.clock.now, { itemId: 'i1', time: '10:00', ref: 'programmes/e1' }) } }));
  r.runTo(at(5, 10, 1));
  t('a cover on an event 20 minutes before reaches the right person', got(r, 'ben', /You are on at 10:00 am/).length === 1 && !got(r, 'ada', /You are on/).length, [r.titles('ben'), r.titles('ada')]);
}
{
  /* a phone writes its change while a run is reading: its time is a little before the run's */
  const db = world(prayer({ host: '' }));
  const r = makeRobot(db, at(5, 9));
  r.runTo(at(5, 9, 11));
  db.prayers[0] = doc('prayers', 'p1', prayer({ host: '', leads: [lead('a', 'chidi', '17:00', '18:00'), lead('b', 'ben', '18:00', '19:00')], updatedAt: r.clock.now - 20e3 }));
  r.runTo(r.clock.now + 2 * MIN);
  t('a change from just before the last run is not missed', got(r, 'chidi', /New assignment/).length === 1, r.titles('chidi'));
}
{
  /* moved a week ahead after the ask went out */
  const db = world(prayer({ host: '', leads: [lead('a', 'ada', '17:00', '19:00')] }));
  const r = makeRobot(db, at(5, 7));
  r.runTo(at(5, 9));
  db.prayers[0] = doc('prayers', 'p1', prayer({ date: '2027-01-12', host: '', leads: [lead('a', 'ada', '17:00', '19:00')], updatedAt: r.clock.now }));
  r.runTo(at(12, 9));
  t('moved a week ahead: asked to confirm again on the new day', got(r, 'ada', /Please confirm: Prayer/).length === 2, r.titles('ada'));
}
{
  const db = world();
  db.members[0] = doc('members', 'owner@x.com', { name: 'Owner One', email: 'owner@x.com', role: 'owner', active: true, teamIds: [] });
  db.pushTokens = db.pushTokens.filter((d) => !d.name.endsWith('owner'));
  const r = makeRobot(db, at(5, 10));
  r.runTo(at(5, 11));
  answer(db, 'ada', 'p1ia', 'cant', r.clock.now);
  r.runTo(at(5, 12));
  t('no manager has alerts on: "Cover needed" goes by email, once', r.mail.filter((m) => /Cover needed/.test(m.subject) && m.to === 'owner@x.com').length === 1, r.mail);
}
{
  const data = (x) => ({ settings: { teams: [] }, members: people.map(([name, e, role]) => ({ name, email: e + '@x.com', role })), progs: [], tasks: [], confirmations: [], prayers: [], ...x });
  const six = { id: 'p1', ...prayer({ host: '', leads: ['a', 'b', 'c', 'd'].map((id, i) => lead(id, ['ada', 'ben', 'chidi', 'ada'][i], 17 + i + ':00', 18 + i + ':00')), end: '21:00' }) };
  const brief = planAlerts(data({ prayers: [six] }), at(5, 8, 30)).alerts.find((a) => a.id.startsWith('brief|owner'));
  t('the morning brief counts one session and three people', /^1 session \(3 people not yet confirmed, 1 session without a host\)/.test(brief.body), brief.body);
  const week = planAlerts(data({ prayers: [{ ...six, date: '2027-01-12' }], confirmations: [{ id: 'c', email: 'ben@x.com', date: '2027-01-12', itemId: 'p1ib', status: 'cant', at: 1 }] }), at(10, 18, 2)).alerts.filter((a) => a.id.startsWith('week|'));
  t('the weekly schedule leaves out what they said no to', week.some((a) => a.to[0] === 'ada@x.com') && !week.some((a) => a.to[0] === 'ben@x.com'), week.map((a) => a.to[0]));

  /* Saturday 9 January: Sunday the 3rd and last Saturday evening count, a session they said no to does not */
  const day = (id, date, who, start = '17:00') => ({ id, ...prayer({ date, start, end: '22:00', host: '', leads: [lead('a', who, start, '22:00')] }) });
  const thanks = planAlerts(data({ prayers: [day('s1', '2027-01-02', 'ada', '20:00'), day('s2', '2027-01-02', 'set', '10:00'), day('s3', '2027-01-03', 'ben'), day('s4', '2027-01-06', 'chidi')],
    pastAnswers: [{ email: 'chidi@x.com', date: '2027-01-06', itemId: 's4ia', status: 'cant', at: 1 }] }), at(9, 17, 1)).alerts.filter((a) => a.id.startsWith('thanks|')).map((a) => a.to[0]).sort();
  t('the thank-you counts Saturday evening and Sunday, and not a "no"', thanks.join() === 'ada@x.com,ben@x.com', thanks);

  const night = { id: 'n1', ...prayer({ start: '22:00', end: '02:00', host: '', leads: [lead('a', 'ada', '00:30', '02:00')], covers: { '2027-01-05_n1ia_adaobi': cover('ada', 'ben', at(5, 21), { itemId: 'n1ia', time: '00:30', ref: 'prayers/n1' }) } }) };
  const told = planAlerts(data({ prayers: [night] }), at(5, 21, 2)).alerts.find((a) => a.id.startsWith('cover|') && a.to[0] === 'ada@x.com');
  t('a cover after midnight is announced', !!told && /12:30 am, after midnight tonight/.test(told.body), told);

  const linked = planAlerts(data({ progs: [{ id: 'e1', name: 'Camp', start: '2027-01-06', end: '2027-01-06', status: 'approved', published: true, format: 'Hybrid', runOrder: [{ id: 'i', time: '18:00', end: '19:00', item: 'Word', who: '' }] }],
    prayers: [{ id: 'p1', ...prayer({ date: '2027-01-06', programmeId: 'e1', host: '' }) }] }), at(5, 19, 1)).alerts.find((a) => a.id.startsWith('ev|eve'));
  t('"Starts at" counts the prayer that belongs to the event', /Starts at 5:00 pm/.test(linked.body), linked.body);
}
{
  const both = (first, second) => planAlerts({ settings: { teams: [] }, members: people.map(([name, e, role]) => ({ name, email: e + '@x.com', role })), progs: [], tasks: [], prayers: [{ id: 'p1', ...prayer() }],
    confirmations: [[first, 9], [second, 12]].map(([status, h], i) => ({ id: 'c' + i, email: 'ada@x.com', name: 'Ada Obi', date: '2027-01-05', itemId: 'p1ia', status, at: at(5, h) })) }, at(5, 13)).alerts.some((a) => a.id.startsWith('cant|'));
  t('two answers saved: the newest counts', both('ready', 'cant') === true && both('cant', 'ready') === false);
  const early = planAlerts({ settings: { teams: [] }, members: people.map(([name, e, role]) => ({ name, email: e + '@x.com', role })), progs: [], tasks: [], confirmations: [], prayers: [{ id: 'p1', ...prayer({ start: '07:00', end: '08:00', host: '', leads: [lead('a', 'ada', '07:00', '08:00')] }) }] }, at(5, 7)).alerts.find((a) => a.id.startsWith('brief|ada'));
  t('a 7am session is in the 7am brief', !!early && /leading Prayer at 7:00 am/.test(early.body), early);
}
t('"on Thursday at", never "at Thursday at"', atWhen(at(7, 19), at(5, 9)) === 'on Thursday at 7:00 pm' && atWhen(at(5, 19), at(5, 9)) === 'at 7:00 pm tonight', atWhen(at(7, 19), at(5, 9)));
t('a week or more ahead has the date', when(at(14, 19), at(5, 9)) === 'Thursday 14 Jan at 7:00 pm', when(at(14, 19), at(5, 9)));
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
