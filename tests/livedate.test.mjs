// liveDate: after midnight, stay on yesterday only if yesterday's own run order is still going.
globalThis.location = { hash: '', search: '' }; globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {} };
const { liveDate } = await import('../src/lib/plan.js');
const at = (d, h, m) => new Date(2026, 10, d, h, m);   // 2026-11-d
let bad = 0; const eq = (name, got, want) => { const ok = got === want; if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ` :: got ${got} want ${want}`)); };
const it = (time, end) => ({ id: time, time, end, item: 'x', who: '' });
// night programme on 29 Nov, last item 23:30 to 00:45
const night = { start: '2026-11-29', end: '2026-11-29', runOrder: [it('21:00', '22:00'), it('23:30', '00:45')] };
eq('night programme at 00:30 stays on the 29th', liveDate(night, null, at(30, 0, 30)), '2026-11-29');
eq('night programme at 00:40 (last item still running) stays', liveDate(night, null, at(30, 0, 40)), '2026-11-29');
eq('night programme at 01:00 (15 minutes over) is still the 29th', liveDate(night, null, at(30, 1, 0)), '2026-11-29');
eq('night programme at 01:16 (finished half an hour ago) is the 30th', liveDate(night, null, at(30, 1, 16)), '2026-11-30');
// several-day event that always ends before midnight: midnight starts a new day
const multi = { start: '2026-11-28', end: '2026-11-30', runOrder: [it('21:00', '22:00'), it('22:00', '23:00')] };
eq('multi-day at 00:23 is the new day', liveDate(multi, null, at(30, 0, 23)), '2026-11-30');
// several-day event whose evening runs past midnight, yesterday not ended
const multiLate = { start: '2026-11-28', end: '2026-11-30', runOrder: [it('21:00', '22:00'), it('23:00', '01:00')] };
eq('multi-day with a late night is still yesterday at 00:30', liveDate(multiLate, null, at(30, 0, 30)), '2026-11-29');
// owner tapped End programme: half an hour to undo it, then the next day is the new day
const ended = { live: { date: '2026-11-29', ended: '00:20', started: {} } };
eq('ended programme at 00:30 can still be undone', liveDate(night, ended, at(30, 0, 30)), '2026-11-29');
eq('ended programme at 00:51 is the new day', liveDate(night, ended, at(30, 0, 51)), '2026-11-30');
// an event with no run order never holds yesterday
eq('no run order is the new day', liveDate({ start: '2026-11-29', end: '2026-11-29' }, null, at(30, 0, 30)), '2026-11-30');
// pushed past midnight in "Adjust today", or running late: the owner and the directors both stay on last night
const eve = { start: '2026-11-29', end: '2026-11-29', runOrder: [it('21:00', '22:00'), it('22:00', '23:30')] };
const pushed = { date: '2026-11-29', started: { '21:00': '21:05' }, items: [it('21:00', '22:00'), { ...it('22:00', '23:30'), time: '23:15', end: '00:15' }] };
eq('pushed past midnight: the owner at 00:05', liveDate(eve, { live: pushed }, at(30, 0, 5)), '2026-11-29');
eq('pushed past midnight: a director at 00:05', liveDate({ ...eve, board: { ...pushed, adjusted: true } }, null, at(30, 0, 5)), '2026-11-29');
eq('kept live until 1 am', liveDate(eve, { live: { ...pushed, items: null, keepUntil: 1500 } }, at(30, 0, 50)), '2026-11-29');
// typed out of order: the plan still runs in time order, and nothing lands a day late
const { inOrder } = await import('../src/lib/plan.js');
const order = (...t) => inOrder(t.map((x) => ({ id: x, time: x }))).map((x) => x.time).join(' ');
eq('an item added at the bottom goes to its time', order('17:00', '18:00', '20:00', '17:30'), '17:00 17:30 18:00 20:00');
eq('after midnight stays last', order('21:00', '23:30', '00:30'), '21:00 23:30 00:30');
eq('an evening item added below one after midnight', order('21:00', '00:30', '22:00'), '21:00 22:00 00:30');
eq('an item with no time stays after the one above it', inOrder([it('17:00'), { id: 'n', time: '' }, it('20:00'), it('18:00')]).map((x) => x.id).join(' '), '17:00 n 18:00 20:00');
process.exit(bad ? 1 : 0);
