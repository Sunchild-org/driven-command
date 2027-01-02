// Digests (robot/alerts.js): 7am brief, Monday summary for Setman, Saturday thank-you.
const { planAlerts, dueNow } = await import('../robot/alerts.js');

let bad = 0;
const t = (name, ok, extra = '') => {
  if (!ok) bad++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + extra));
};

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const at = (date, hh, mm = 0) => { const d = new Date(date + 'T00:00'); d.setHours(hh, mm, 0, 0); return d.getTime(); };
/** The next date (from today on) that falls on `weekday` (0 Sunday ... 6 Saturday), plus `shift` days. */
const nextWeekday = (weekday, shift = 0) => {
  const d = new Date(); d.setHours(12, 0, 0, 0);
  while (d.getDay() !== weekday) d.setDate(d.getDate() + 1);
  d.setDate(d.getDate() + shift);
  return iso(d);
};

const members = [
  { name: 'Chidera Owner', email: 'owner@x.com', role: 'owner' },
  { name: 'Tolu Tech', email: 'tolu@x.com', role: 'director', techLead: true },
  { name: 'Ada Obi', email: 'ada@x.com', role: 'director' },
  { name: 'Bisi Lade', email: 'bisi@x.com', role: 'director' },
  { name: 'Setman', email: 'set@x.com', role: 'leadership' }
];
const prayer = (date, over = {}) => ({
  id: 'p-' + date, date, start: '22:00', end: '23:00', title: 'Daily prayer', host: 'Tolu',
  leads: [{ name: 'Ada', start: '22:00', end: '23:00' }], ...over
});
const plan = (now, extra = {}, sent = {}) =>
  dueNow(planAlerts({ settings: { teams: [] }, members, progs: [], prayers: [], confirmations: [], tasks: [], ...extra }, now).alerts, now, sent);
const find = (list, prefix, who) => list.find((a) => a.id.startsWith(prefix) && (!who || a.to.includes(who)));

/* ---- 7am brief ---- */
const day = nextWeekday(3); // a Wednesday
const tasks = [
  { id: 't1', title: 'Flyer', assigneeEmail: 'ada@x.com', deadline: day, status: 'todo', createdAt: 1, seenAt: 2 },
  { id: 't2', title: 'Budget', assigneeEmail: 'bisi@x.com', deadline: nextWeekday(3, -2), status: 'doing', createdAt: 1, seenAt: 2, flag: { open: true, text: 'x', by: 'bisi@x.com', at: 1 } }
];
let r = plan(at(day, 7, 2), { prayers: [prayer(day)], tasks });
const owner = find(r, 'brief|', 'owner@x.com');
t('7am: the owner gets the whole day', !!owner && owner.title === "Good morning. Today's brief", JSON.stringify(r.map((a) => a.id)));
t('it counts sessions, tasks and problems, but not \"unconfirmed\" people who were never asked yet', owner && /1 session\./.test(owner.body) && !/not yet confirmed/.test(owner.body) && /1 due today, 1 overdue/.test(owner.body) && /1 open problem/.test(owner.body), owner && owner.body);
const ada = find(r, 'brief|', 'ada@x.com');
t('Ada gets her own day', ada && /You are leading Daily prayer at 10:00 pm/.test(ada.body) && /1 task due today/.test(ada.body), ada && ada.body);
t('Bisi gets her overdue task', /1 task overdue/.test((find(r, 'brief|', 'bisi@x.com') || {}).body || ''));
t('Setman, with nothing today, gets nothing', !find(r, 'brief|', 'set@x.com'));
t('nothing before 7am', !find(plan(at(day, 6, 50), { prayers: [prayer(day)], tasks }), 'brief|'));
t('an empty day: no brief for anyone', !find(plan(at(day, 7, 2)), 'brief|'));
const noHost = find(plan(at(day, 7, 2), { prayers: [prayer(day, { host: '' })] }), 'brief|', 'owner@x.com');
t('a session without a host is called out', /1 session without a host/.test(noHost.body), noHost.body);

/* ---- Monday summary ---- */
const monday = nextWeekday(1);
const week = [prayer(monday), prayer(nextWeekday(1, 2), { host: '' })];
const mon = find(plan(at(monday, 8, 2), { prayers: week, tasks }), 'monday|');
t('Monday 8am: Setman gets the week ahead', mon && mon.to.join() === 'set@x.com' && mon.title === 'The week ahead', JSON.stringify(mon));
t('it counts sessions and missing hosts', mon && /2 sessions planned, 1 still without a host/.test(mon.body), mon && mon.body);
t('not on a Tuesday', !find(plan(at(nextWeekday(2), 8, 2), { prayers: week }), 'monday|'));

/* ---- Saturday thank-you ---- */
const sat = nextWeekday(6);
const served = [prayer(nextWeekday(6, -4)), prayer(nextWeekday(6, -1), { leads: [{ name: 'Ada', start: '22:00' }, { name: 'Bisi', start: '22:30' }] }), prayer(nextWeekday(6, -8), { leads: [{ name: 'Setman', start: '22:00' }] })];
r = plan(at(sat, 17, 2), { prayers: served });
t('Saturday 5pm: Ada is thanked for 2 sessions', /served in 2 sessions/.test((find(r, 'thanks|', 'ada@x.com') || {}).body || ''), JSON.stringify(r.map((a) => a.id)));
t('the host is thanked too', /served in 2 sessions/.test((find(r, 'thanks|', 'tolu@x.com') || {}).body || ''));
t('Bisi: 1 session', /served in 1 session /.test((find(r, 'thanks|', 'bisi@x.com') || {}).body || ''));
t('last week does not count', !find(r, 'thanks|', 'set@x.com'));
t('not before 5pm', !find(plan(at(sat, 16, 30), { prayers: served }), 'thanks|'));

console.log(bad ? bad + ' failed' : 'all passed');
process.exit(bad ? 1 : 0);
