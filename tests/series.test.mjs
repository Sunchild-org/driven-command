// mergeSeries: an old Series days list moves into the plan without losing anything.
globalThis.location = { hash: '', search: '' }; globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {} };
const { mergeSeries } = await import('../src/lib/plan.js');
let bad = 0; const eq = (n, g, w) => { const ok = JSON.stringify(g) === JSON.stringify(w); if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : ` :: got ${JSON.stringify(g)} want ${JSON.stringify(w)}`)); };
const prog = { name: 'Barracks', start: '2026-12-01', end: '2026-12-03', runOrder: [] };
const priv = { attendance: [], series: [
  { date: '2026-12-01', topic: 'John 3', lead: 'Ada', quiz: 'Who came at night?', reminder: true, headcount: '40' },
  { date: '2026-12-02', topic: '', lead: '', quiz: '', reminder: false, headcount: '' } ] };
const r = mergeSeries(prog, priv);
const sid = r.prog.runOrder[0].id;
eq('a daily session is created when the plan is empty', r.prog.runOrder.length, 1);
eq('topic becomes the day title', r.prog.dayTitles['2026-12-01'], 'John 3');
eq('lead becomes the leader of the daily session', r.prog.leaders['2026-12-01'][sid], 'Ada');
eq('questions and reminder move to the day notes', r.prog.dayInfo['2026-12-01'], { questions: 'Who came at night?', reminded: true });
eq('headcount becomes an attendance record', r.attendance.map((a) => [a.date, a.total]), [['2026-12-01', '40']]);
eq('empty days add nothing', r.prog.leaders['2026-12-02'], undefined);
// running it twice does not duplicate attendance
const again = mergeSeries({ ...prog, ...r.prog }, { ...priv, attendance: r.attendance });
eq('merging twice keeps one attendance record', again.attendance.length, 1);
process.exit(bad ? 1 : 0);
