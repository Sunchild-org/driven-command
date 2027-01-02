// Task alerts (robot/alerts.js): new task, not opened, due today, overdue, problem raised.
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
const HOUR = 3600e3;

const D0 = iso(dayFromToday(0));
const D1 = iso(dayFromToday(1));
const D3 = iso(dayFromToday(3));

const members = [
  { name: 'Chidera Owner', email: 'owner@x.com', role: 'owner' },
  { name: 'Ada Obi', email: 'ada@x.com', role: 'director', teamIds: ['media'] },
  { name: 'Bisi Lade', email: 'bisi@x.com', role: 'director', teamIds: ['media'] }
];
const task = (over = {}) => ({
  id: 't1', title: 'Design the flyer', programmeName: 'Youth Conference', assigneeEmail: 'ada@x.com', teamId: '',
  deadline: D3, status: 'todo', seenAt: 0, createdAt: at(D0, 10), flag: null, ...over
});
const due = (tasks, now, sent = {}) =>
  dueNow(planAlerts({ settings: { teams: [] }, members, progs: [], prayers: [], confirmations: [], tasks }, now).alerts, now, sent);
const find = (list, kind) => list.find((a) => a.id.startsWith('task|' + kind + '|'));

/* ---- new task ---- */
let r = due([task()], at(D0, 10, 3));
const fresh = find(r, 'new');
t('a new task: the assignee hears at once', !!fresh && fresh.to.join() === 'ada@x.com', JSON.stringify(r));
t('it names the task, the event and the deadline', fresh && fresh.title === 'New task: Design the flyer' && /for Youth Conference, due /.test(fresh.body), fresh && fresh.body);
t('already opened: no alert', !find(due([task({ seenAt: at(D0, 10, 1) })], at(D0, 10, 3)), 'new'));
t('a done task: nothing at all', due([task({ status: 'done' })], at(D0, 10, 3)).length === 0);
const team = find(due([task({ assigneeEmail: '', teamId: 'media' })], at(D0, 10, 3)), 'new');
t('a team task goes to everyone in the team', team && team.to.sort().join() === 'ada@x.com,bisi@x.com', JSON.stringify(team));
const late = find(due([task({ createdAt: at(D0, 23, 30) })], at(D0, 23, 33)), 'new');
t('a task made at 11:30pm waits until morning', !late);
t('and goes at 6am', !!find(due([task({ createdAt: at(D0, 23, 30) })], at(D1, 6, 2)), 'new'));

/* ---- not opened ---- */
t('not opened after 24 hours: one reminder', !!find(due([task()], at(D1, 10, 5), { ['task|new|t1|' + at(D0, 10)]: 1 }), 'unseen'));
t('opened in the meantime: no reminder', !find(due([task({ seenAt: at(D0, 15) })], at(D1, 10, 5)), 'unseen'));

/* ---- due and overdue ---- */
t('8am on the due day', /Due today: Design the flyer/.test((find(due([task({ deadline: D1, seenAt: at(D0, 11) })], at(D1, 8, 2)), 'due') || {}).title || ''));
t('not before 8am', !find(due([task({ deadline: D1, seenAt: at(D0, 11) })], at(D1, 7, 30)), 'due'));
t('9am the day after: overdue, once', /Overdue: Design the flyer/.test((find(due([task({ deadline: D0, seenAt: at(D0, 11) })], at(D1, 9, 2)), 'late') || {}).title || ''));
t('done before the deadline: no overdue', !find(due([task({ deadline: D0, status: 'done' })], at(D1, 9, 2)), 'late'));

/* ---- problem raised ---- */
const flagged = task({ seenAt: at(D0, 11), flag: { open: true, text: 'The printer is closed until Monday.', by: 'ada@x.com', at: at(D0, 12) } });
const prob = find(due([flagged], at(D0, 12, 3)), 'flag');
t('a problem raised: the owners hear at once', !!prob && prob.to.join() === 'owner@x.com' && /printer is closed/.test(prob.body), JSON.stringify(prob));
t('an old problem (over 6 hours) is not sent', !find(due([flagged], at(D0, 19)), 'flag'));

console.log(bad ? bad + ' failed' : 'all passed');
process.exit(bad ? 1 : 0);
