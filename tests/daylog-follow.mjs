globalThis.location = { hash: '', search: '' }; globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {} };
const { followPlan } = await import('../src/lib/plan.js');
let bad = 0; const eq = (n, g, w) => { const ok = JSON.stringify(g) === JSON.stringify(w); if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ` :: got ${JSON.stringify(g)} want ${JSON.stringify(w)}`)); };
const D = '2026-12-01';
// the day log was made from the usual day; later a special day replaces it
const days = [{ id: 'd', date: D, label: 'Day 1', sessions: [
  { id: 's1', pid: 'u1', title: 'Word session', who: '', ps: '21:00', pe: '22:00', as: '', ae: '', note: '' },
  { id: 's2', pid: 'u2', title: 'Prayer', who: '', ps: '22:00', pe: '23:00', as: '', ae: '', note: '' }] }];
const special = [{ id: 'x1', time: '18:00', end: '24:00', item: 'Prayerthon', who: 'Ada' }];
const r = followPlan(days, D, special)[0].sessions;
eq('usual sessions with no real times are replaced by the special day', r.map((s) => s.title), ['Prayerthon']);
eq('planned times follow the plan', [r[0].ps, r[0].pe], ['18:00', '24:00']);
// real times are never thrown away
const started = [{ id: 'd', date: D, label: 'Day 1', sessions: [{ id: 's1', pid: 'u1', title: 'Word session', who: '', ps: '21:00', pe: '22:00', as: '21:05', ae: '', note: '' }] }];
eq('a session that already ran is kept', followPlan(started, D, special)[0].sessions.map((s) => s.title), ['Prayerthon', 'Word session']);
// a time change in the plan updates the planned time
const moved = [{ id: 'u1', time: '20:30', end: '21:30', item: 'Word session', who: '' }, { id: 'u2', time: '22:00', end: '23:00', item: 'Prayer', who: '' }];
eq('re-timed plan updates the log', followPlan(days, D, moved)[0].sessions.map((s) => s.ps), ['20:30', '22:00']);
// a 24-hour special day starting at midnight keeps midnight first
const full = [{ id: 'a', time: '00:00', end: '06:00', item: 'Night watch', who: '' }, { id: 'b', time: '06:00', end: '12:00', item: 'Morning', who: '' }, { id: 'c', time: '12:00', end: '24:00', item: 'Afternoon', who: '' }];
eq('a day that starts at 00:00 starts there', followPlan([], D, full)[0].sessions.map((s) => s.title), ['Night watch', 'Morning', 'Afternoon']);
const late = [{ id: 'a', time: '21:00', end: '23:00', item: 'Word', who: '' }, { id: 'b', time: '00:30', end: '01:30', item: 'Late prayer', who: '' }];
eq('an evening day that runs past midnight keeps the late session last', followPlan([], D, late)[0].sessions.map((s) => s.title), ['Word', 'Late prayer']);
process.exit(bad ? 1 : 0);
