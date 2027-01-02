/*
  Runs two versions of the robot through the same days and compares every alert: who, what and when.
  node tests/robot-compare.mjs old.gs new.gs [last day of January]
*/
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { doc } from './robot-harness.mjs';

const [, , oldFile, newFile, lastDay = '8'] = process.argv;

if (process.argv[2] === '--run') {
  const { makeRobot } = await import('./robot-harness.mjs');
  const at = (d, h, m = 0) => new Date(2027, 0, d, h, m).getTime();
  const made = at(1, 13);
  const schedule = JSON.parse(readFileSync(new URL('./january-schedule.json', import.meta.url)));
  const sessions = Array.isArray(schedule) ? schedule : schedule.sessions || schedule.rows;
  const names = [...new Set(sessions.flatMap((s) => s.leads.map((l) => l.name)))];
  const emailOf = (n) => n.toLowerCase().replace(/[^a-z]/g, '') + '@x.com';
  const people = [{ name: 'Owner One', email: 'owner@x.com', role: 'owner' }, ...names.map((name) => ({ name, email: emailOf(name), role: 'director' }))];
  const session = (s, i, now = made) => ({ date: s.date, start: s.start, end: s.end, title: s.title || 'Prayer', host: s.host || '', moderator: '', programmeId: '', covers: s.covers || {}, note: '', createdAt: made, updatedAt: now,
    leads: s.leads.map((l, k) => ({ id: 's' + i + k, name: l.name, email: emailOf(l.name), start: l.start || s.start, end: l.end || s.end })) });
  const db = {
    settings: { teams: [] }, tasks: [], confirmations: [], unavailable: [], programmes: [],
    members: people.map((m) => doc('members', m.email, { active: true, teamIds: [], ...m })),
    pushTokens: people.map((m) => doc('pushTokens', 'dev-' + m.email, { email: m.email, name: m.name, token: m.email, at: made, seen: made, testAt: 0 })),
    prayers: sessions.map((s, i) => doc('prayers', 'p' + i, session(s, i)))
  };
  const r = makeRobot(db, at(1, 14));
  const answer = (s, i, k, status, now) => db.confirmations.push(doc('confirmations', 'c' + i + k + now, { email: emailOf(s.leads[k].name), name: s.leads[k].name, progId: 'x', date: s.date, itemId: 'p' + i + 'is' + i + k, item: 'Prayer', status, at: now }));
  /* things people do, at set times: say ready, say they cannot, change a time, send a test, add and finish a task */
  const events = [];
  const on = (day, hour, minute, run) => events.push({ at: at(day, hour, minute), run });
  sessions.forEach((s, i) => {
    const day = +s.date.slice(8);
    if (i % 3 === 0) on(day, 9, i % 50, (now) => answer(s, i, 0, 'ready', now));
    if (i % 11 === 5) on(day, 12, i % 50, (now) => answer(s, i, 0, 'cant', now));
    if (i % 17 === 4) on(day, 10, i % 50, (now) => { const x = { ...s, title: 'Moved prayer' }; db.prayers[i] = doc('prayers', 'p' + i, session(x, i, now)); });
  });
  for (let d = 2; d < 30; d++) {
    on(d, 11, 7, (now) => { db.pushTokens[0] = doc('pushTokens', 'dev-owner@x.com', { email: 'owner@x.com', name: 'Owner One', token: 'owner@x.com', at: now, seen: now, testAt: now }); });
    on(d, 15, 21, (now) => db.tasks.push(doc('tasks', 'k' + d, { title: 'Task ' + d, status: 'todo', assigneeEmail: people[1 + (d % 20)].email, assigneeName: people[1 + (d % 20)].name, deadline: '2027-01-' + String(d + 1).padStart(2, '0'), createdAt: now, updatedAt: now, createdBy: 'owner@x.com' })));
  }
  const waiting = events.sort((a, b) => a.at - b.at);
  /* what each run costs, from the times measured on the real robot on 1 January */
  let cost = 0, costly = 0, day = '', perDay = {};
  const wake = r.wake;
  r.wake = () => {
    const before = { ...r.count };
    wake();
    const c = Object.fromEntries(Object.keys(before).map((k) => [k, r.count[k] - before[k]]));
    const d = new Date(r.clock.now).getDate();
    const o = perDay[d] = perDay[d] || { full: 0, looks: 0, calendarReads: 0, invites: 0, reads: 0, wakes: 0 };
    o.wakes++; o.full += c.fullRuns > 0; o.looks += c.looks > 0; o.calendarReads += c.calendarReads; o.invites += c.events; o.reads += c.reads;
  };
  r.runTo(at(+process.argv[4], 23, 59), (now) => { while (waiting.length && waiting[0].at <= now) waiting.shift().run(now); });
  console.log(JSON.stringify({ sent: r.sent.map(({ at, token, title, body }) => ({ at, token, title, body })), failed: r.failed || '', perDay, mail: r.mail.length, wakeEvery: r.wakeEvery,
    calendar: r.calendar.map((e) => [e.getTag('dckey'), e.getTitle(), +e.getStartTime()].join('|')).sort() }));
} else {
  const run = (file) => JSON.parse(execFileSync('node', [process.argv[1], '--run', 'x', lastDay], { env: { ...process.env, ROBOT: file, TZ: 'Africa/Lagos' }, maxBuffer: 1e9 }));
  const before = run(oldFile), after = run(newFile);
  const key = (a) => a.token + ' | ' + a.title + ' | ' + a.body;
  const list = (sent) => { const m = new Map(); sent.forEach((a) => m.set(key(a), [...(m.get(key(a)) || []), a.at])); return m; };
  const A = list(before.sent), B = list(after.sent);
  const T = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const gaps = [];
  let missing = 0, extra = 0;
  const say = [];
  A.forEach((times, k) => { const b = B.get(k) || []; times.forEach((t, i) => { if (b[i] == null) { missing++; say.push('only in the old: ' + T(t) + ' ' + k.replace(/\n/g, ' / ')); } else gaps.push([(b[i] - t) / 60e3, t, k]); }); });
  B.forEach((times, k) => { const a = A.get(k) || []; times.slice(a.length).forEach((t) => { extra++; say.push('only in the new: ' + T(t) + ' ' + k.replace(/\n/g, ' / ')); }); });
  const late = gaps.filter(([g]) => Math.abs(g) >= 1).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
  console.log('alerts: old ' + before.sent.length + ', new ' + after.sent.length + ' · only old ' + missing + ', only new ' + extra + ' · same minute ' + (gaps.length - late.length) + ', moved ' + late.length);
  say.slice(0, +process.env.SHOW || 12).forEach((x) => console.log('  ' + x.slice(0, 230)));
  late.slice(0, 12).forEach(([g, t, k]) => console.log('  moved ' + g + ' min: ' + T(t) + ' ' + k.slice(0, 150).replace(/\n/g, ' / ')));
  console.log('calendar the same at the end: ' + (JSON.stringify(before.calendar) === JSON.stringify(after.calendar)) + ' (' + after.calendar.length + ' invites) · failed: ' + (before.failed || 'never') + ' / ' + (after.failed || 'never'));
  console.log('day   old: full looks calReads reads   new: full looks calReads reads');
  Object.keys(before.perDay).forEach((d) => { const o = before.perDay[d], n = after.perDay[d]; console.log(d.padStart(3), ' ', o.full, o.looks, o.calendarReads, o.reads, '  |  ', n.full, n.looks, n.calendarReads, n.reads, ' invites', n.invites); });
  process.exit(missing + extra ? 1 : 0);
}
