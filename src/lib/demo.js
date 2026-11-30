// Demo mode: seeds sample data on this device so every screen can be tried before Firebase is connected.
import { getDoc, batch } from './db.js';
import { defaultSettings } from './defaults.js';
import { newProgramme, newTask, P } from './model.js';
import { uid, today, addDays, fromMin } from './util.js';

export const DEMO_PEOPLE = [
  { uid: 'demo-owner', email: 'owner@demo.local', displayName: 'Demo Owner', role: 'owner' },
  { uid: 'demo-tech', email: 'tech@demo.local', displayName: 'Tolu (Technical director)', role: 'director' },
  { uid: 'demo-music', email: 'music@demo.local', displayName: 'Ada (Music director)', role: 'director' },
  { uid: 'demo-lead', email: 'setman@demo.local', displayName: 'Setman', role: 'leadership' },
  { uid: 'demo-co', email: 'co@demo.local', displayName: 'Programmes director (co-owner)', role: 'coowner' }
];

export async function seedDemo() {
  if (await getDoc(P.boot)) return;
  const s = defaultSettings();
  const tech = s.teams.find((t) => t.name === 'Technical');
  const music = s.teams.find((t) => t.name === 'Music');
  tech.people = [{ id: uid(), title: 'Director', name: 'Tolu', phone: '08030000001', email: 'tech@demo.local' }];
  // a team with two assistants, and one with no assistant, so both shapes are always tried
  music.people = [
    { id: uid(), title: 'Director', name: 'Ada', phone: '08030000002', email: 'music@demo.local' },
    { id: uid(), title: 'Assistant', name: 'Bisi', phone: '08030000003', email: '' },
    { id: uid(), title: 'Assistant', name: 'Chidi', phone: '08030000004', email: '' }
  ];
  s.leadershipView = true;
  const t0 = today();
  const ops = [
    { op: 'set', path: P.boot, data: { owner: 'owner@demo.local', at: Date.now() } },
    { op: 'set', path: P.settings, data: s },
    { op: 'set', path: P.library, data: { procedures: {}, pinned: [] } },
    { op: 'set', path: P.member('owner@demo.local'), data: { email: 'owner@demo.local', name: 'Demo Owner', role: 'owner', teamIds: [], techLead: false, phone: '', active: true } },
    { op: 'set', path: P.member('tech@demo.local'), data: { email: 'tech@demo.local', name: 'Tolu', role: 'director', teamIds: [tech.id], techLead: true, phone: '08030000001', active: true } },
    { op: 'set', path: P.member('music@demo.local'), data: { email: 'music@demo.local', name: 'Ada', role: 'director', teamIds: [music.id], techLead: false, phone: '08030000002', active: true } },
    { op: 'set', path: P.member('setman@demo.local'), data: { email: 'setman@demo.local', name: 'Setman', role: 'leadership', teamIds: [], techLead: false, phone: '', active: true } },
    { op: 'set', path: P.member('co@demo.local'), data: { email: 'co@demo.local', name: 'Programmes director', role: 'coowner', teamIds: [], techLead: false, phone: '', active: true } }
  ];
  const series = s.types.find((t) => t.id === 'series');
  const a = newProgramme(s, { name: 'Foundational class for directors (sample)', typeId: series.id, start: addDays(t0, 3), end: addDays(t0, 9), status: 'prep', theme: 'Equipping the believer', lead: 'Programmes director', objective: 'A seven-day teaching session to equip every director.' });
  a.priv.series = Array.from({ length: 7 }, (_, i) => ({ id: uid(), date: addDays(t0, 3 + i), lead: '', reminder: false, topic: 'Day ' + (i + 1), headcount: '' }));
  a.priv.checklist[0].items.forEach((i) => (i.d = true));
  ops.push({ op: 'set', path: P.prog(a.id), data: a.main }, { op: 'set', path: P.priv(a.id), data: a.priv });
  // A sample event happening today, with a run order built around the current time so Live mode has something to show.
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const live = newProgramme(s, { name: 'Sola Scriptura (sample)', typeId: 'online-day', format: 'Online', start: t0, end: t0, status: 'approved', theme: 'The Word alone', lead: 'Programmes director' });
  live.main.runOrder = [
    { id: uid(), time: fromMin(nowMin - 45), item: 'Opening prayer', who: 'Ada' },
    { id: uid(), time: fromMin(nowMin - 20), item: 'Worship', who: 'Music team' },
    { id: uid(), time: fromMin(nowMin - 5), item: 'Teaching: the sufficiency of Scripture', who: 'Guest minister' },
    { id: uid(), time: fromMin(nowMin + 40), item: 'Discussion in breakout groups', who: 'Moderators' },
    { id: uid(), time: fromMin(nowMin + 70), item: 'Closing and announcements', who: 'Secretariat, Ada' }
  ];
  ops.push({ op: 'set', path: P.prog(live.id), data: live.main }, { op: 'set', path: P.priv(live.id), data: live.priv });
  const b = newProgramme(s, { name: 'Head Start (sample)', typeId: 'physical-day', format: 'Hybrid', start: (new Date().getFullYear() + 1) + '-01-17', status: 'approved', theme: 'Start the year right' });
  ops.push({ op: 'set', path: P.prog(b.id), data: b.main }, { op: 'set', path: P.priv(b.id), data: b.priv });
  const c = newProgramme(s, { name: 'Barracks (sample idea)', typeId: 'series', start: (new Date().getFullYear() + 1) + '-03-01', end: (new Date().getFullYear() + 1) + '-03-31', status: 'idea' });
  ops.push({ op: 'set', path: P.prog(c.id), data: c.main }, { op: 'set', path: P.priv(c.id), data: c.priv });
  const tk = (f) => ({ op: 'set', path: P.task(uid()), data: newTask({ programmeId: a.id, programmeName: a.main.name, programmeDate: a.main.start, ...f }) });
  ops.push(
    tk({ title: 'Confirm host and backup host for all 7 days', teamId: tech.id, assigneeEmail: 'tech@demo.local', assigneeName: 'Tolu', deadline: addDays(t0, 1), status: 'doing' }),
    tk({ title: 'Display slides for day 1 scriptures', teamId: tech.id, assigneeEmail: 'tech@demo.local', assigneeName: 'Tolu', deadline: addDays(t0, 2) }),
    tk({ title: 'Opening worship for day 1', teamId: music.id, assigneeEmail: 'music@demo.local', assigneeName: 'Ada', deadline: addDays(t0, -1), flag: { open: true, text: 'Need the run order to plan song length', by: 'music@demo.local', at: Date.now() } }),
    tk({ title: 'Send announcement to the directorate group', teamId: s.teams.find((t) => t.name === 'Secretariat').id, assigneeName: 'Secretariat director', deadline: addDays(t0, 0), status: 'done' })
  );
  for (let i = 0; i < 7; i++) {
    // Day 2 has a time nobody covers, so the rota shows a red gap; the other days have one lead each.
    const leads = i === 2
      ? [{ id: uid(), name: 'Sis. Joy', email: '', start: '05:00', end: '05:20' }, { id: uid(), name: 'Bro. Femi', email: '', start: '05:40', end: '06:00' }]
      : [{ id: uid(), name: i % 2 ? 'Ada' : 'Prayer team lead', email: i % 2 ? 'music@demo.local' : '', start: '05:00', end: '05:30' }];
    ops.push({ op: 'set', path: P.prayer(uid()), data: { date: addDays(t0, i), start: '05:00', end: i === 2 ? '06:00' : '05:30', title: 'Daily prayer', programmeId: '', host: i % 2 ? 'Tolu' : '', moderator: '', leads, headcount: '', note: '', createdAt: Date.now() } });
  }
  // Ada cannot lead on day 3, so the rota flags the clash.
  ops.push({ op: 'set', path: P.unav(uid()), data: { email: 'music@demo.local', name: 'Ada', date: addDays(t0, 3), note: 'Travelling', by: 'music@demo.local', createdAt: Date.now() } });
  await batch(ops);
}
