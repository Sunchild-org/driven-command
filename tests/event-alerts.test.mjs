// Event alerts (robot/alerts.js): evening before, team call time, starting soon, open checklist.
const { planAlerts, dueNow } = await import('../robot/alerts.js');

let bad = 0;
const t = (name, ok, extra = '') => {
  if (!ok) bad++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + extra));
};

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayFromToday = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const at = (date, hh, mm = 0) => { const d = new Date(date + 'T00:00'); d.setHours(hh, mm, 0, 0); return d.getTime(); };

const D0 = iso(dayFromToday(0));
const D1 = iso(dayFromToday(1));
const D2 = iso(dayFromToday(2));
const D3 = iso(dayFromToday(3));

const members = [
  { name: 'Samson Owner', email: 'owner@x.com', role: 'owner' },
  { name: 'Ada Obi', email: 'ada@x.com', role: 'director' },
  { name: 'Setman', email: 'set@x.com', role: 'leadership' }
];

const event = (over = {}) => ({
  id: 'e1', name: 'Youth Conference', status: 'approved', published: true, format: 'Physical',
  start: D2, end: D2, venueName: 'Freedom Hall', venueLoc: 'Ikeja',
  runOrder: [{ id: 'r1', time: '16:00', end: '18:00', item: 'Main session', who: '' }],
  ...over
});
const due = (progs, now, sent = {}) => dueNow(planAlerts({ settings: { teams: [] }, members, progs, prayers: [], confirmations: [] }, now).alerts, now, sent);
const find = (list, kind) => list.find((a) => a.id.startsWith('ev|' + kind + '|'));

/* ---- evening before ---- */
let r = due([event()], at(D1, 19, 2));
const eve = find(r, 'eve');
t('7pm the evening before: everyone hears', !!eve && eve.to.length === 3, JSON.stringify(eve));
t('it says what, when and where', eve && eve.title === 'Tomorrow: Youth Conference' && /Starts at 4:00 pm at Freedom Hall, Ikeja/.test(eve.body), eve && eve.body);
t('nothing at 6pm', !find(due([event()], at(D1, 18, 0)), 'eve'));
t('not after 11pm (too late at night)', !find(due([event()], at(D1, 23, 10)), 'eve'));
t('not sent twice', !find(due([event()], at(D1, 19, 30), { [eve.id]: at(D1, 19, 2) }), 'eve'));

const multi = find(due([event({ end: D3 })], at(D1, 19, 2)), 'eve');
t('a multi-day event says when it ends', /Runs until/.test(multi.body), multi.body);
const online = find(due([event({ format: 'Online' })], at(D1, 19, 2)), 'eve');
t('an online event has no venue', online && !/Freedom Hall/.test(online.body), online && online.body);
const untimed = find(due([event({ runOrder: [] })], at(D1, 19, 2)), 'eve');
t('no times in the run order: "takes place tomorrow"', /Takes place tomorrow/.test(untimed.body), untimed.body);

/* ---- starting soon ---- */
r = due([event()], at(D2, 15, 32));
t('30 minutes before it starts', /starts in 30 minutes/.test((find(r, 'soon') || {}).title || ''), JSON.stringify(r.map((a) => a.id)));
t('nothing 45 minutes before', !find(due([event()], at(D2, 15, 15)), 'soon'));

/* ---- team call time ---- */
const called = event({ callTime: '14:00' });
const eveCall = find(due([called], at(D1, 19, 2)), 'eve');
t('the evening-before alert gives the call time', /Team call time: 2:00 pm/.test(eveCall.body), eveCall.body);
const call = find(due([called], at(D2, 13, 2)), 'call');
t('1 hour before the call time', !!call && /Please arrive at Freedom Hall, Ikeja by 2:00 pm/.test(call.body), call && call.body);
t('with a call time, no separate "starts in 30 minutes"', !find(due([called], at(D2, 15, 32)), 'soon'));
t('online events ignore a call time', !find(due([event({ format: 'Online', callTime: '14:00' })], at(D2, 13, 2)), 'call'));

/* ---- checklist ---- */
const open = event({ openItems: 4 });
const list = find(due([open], at(D0, 9, 2)), 'list');
t('9am two days before: owners hear about open checklist items', !!list && list.to.join() === 'owner@x.com' && /4 checklist items are still open/.test(list.body), JSON.stringify(list));
t('nothing when the checklist is done', !find(due([event({ openItems: 0 })], at(D0, 9, 2)), 'list'));

/* ---- which events ---- */
t('an event not yet approved: nothing', due([event({ published: false, status: 'planning' })], at(D1, 19, 2)).length === 0);
t('an event already under way: nothing', due([event({ start: D0, end: D3 })], at(D1, 19, 2)).filter((a) => a.id.startsWith('ev|')).length === 0);

console.log(bad ? bad + ' failed' : 'all passed');
process.exit(bad ? 1 : 0);
