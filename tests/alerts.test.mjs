// The phone-alert rules (robot/alerts.js), with fake data and a fake clock.
const { planAlerts, dueNow, testAlerts, askTime, clock, when } = await import('../robot/alerts.js');

let bad = 0;
const t = (name, ok, extra = '') => {
  if (!ok) bad++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + extra));
};

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayFromToday = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const at = (date, hh, mm = 0) => { const d = new Date(date + 'T00:00'); d.setHours(hh, mm, 0, 0); return d.getTime(); };
const MIN = 60e3, HOUR = 60 * MIN;

const D1 = iso(dayFromToday(1)); // tomorrow
const D2 = iso(dayFromToday(2));

const members = [
  { name: 'Chidera Owner', email: 'owner@x.com', role: 'owner' },
  { name: 'Grace Co', email: 'co@x.com', role: 'coowner' },
  { name: 'Tolu Tech', email: 'tolu@x.com', role: 'director', techLead: true },
  { name: 'Ada Obi', email: 'ada@x.com', role: 'director' },
  { name: 'Bisi Lade', email: 'bisi@x.com', role: 'director' },
  { name: 'Setman', email: 'set@x.com', role: 'leadership' }
];
const settings = { teams: [] };

const prayer = (over = {}) => ({
  id: 'p1', date: D1, start: '22:00', end: '23:00', title: 'Daily prayer', host: 'Tolu',
  leads: [{ name: 'Ada', start: '22:00', end: '22:30' }, { name: 'Bisi', start: '22:30', end: '23:00' }],
  ...over
});
const data = (over = {}) => ({ settings, members, progs: [], prayers: [prayer()], confirmations: [], ...over });
const ids = (list) => list.map((a) => a.id.split('|')[0] + ':' + a.to.join('+'));
const run = (d, now, sent = {}, snap = null) => {
  const plan = planAlerts(d, now, snap);
  return { ...plan, due: dueNow(plan.alerts, now, sent) };
};
const find = (list, prefix, who) => list.find((a) => a.id.startsWith(prefix) && (!who || a.to.includes(who)));

/* ---- wording ---- */
t('clock words', clock(at(D1, 22)) === '10:00 pm' && clock(at(D1, 21, 45)) === '9:45 pm' && clock(at(D1, 0)) === '12:00 am');
t('"tonight" and "tomorrow"', when(at(D1, 22), at(D1, 8)) === '10:00 pm tonight' && when(at(D2, 9), at(D1, 8)) === '9:00 am tomorrow');
t('the confirm ask is 8am on the day for an evening session', askTime(at(D1, 22)) === at(D1, 8));
t('and 8pm the evening before for a morning session', askTime(at(D2, 7)) === at(D1, 20));

/* ---- leads ---- */
let r = run(data(), at(D1, 7, 55));
t('nothing for the 10pm lead before 8am', !find(r.due, 'ask|', 'ada@x.com'), ids(r.due));
r = run(data(), at(D1, 8, 2));
t('8am: Ada and Bisi are asked to confirm', !!find(r.due, 'ask|', 'ada@x.com') && !!find(r.due, 'ask|', 'bisi@x.com'), ids(r.due));
t('the ask says what and when', /Please confirm: Daily prayer/.test(find(r.due, 'ask|', 'ada@x.com').title) && /10:00 pm tonight/.test(find(r.due, 'ask|', 'ada@x.com').body));
const confirmed = [{ id: 'c1', email: 'ada@x.com', name: 'Ada', date: D1, itemId: 'p1l0', status: 'ready', at: at(D1, 7) }];
r = run(data({ confirmations: confirmed }), at(D1, 8, 2));
t('someone who already confirmed is not asked', !find(r.due, 'ask|', 'ada@x.com') && !!find(r.due, 'ask|', 'bisi@x.com'));

const askSent = (who, when2) => ({ ['ask|pr|p1|' + who + '|l' + (who === 'ada' ? 0 : 1) + '|' + D1]: when2 });
r = run(data(), at(D1, 19, 2), askSent('ada', at(D1, 8)));
t('3 hours before, not confirmed: one nudge', !!find(r.due, 'nudge|', 'ada@x.com'), ids(r.due));
r = run(data({ confirmations: confirmed }), at(D1, 19, 2), askSent('ada', at(D1, 8)));
t('no nudge once confirmed', !find(r.due, 'nudge|', 'ada@x.com'));
r = run(data(), at(D1, 19, 2), {});
t('no nudge when the ask itself never went out', !find(r.due, 'nudge|', 'ada@x.com'));

r = run(data(), at(D1, 21, 2));
t('1 hour before: data and battery reminder', /data and battery/.test((find(r.due, 'h1|', 'ada@x.com') || {}).body || ''), ids(r.due));
r = run(data(), at(D1, 21, 52));
t('10 minutes before: "You\'re on in 10 minutes"', !!find(r.due, 'm10|', 'ada@x.com') && !find(r.due, 'h1|', 'ada@x.com'), ids(r.due));
t('Bisi (10:30 turn) is not told yet', !find(r.due, 'm10|', 'bisi@x.com'));
r = run(data(), at(D1, 22, 22));
t('Bisi hears 10 minutes before her own turn', !!find(r.due, 'm10|', 'bisi@x.com'), ids(r.due));
r = run(data(), at(D1, 22, 20), { });
t('a late alert is dropped, not sent stale', !find(r.due, 'm10|', 'ada@x.com'));

/* ---- host ---- */
r = run(data(), at(D1, 8, 2));
const hostAsk = find(r.due, 'ask|', 'tolu@x.com');
t('the host is asked too, with the time to open the call', !!hostAsk && /open the call by 9:45 pm/.test(hostAsk.body), JSON.stringify(hostAsk));
r = run(data(), at(D1, 21, 31));
t('host: "Open the call at 9:45pm" 15 minutes before', /9:45 pm/.test((find(r.due, 'join|', 'tolu@x.com') || {}).title || ''), ids(r.due));
t('host does not get the lead-style 1-hour alert', !find(run(data(), at(D1, 21, 2)).due, 'h1|', 'tolu@x.com'));

/* ---- something wrong: owner, co-owner, tech lead ---- */
r = run(data(), at(D1, 20, 2));
const escFor = (due, email) => due.filter((a) => a.id.startsWith('esc|') && a.to[0] === email);
t('2 hours before: the owner and the co-owner each hear once', escFor(r.due, 'owner@x.com').length === 1 && escFor(r.due, 'co@x.com').length === 1, ids(r.due));
const escList = escFor(r.due, 'owner@x.com')[0];
t('one list of everyone not confirmed', escList && escList.title === '3 not confirmed yet' && /Ada at 10:00 pm tonight; Tolu \(host\) at 10:00 pm tonight; Bisi at 10:30 pm tonight/.test(escList.body), JSON.stringify(escList));
t('the Technical lead does not hear about leads, or about himself', !escFor(r.due, 'tolu@x.com').length);
const otherHost = escFor(run(data({ prayers: [prayer({ host: 'Bisi' })] }), at(D1, 20, 2)).due, 'tolu@x.com');
t('another host unconfirmed: the Technical lead hears', otherHost.length === 1 && /hosting/.test(otherHost[0].body), JSON.stringify(otherHost));
const ownerLeads = run(data({ prayers: [prayer({ leads: [{ name: 'Chidera', start: '22:00', end: '23:00' }] })] }), at(D1, 20, 2)).due;
t('the owner is never alerted about himself', !/Chidera/.test(escFor(ownerLeads, 'owner@x.com')[0].body) && /Chidera/.test(escFor(ownerLeads, 'co@x.com')[0].body));
r = run(data({ confirmations: confirmed }), at(D1, 21, 16), Object.fromEntries(['owner@x.com', 'co@x.com'].flatMap((e) => ['ada|l0', 'bisi|l1', 'tolu|host'].map((k) => ['esc|pr|p1|' + k + '|' + (k[0] === 'b' ? at(D1, 22, 30) : at(D1, 22)) + '|' + e, 1]))));
t('45 minutes before: only those still not confirmed', r.due.some((a) => a.id.startsWith('late|') && a.to[0] === 'owner@x.com' && !/Ada/.test(a.body) && /Tolu/.test(a.body)), JSON.stringify(r.due.map((a) => a.title + a.body)));

r = run(data({ prayers: [prayer({ leads: [{ name: 'Guest Minister', start: '22:00', end: '23:00' }] })] }), at(D1, 20, 2));
t('a lead with no email is listed as unreachable', r.unreachable.includes('Guest Minister'));
r = run(data({ prayers: [prayer({ host: 'Setman', leads: [{ name: 'Guest Minister', start: '22:00', end: '23:00' }] })], confirmations: [{ id: 'cs', email: 'set@x.com', name: 'Setman', date: D1, itemId: 'p1host', status: 'ready', at: 1 }] }), at(D1, 20, 2));
t('and the owners are told they cannot get alerts', /add their email/.test((r.due.find((a) => a.body.includes('Guest Minister')) || {}).body || ''), JSON.stringify(r.due.map((a) => a.body)));

r = run(data({ prayers: [prayer({ host: '' })] }), at(D1, 19, 2));
t('no host 3 hours before: Technical lead and owners hear', !!find(r.due, 'nohost|', 'tolu@x.com') && !!find(r.due, 'nohost|', 'owner@x.com'));

/* ---- who a name means ---- */
const twoAdas = [...members, { name: 'Ada Bello', email: 'bello@x.com', role: 'director' }];
const slot = (name, email) => prayer({ host: 'Tolu', leads: [{ id: 's1', name, email, start: '22:00', end: '23:00' }] });
r = run(data({ members: twoAdas, prayers: [slot('Ada', 'ada@x.com')] }), at(D1, 21, 2));
t('two Adas: the saved email decides', !!find(r.due, 'h1|', 'ada@x.com') && !find(r.due, 'h1|', 'bello@x.com'), ids(r.due));
r = run(data({ members: twoAdas, prayers: [slot('Ada', '')] }), at(D1, 20, 2));
t('two Adas and no email: neither is alerted, and the owner is asked to choose', !r.alerts.some((a) => /ada@|bello@/.test(a.to[0]) && a.id.includes('|p1|')) && r.alerts.some((a) => /more than one person/.test(a.body)), ids(r.alerts));
r = run(data({ members: members.map((m) => (m.email === 'ada@x.com' ? { ...m, active: false } : m)), settings: { teams: [{ id: 't', name: 'Music', people: [{ id: 'x', name: 'Ada Obi', email: 'ada@x.com' }] }] } }), at(D1, 21, 2));
t('someone paused gets nothing, even if Teams still lists them', !r.alerts.some((a) => a.to.includes('ada@x.com')));

/* ---- several sessions in one day ---- */
const block = (id, start, end) => prayer({ id, start, end, leads: [{ id: 's' + id, name: 'Ada', start, end }] });
const three = data({ prayers: [block('a', '12:00', '14:00'), block('b', '17:00', '19:00'), block('c', '21:00', '22:00')] });
r = run(three, at(D1, 8, 2));
const asks = r.due.filter((a) => a.id.startsWith('ask|') && a.to[0] === 'ada@x.com');
t('three sessions, one request to confirm', asks.length === 1 && asks[0].title === 'Please confirm your 3 sessions' && asks[0].alsoMark.length === 2, JSON.stringify(asks));
const asked = Object.fromEntries(r.alerts.filter((a) => a.kind === 'ask').map((a) => [a.id, at(D1, 8, 2)]));
r = run(three, at(D1, 9, 4), asked);
t('and one reminder for those in the next 12 hours', r.due.filter((a) => a.id.startsWith('nudge|') && a.to[0] === 'ada@x.com').length === 1 && /5:00 pm/.test(find(r.due, 'nudge|', 'ada@x.com').body), JSON.stringify(r.due.map((a) => a.body)));

/* ---- nights ---- */
const dawn = data({ prayers: [prayer({ date: D2, start: '05:00', end: '07:00', leads: [{ id: 'd', name: 'Ada', start: '05:00', end: '07:00' }] }), prayer({ id: 'p9', date: D2, start: '05:30', host: '', leads: [] })] });
const dawnAsk = { ['ask|pr|p1|ada|id|' + D2]: at(D1, 20), ['ask|pr|p1|tolu|host|' + D2]: at(D1, 20) };
r = run(dawn, at(D1, 21, 2), dawnAsk);
t('5am prayer: the reminder comes at 9pm the evening before', !!find(r.due, 'nudge|', 'ada@x.com') && !!find(r.due, 'nohost|', 'owner@x.com'), ids(r.due));
r = run(dawn, at(D1, 21, 32), dawnAsk);
t('and the owner hears at 9:30pm', !!find(r.due, 'esc|', 'owner@x.com'), ids(r.due));
let woken = [];
for (let m = 22 * 60; m < 30 * 60; m += 5) woken.push(...run(dawn, at(D1, 0) + m * MIN, dawnAsk).due);
t('from 10pm to 6am only "begins at", "open the call" and "you are on"', woken.every((a) => /^(h1|m10|join)\|/.test(a.id)) && woken.length > 0, [...new Set(woken.map((a) => a.id))]);

/* ---- a session that passes midnight ---- */
const vigil6 = data({ prayers: [prayer({ start: '22:00', end: '04:00', leads: [{ id: '1', name: 'Bisi', start: '22:00', end: '00:30' }, { id: '2', name: 'Ada', start: '00:30', end: '04:00' }] })] });
r = run(vigil6, at(D1, 7, 2));
t('the morning brief says a late turn is after midnight', /12:30 am, after midnight tonight/.test((find(r.due, 'brief|', 'ada@x.com') || {}).body || ''), JSON.stringify(find(r.due, 'brief|', 'ada@x.com')));
r = run(vigil6, at(D1, 23, 32));
t('a turn in the middle is "your turn", not "begins"', /^Your turn is at 12:30 am/.test((find(r.due, 'h1|', 'ada@x.com') || {}).title || ''), JSON.stringify(r.due.map((a) => a.title)));
t('the first lead still hears that it begins', /begins at 10:00 pm/.test((find(run(vigil6, at(D1, 21, 2)).due, 'h1|', 'bisi@x.com') || {}).title || ''));

/* ---- the same prayer in an event's plan and on the rota ---- */
const plan = { id: 'e', name: '30 days of prayer', status: 'approved', published: true, start: D1, end: D2, format: 'Online', runOrder: [{ id: 'r', time: '22:00', end: '23:00', item: 'Daily session', who: 'Ada Obi' }] };
r = run(data({ progs: [plan], prayers: [slot('Ada', 'ada@x.com')] }), at(D1, 21, 2));
t('in the plan and on the rota: one alert, not two', r.due.filter((a) => a.id.startsWith('h1|') && a.to[0] === 'ada@x.com').length === 1, ids(r.due));

/* ---- can't make it, and covers ---- */
const cant = [{ id: 'c2', email: 'bisi@x.com', name: 'Bisi', date: D1, itemId: 'p1l1', status: 'cant', at: at(D1, 9) }];
r = run(data({ confirmations: cant }), at(D1, 9, 3));
const cantMgr = find(r.due, 'cant|', 'owner@x.com');
t("can't make it: owners hear at once", !!cantMgr && !cantMgr.to.includes('bisi@x.com'));
t('directors are not alerted yet (that comes 1 hour before)', !r.due.some((a) => a.id.endsWith('|all')));
t('and Bisi gets no more alerts for it', !r.due.some((a) => a.to.includes('bisi@x.com')));
r = run(data({ confirmations: cant }), at(D1, 21, 32), { 'cant|c2|mgr': 1 });
const cantAll = r.due.find((a) => a.id.endsWith('|all'));
t('1 hour before: directors can take it, and Setman is not asked', !!cantAll && cantAll.to.includes('ada@x.com') && !cantAll.to.includes('set@x.com') && !cantAll.to.includes('bisi@x.com'));

const coverKey = D1 + '_p1l1_bisi';
const covers = { [coverKey]: { from: 'Bisi', fromEmail: 'bisi@x.com', name: 'Ada Obi', email: 'ada@x.com', at: at(D1, 21, 35), item: 'Daily prayer', date: D1, itemId: 'p1l1', time: '22:30' } };
r = run(data({ prayers: [prayer({ covers })], confirmations: cant }), at(D1, 21, 37));
t('a cover: Bisi is told she is free', /Ada Obi is covering/.test((find(r.due, 'cover|', 'bisi@x.com') || {}).title || ''), ids(r.due));
t('and the owners are told who took over', !!find(r.due, 'cover|', 'owner@x.com'));
t('the "first to tap" alert stops once covered', !r.due.some((a) => a.id.endsWith('|all')));

const took = run(data({ prayers: [prayer({ covers })], confirmations: cant }), at(D1, 21, 50));
t('taking a session over counts as confirmed', !took.due.some((a) => /^(ask|nudge|esc|late)\|/.test(a.id) && (a.to.includes('ada@x.com') || /Ada/.test(a.title))), ids(took.due));
r = run(data({ confirmations: cant }), at(D1, 22, 2), { 'cant|c2|mgr': 1 });
const stillOpen = find(r.due, 'nocover|', 'owner@x.com');
t('30 minutes before with nobody: owners are told there is still no cover', !!stillOpen && /Still no cover/.test(stillOpen.title), ids(r.due));
t('not earlier than that', !find(run(data({ confirmations: cant }), at(D1, 21, 45)).due, 'nocover|'));
t('not once someone has taken it', !find(run(data({ prayers: [prayer({ covers })], confirmations: cant }), at(D1, 22, 5)).due, 'nocover|'));

/* ---- weekly preview ---- */
const sunday = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); while (d.getDay() !== 0) d.setDate(d.getDate() + 1); return d; })();
const monday = new Date(sunday); monday.setDate(monday.getDate() + 1);
const week = data({ prayers: [prayer({ date: iso(monday) })] });
r = run(week, at(iso(sunday), 18, 2));
t('Sunday 6pm: each person gets their week', !!find(r.due, 'week|', 'ada@x.com') && /Your schedule this week \(1\)/.test(find(r.due, 'week|', 'ada@x.com').title), ids(r.due));
t('not on Sunday morning', !find(run(week, at(iso(sunday), 10)).due, 'week|'));

/* ---- changes ---- */
const first = run(data(), at(D1, 10));
t('first run: no change alerts, only a snapshot', !first.due.some((a) => a.id.startsWith('chg|')) && !!first.snap.people['ada@x.com']);
const moved = run(data({ prayers: [prayer({ start: '21:00', leads: [{ name: 'Ada', start: '21:00', end: '22:30' }, { name: 'Bisi', start: '22:30', end: '23:00' }] })] }), at(D1, 10, 5), {}, first.snap);
t('time moved: Ada is told the new time', /Now at 9:00 pm tonight \(previously 10:00 pm tonight\)/.test((find(moved.due, 'chg|', 'ada@x.com') || {}).body || ''), ids(moved.due));
const removed = run(data({ prayers: [prayer({ leads: [{ name: 'Bisi', start: '22:00', end: '23:00' }] })] }), at(D1, 10, 5), {}, first.snap);
t('taken off: Ada is told', /Schedule update/.test((find(removed.due, 'chg|', 'ada@x.com') || {}).title || ''), ids(removed.due));
const added = run(data({ prayers: [prayer({ leads: [{ name: 'Ada', start: '22:00', end: '22:30' }, { name: 'Bisi', start: '22:30', end: '23:00' }, { name: 'Setman', start: '23:00', end: '23:30' }] })] }), at(D1, 10, 5), {}, first.snap);
const addAlert = find(added.due, 'chg|', 'set@x.com');
t('added: Setman is told and asked to confirm', !!addAlert && /New assignment/.test(addAlert.title));
t('and does not also get a separate ask', !find(added.due, 'ask|', 'set@x.com'), ids(added.due));
const later = run(data({ prayers: [prayer({ date: iso(dayFromToday(4)) })] }), at(D1, 10, 5), {}, run(data({ prayers: [prayer({ date: iso(dayFromToday(4)) })] }), at(D1, 9)).snap);
t('a session that just comes into view is not called "added"', !later.due.some((a) => a.id.startsWith('chg|')));
const coveredRun = run(data({ prayers: [prayer({ covers })] }), at(D1, 21, 40), {}, run(data(), at(D1, 21, 30)).snap);
t('a cover is not also reported as "taken off" or "added"', !coveredRun.due.some((a) => a.id.startsWith('chg|')), ids(coveredRun.due));

/* ---- quiet hours ---- */
const lateNight = run(data({ prayers: [prayer({ date: D2, start: '20:00', leads: [{ name: 'Ada', start: '20:00', end: '21:00' }] })] }), at(D1, 23, 30), {}, run(data({ prayers: [prayer({ date: D2 })] }), at(D1, 23)).snap);
t('11:30pm: a change for tomorrow evening waits until morning', !lateNight.due.some((a) => a.id.startsWith('chg|')));
const vigil = run(data({ prayers: [prayer({ date: D2, start: '00:30', end: '02:00', leads: [{ name: 'Ada', start: '00:30', end: '02:00' }] })] }), at(D2, 0, 21));
t('a midnight vigil still gets its 10-minute alert', !!find(vigil.due, 'm10|', 'ada@x.com'), ids(vigil.due));

/* ---- sent once only ---- */
r = run(data(), at(D1, 8, 2));
const sent = Object.fromEntries(r.due.map((a) => [a.id, at(D1, 8, 2)]));
t('nothing is sent twice', run(data(), at(D1, 8, 7), sent).due.length === 0);

/* ---- test alerts ---- */
const tokens = [{ id: 'dev1', token: 'abc', testAt: at(D1, 9) }, { id: 'dev2', token: 'def', testAt: 0 }];
const tests = testAlerts(tokens, {}, at(D1, 9, 3));
t('a test goes to the phone that asked, once', tests.length === 1 && tests[0].tokens[0] === 'abc' && testAlerts(tokens, { dev1: at(D1, 9) }, at(D1, 9, 8)).length === 0);

console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
