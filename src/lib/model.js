// Data model: where things live and the operations on them.
//
// settings/main                         org-wide settings (teams, types, templates...)
// members/{email}                       who has access and their role
// meta/bootstrap                        exists once an owner has claimed the app
// programmes/{id}                       event basics (directors see these once approved)
// programmes/{id}/private/main          checklist, briefings, day log, attendance, issues, review, venue, series (owners)
// programmes/{id}/finance/main          the owner's private finance cross-check
// programmes/{id}/notes/{teamId}        each team's post-event note
// tasks/{id}                            every task, across all programmes
// prayers/{id}                          prayer rota sessions
// unavailable/{id}                      a date a prayer lead cannot serve (email, name, date, note)
// library/main                          procedures per type
import { setDoc, patchDoc, replaceDoc, delDoc, batch, getDoc, watchCol } from './db.js';
import { uid, today, addDays, lower, clean, fmtDate, range, appUrl, fillTpl, span, fmtDay, teamPeople, teamLead } from './util.js';
import { buildChecklist, defaultSettings } from './defaults.js';

export const P = {
  settings: 'settings/main',
  member: (email) => 'members/' + lower(email),
  boot: 'meta/bootstrap',
  prog: (id) => 'programmes/' + id,
  priv: (id) => 'programmes/' + id + '/private/main',
  fin: (id) => 'programmes/' + id + '/finance/main',
  note: (id, teamId) => 'programmes/' + id + '/notes/' + teamId,
  notes: (id) => 'programmes/' + id + '/notes',
  task: (id) => 'tasks/' + id,
  prayer: (id) => 'prayers/' + id,
  unav: (id) => 'unavailable/' + id,
  confirm: (id) => 'confirmations/' + id,
  library: 'library/main'
};

export const isPublished = (status) => status && status !== 'idea';

/* ---------- ownership bootstrap ---------- */
export async function claimOwnership(user) {
  const email = lower(user.email);
  await batch([
    { op: 'set', path: P.member(email), data: { email, name: user.displayName || email, role: 'owner', teamIds: [], techLead: false, phone: '', active: true, addedAt: Date.now() } },
    { op: 'set', path: P.boot, data: { owner: email, at: Date.now() } },
    { op: 'set', path: P.settings, data: defaultSettings() },
    { op: 'set', path: P.library, data: { procedures: {}, pinned: [] } }
  ]);
}

/* ---------- programmes ---------- */
export function newProgramme(settings, fields = {}) {
  const type = settings.types.find((t) => t.id === fields.typeId) || settings.types[0];
  const id = uid();
  const format = fields.format || (type && type.format) || 'Online';
  const start = fields.start || '';
  const main = {
    name: '', typeId: type ? type.id : '', format, start, end: fields.end || start, theme: '', status: 'idea', published: false,
    lead: '', objective: '', expected: '', venueName: '', venueLoc: '', runOrder: [],
    meet: { host: '', moderator: '', leads: '', recording: false, chat: '' },
    year: start ? +start.slice(0, 4) : new Date().getFullYear(), createdAt: Date.now(), updatedAt: Date.now(),
    ...fields
  };
  main.published = isPublished(main.status);
  /* a series starts with one daily session in its plan; each day then gets its own leader, topic and questions */
  if (type && type.series && !(main.runOrder || []).length) main.runOrder = [{ id: uid(), time: '', end: '', item: 'Daily session', who: '' }];
  const priv = { checklist: buildChecklist(type, format), briefings: {}, days: [], attendance: [], issues: [], review: { ratings: {} }, venue: {}, series: [], notes: '' };
  return { id, main, priv };
}

/* Creating never waits for the server: with no signal the save sits on the phone, and the screen must still move on. */
export function createProgramme(settings, fields) {
  const { id, main, priv } = newProgramme(settings, fields);
  batch([
    { op: 'set', path: P.prog(id), data: main },
    { op: 'set', path: P.priv(id), data: priv }
  ]);
  return id;
}

export const saveProg = (id, data) => {
  const d = { ...data, updatedAt: Date.now() };
  if ('status' in data) d.published = isPublished(data.status);
  if ('start' in data && data.start) d.year = +data.start.slice(0, 4);
  return patchDoc(P.prog(id), d);
};
export const savePriv = (id, data) => patchDoc(P.priv(id), data);
/** Live mode's own save. It replaces the running day, so yesterday's start times never carry into today. */
export const saveLive = (id, data) => replaceDoc(P.priv(id), data);
/** What directors may see of a running day: order, leaders and start times. Kept in the published event so no private data is opened up. */
export const saveBoard = (id, board) => replaceDoc(P.prog(id), { board, updatedAt: Date.now() });
export const saveFin = (id, data) => patchDoc(P.fin(id), data);

/** Read a collection once (not live). */
export const readOnce = (col, filters = []) => new Promise((res) => {
  let un = null, done = false;
  un = watchCol(col, filters, (d) => { if (done) return; done = true; res(d || []); setTimeout(() => un && un(), 0); });
});
/** Up to 400 changes at a time, without waiting for the server between them. */
function sendChunks(ops) { for (let i = 0; i < ops.length; i += 400) batch(ops.slice(i, i + 400)); }
async function runChunks(ops) { for (let i = 0; i < ops.length; i += 400) await batch(ops.slice(i, i + 400)); }

/** A team is being removed: its tasks keep their person but lose the team, and people lose it from their teams. */
export async function detachTeam(teamId, members) {
  const ts = await readOnce('tasks', [['teamId', '==', teamId]]);
  await runChunks([
    ...ts.map((t) => ({ op: 'patch', path: P.task(t.id), data: { teamId: '', updatedAt: Date.now() } })),
    ...members.filter((m) => (m.teamIds || []).includes(teamId)).map((m) => ({ op: 'patch', path: P.member(m.email || m.id), data: { teamIds: m.teamIds.filter((x) => x !== teamId) } }))
  ]);
  return ts.length;
}

export async function deleteProgramme(id, tasks) {
  // prayer sessions that belonged to it stay on the rota as regular prayer; its team notes go with it
  const [linked, notes] = await Promise.all([readOnce('prayers', [['programmeId', '==', id]]), readOnce(P.notes(id))]);
  const ops = [
    ...linked.map((s) => ({ op: 'patch', path: P.prayer(s.id), data: { programmeId: '', updatedAt: Date.now() } })),
    ...notes.map((n) => ({ op: 'del', path: P.note(id, n.id) })),
    { op: 'del', path: P.priv(id) },
    { op: 'del', path: P.fin(id) },
    { op: 'del', path: P.prog(id) },
    ...tasks.filter((t) => t.programmeId === id).map((t) => ({ op: 'del', path: P.task(t.id) }))
  ];
  await runChunks(ops);
}

/** Copy a programme (or a whole year's plan) into a new date, resetting everything that happened. */
export function duplicateProgramme(settings, prog, priv, shiftDays = 0, overrides = {}) {
  const id = uid();
  const start = prog.start ? addDays(prog.start, shiftDays) : '';
  const end = prog.end ? addDays(prog.end, shiftDays) : start;
  const type = settings.types.find((t) => t.id === prog.typeId);
  const main = {
    ...prog, id: undefined, _path: undefined, start, end, status: 'idea', published: false,
    year: start ? +start.slice(0, 4) : prog.year, createdAt: Date.now(), updatedAt: Date.now(), ...overrides
  };
  delete main.id; delete main._path;
  main.published = isPublished(main.status);
  const checklist = (priv && priv.checklist && priv.checklist.length ? priv.checklist : buildChecklist(type, prog.format)).map((ph) => ({ ...ph, items: ph.items.map((i) => ({ ...i, id: uid(), d: false })) }));
  batch([
    { op: 'set', path: P.prog(id), data: main },
    { op: 'set', path: P.priv(id), data: { checklist, briefings: {}, days: [], attendance: [], issues: [], review: { ratings: {} }, venue: {}, series: [], notes: '' } }
  ]);
  return id;
}

/** Due date of a checklist phase for a programme. */
export const phaseDue = (prog, ph) => {
  const base = ph.anchor === 'end' ? prog.end || prog.start : prog.start;
  return base ? addDays(base, ph.offset || 0) : '';
};

/** The checkpoint the programme should be working on now. */
export function checkpoint(prog, priv) {
  if (!priv || !priv.checklist || !prog.start) return null;
  const t = today();
  const phases = priv.checklist.map((ph) => ({ ...ph, due: phaseDue(prog, ph), open: ph.items.filter((i) => !i.d).length, total: ph.items.length }));
  const late = phases.filter((p) => p.due && p.due < t && p.open > 0);
  const next = phases.find((p) => p.due && p.due >= t && p.open > 0);
  const done = phases.reduce((a, p) => a + (p.total - p.open), 0), all = phases.reduce((a, p) => a + p.total, 0);
  return { late, next, done, all, pc: all ? Math.round((100 * done) / all) : 0 };
}

/* ---------- tasks ---------- */
export function newTask(fields) {
  return {
    title: '', programmeId: '', programmeName: '', programmeDate: '', assigneeEmail: '', assigneeName: '', teamId: '',
    deadline: '', status: 'todo', notes: [], flag: null, seenAt: 0, createdAt: Date.now(), updatedAt: Date.now(), ...fields,
    assigneeEmail: lower(fields && fields.assigneeEmail)
  };
}
export function addTask(fields) {
  const id = uid();
  setDoc(P.task(id), newTask(fields));
  return id;
}
export const saveTask = (id, data) => patchDoc(P.task(id), { ...data, updatedAt: Date.now() });
export const delTask = (id) => delDoc(P.task(id));

/** Director-side actions: these only touch the fields the rules allow a director to change. */
export const markTask = (id, status, by) => patchDoc(P.task(id), { status, updatedAt: Date.now(), updatedBy: by });
export const flagTask = (id, text, by) => patchDoc(P.task(id), { flag: text ? { open: true, text, by, at: Date.now() } : null, updatedAt: Date.now(), updatedBy: by });
export const noteTask = (task, text, by) => patchDoc(P.task(task.id), { notes: [...(task.notes || []), { text, by, at: Date.now() }], updatedAt: Date.now(), updatedBy: by });
export const seeTask = (id, by) => patchDoc(P.task(id), { seenAt: Date.now(), updatedBy: by });

/** Who to message about a task: the person, else the team's director. */
export function taskContact(task, settings, members) {
  const m = task.assigneeEmail && members.find((x) => x.email === task.assigneeEmail);
  if (m) return { name: m.name || task.assigneeName, phone: m.phone };
  const team = settings.teams.find((t) => t.id === task.teamId);
  if (task.assigneeName) {
    const n = lower(task.assigneeName);
    const pm = members.find((x) => lower(x.name) === n);
    if (pm) return { name: pm.name, phone: pm.phone };
    const tp = teamPeople(team).find((p) => lower(p.name) === n);
    if (tp) return { name: tp.name, phone: tp.phone };
  }
  const lead = teamLead(team);
  if (lead && (lead.phone || lead.name)) return { name: task.assigneeName || lead.name, phone: lead.phone };
  return { name: task.assigneeName || '', phone: '' };
}

export function taskMessage(task, settings, contact) {
  const tpl = (settings.templates || []).find((t) => t.name === 'New task');
  const text = tpl ? tpl.text : 'Hi {name}, you have a new task for {event} ({date}): {task}. Due {due}. {link}';
  return fillTpl(text, {
    name: (contact.name || '').split(' ')[0] || 'there',
    event: task.programmeName || 'Driven',
    date: task.programmeDate ? fmtDate(task.programmeDate) : '',
    task: task.title,
    due: task.deadline ? fmtDate(task.deadline) : 'no deadline set',
    link: appUrl()
  });
}

/** A gentle nudge about one task. Uses the "Reminder" template from Settings. */
export function reminderMessage(task, settings, contact) {
  const tpl = (settings.templates || []).find((t) => t.name === 'Reminder');
  const text = tpl ? tpl.text : 'Hi {name}, a gentle reminder for {event}: {task} is due {due}. Is everything on track?';
  return fillTpl(text, {
    name: (contact.name || '').split(' ')[0] || 'there',
    event: task.programmeName || 'Driven',
    date: task.programmeDate ? fmtDate(task.programmeDate) : '',
    task: task.title,
    due: task.deadline ? fmtDate(task.deadline) : 'soon',
    link: appUrl()
  });
}

/** One message with everything open for one person or team. */
export function bundleMessage(name, tasks) {
  const lines = tasks.map((t) => `• ${t.title}${t.programmeName ? ' (' + t.programmeName + ')' : ''}${t.deadline ? ', due ' + fmtDate(t.deadline) : ''}`);
  return `Hi ${(name || '').split(' ')[0] || 'there'}, here are your open Driven tasks:\n\n${lines.join('\n')}\n\nSee them in Driven Command: ${appUrl()}`;
}

/* ---------- prayer rota ---------- */
export function newSession(settings, fields = {}) {
  return {
    date: today(), start: settings.prayer.start, end: settings.prayer.end, title: 'Daily prayer', programmeId: '',
    host: '', moderator: '', leads: [], headcount: '', note: '', createdAt: Date.now(), updatedAt: Date.now(), ...fields
  };
}
export const saveSession = (id, data) => patchDoc(P.prayer(id), { ...data, updatedAt: Date.now() });
export const delSession = (id) => delDoc(P.prayer(id));
/** Change or delete many sessions at once: [{ id, data }] to change, [id] to delete. */
export function changeSessions(list) {
  const ops = list.map((x) => ({ op: 'patch', path: P.prayer(x.id), data: { ...x.data, updatedAt: Date.now() } }));
  sendChunks(ops);
}
export function delSessions(ids) {
  sendChunks(ids.map((id) => ({ op: 'del', path: P.prayer(id) })));
}
export function addSessions(list) {
  sendChunks(list.map((s) => ({ op: 'set', path: P.prayer(uid()), data: { ...s, updatedAt: Date.now() } })));
}

/* ---------- unavailable dates ---------- */
export function addUnavailable(list) {
  const ops = list.map((u) => ({ op: 'set', path: P.unav(uid()), data: { ...u, createdAt: Date.now() } }));
  batch(ops);
}
export const delUnavailable = (id) => delDoc(P.unav(id));

/** Is this lead unavailable on this date? Matches by email when there is one, else by name. */
export function isUnavailable(lead, date, list) {
  const e = lower(lead.email), n = lower(lead.name);
  return list.some((u) => u.date === date && ((e && lower(u.email) === e) || (n && lower(u.name) === n)));
}

/** Stretches of a session that no lead covers. A lead with no times covers the whole session. */
export function leadGaps(session) {
  const toM = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
  let a = toM(session.start), b = toM(session.end);
  const leads = (session.leads || []).filter((l) => clean(l.name));
  if (a == null || b == null) return [];
  if (b <= a) b += 1440;
  if (!leads.length) return [{ start: session.start, end: session.end, all: true }];
  if (leads.some((l) => toM(l.start) == null || toM(l.end) == null)) return [];
  const iv = leads.map((l) => {
    let x = toM(l.start), y = toM(l.end);
    if (x < a) x += 1440;
    if (y <= x) y += 1440;
    return [x, y];
  }).sort((p, q) => p[0] - q[0]);
  const f = (m) => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const gaps = [];
  let cur = a;
  for (const [x, y] of iv) {
    if (x > cur) gaps.push({ start: f(cur), end: f(Math.min(x, b)) });
    cur = Math.max(cur, y);
    if (cur >= b) break;
  }
  if (cur < b) gaps.push({ start: f(cur), end: f(b) });
  return gaps.filter((g) => g.start !== g.end);
}

/** Parse pasted lead lines: "05:00-05:30 Jane Doe", "Jane Doe 05:00", or just "Jane Doe". */
export function parseLeads(text) {
  return String(text || '').split('\n').map((l) => l.replace(/^\s*\d+\s*[.)\-]\s+/, '').trim()).filter(Boolean).map((l) => {
    const m = /(\d{1,2})[:.](\d{2})\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})[:.](\d{2})\s*(am|pm)?/i.exec(l);
    const one = /(\d{1,2})[:.](\d{2})\s*(am|pm)?/i.exec(l);
    const t24 = (h, mm, ap) => { h = +h; if (ap) { ap = ap.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; } return String(h).padStart(2, '0') + ':' + mm; };
    let start = '', end = '', name = l;
    if (m) { start = t24(m[1], m[2], m[3]); end = t24(m[4], m[5], m[6]); name = l.replace(m[0], ''); }
    else if (one) { start = t24(one[1], one[2], one[3]); name = l.replace(one[0], ''); }
    name = clean(name.replace(/^[\s:,\-–]+|[\s:,\-–]+$/g, ''));
    return { id: uid(), name, start, end, email: '' };
  }).filter((x) => x.name);
}

/** Split a session evenly between its leads. */
export function splitEvenly(session) {
  const toM = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
  let a = toM(session.start), b = toM(session.end);
  if (a == null || b == null || !session.leads.length) return session.leads;
  if (b <= a) b += 1440;
  const n = session.leads.length, step = (b - a) / n;
  const f = (m) => { m = Math.round(m) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  return session.leads.map((l, i) => ({ ...l, start: f(a + i * step), end: f(a + (i + 1) * step) }));
}

/** Reminder to someone leading a session of an event. Uses the "Session reminder" message from the Library. */
export function sessionMessage(settings, { name, event, date, time, questions }) {
  const tpl = (settings.templates || []).find((t) => t.name === 'Session reminder');
  return fillTpl(tpl ? tpl.text : 'Hi {name}, a reminder that you are leading {event} on {date}{time}. {task}God bless you.', {
    name: (name || '').split(' ')[0], event, date: fmtDay(date), time: time ? ' at ' + time : '', task: questions ? 'Questions for the day:\n' + questions + '\n\n' : ''
  });
}
export function inviteMessage(settings, { name, email }) {
  const tpl = (settings.templates || []).find((t) => t.name === 'Invite');
  return fillTpl(tpl ? tpl.text : 'Hi {name}, you now have access to Driven Command. Open {link} and sign in with {email}.', { name: (name || '').split(' ')[0], link: appUrl(), email });
}

export function leadMessage(settings, lead, session) {
  const tpl = (settings.templates || []).find((t) => t.name === 'Prayer slot');
  return fillTpl(tpl ? tpl.text : 'Hi {name}, you are leading prayer on {date}, {time}.', {
    name: (lead.name || '').split(' ')[0], date: fmtDay(session.date), time: span(lead.start || session.start, lead.end || session.end), event: session.title
  });
}

/* ---------- members ---------- */
export const saveMember = (email, data) => patchDoc(P.member(email), { ...data, email: lower(email) });
export const removeMember = (email) => delDoc(P.member(email));

export { getDoc, range };
