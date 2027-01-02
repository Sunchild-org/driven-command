import { parseByDate, parseList, moveLeads } from '../src/lib/rota.js';
let seed = +process.argv[2] || 1; const R = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648; const pick = (a) => a[Math.floor(R() * a.length)];
const M = ['Jan','January','jan','JAN'], N = ['Ada Obi','Ben Eze','Sis. Joy Ade','Pastor Tunde','Bro Femi','Kelechi','Ma Bola','Dr. Kay Okoro','Oluwaṣeun','Chidi Nna-Emeka',"O'Brien Uche",'Bisi'];
const W = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const pad = (n) => String(n).padStart(2, '0'); const ord = (n) => n + (n > 3 && n < 21 ? 'th' : ['th','st','nd','rd'][n % 10] || 'th');
const h12 = (h) => (h % 12 || 12);
const tm = { a: (x, y) => `${pad(x)}:00-${pad(y)}:00`, b: (x, y) => `${pad(x)}.00 - ${pad(y)}.00`, c: (x, y) => `${h12(x)}pm-${h12(y)}pm`, d: (x, y) => `${h12(x)}-${h12(y)}pm`, e: (x, y) => `${h12(x)}:00pm to ${h12(y)}:00pm`, f: (x, y) => `${pad(x)}:00–${pad(y)}:00` };
let good = 0, asked = 0, wrong = [], nul = 0; const T = 6000;
for (let k = 0; k < T; k++) {
  const n = 1 + Math.floor(R() * 8), days = [...Array(30)].map((_, i) => i + 1).sort(() => R() - .5).slice(0, n).sort((a, b) => a - b);
  const df = pick(['1 Jan','1st Jan','Jan 1','Fri 1 Jan','Friday, 1st January','2027-01-01','01/01/2027','1.','head','Friday 1st January 2027']), timed = R() < .5, tk = pick(Object.keys(tm)), before = R() < .6, bold = R() < .15, bullet = R() < .15, sep = pick([' ', ' - ', ': ', ' – ']);
  const truth = [], lines = []; if (R() < .3) lines.push(pick(['PRAYER ROTA JANUARY', '*30 days of prayer*', 'Good evening all, please see the schedule below']));
  for (const d of days) {
    const wd = W[new Date(2027, 0, d).getDay()], m = pick(M);
    const date = df === '1 Jan' ? `${d} ${m}` : df === '1st Jan' ? `${ord(d)} ${m}` : df === 'Jan 1' ? `${m} ${d}` : df === 'Fri 1 Jan' ? `${wd.slice(0, 3)} ${d} ${m}` : df === 'Friday, 1st January' ? `${wd}, ${ord(d)} January` : df === '2027-01-01' ? `2027-01-${pad(d)}` : df === '01/01/2027' ? `${pad(d)}/01/2027` : df === '1.' ? `${d}.` : `${wd} ${ord(d)} January 2027`;
    const leads = []; const c = timed ? pick([1, 2, 3]) : pick([1, 1, 2]); const cuts = timed ? (c === 1 ? [17, 23] : c === 2 ? [17, 20, 23] : [17, 19, 21, 23]) : [];
    const ns = [...N].sort(() => R() - .5).slice(0, c);
    ns.forEach((x, i) => leads.push({ name: x, start: timed ? pad(cuts[i]) + ':00' : '', end: timed ? pad(cuts[i + 1]) + ':00' : '' }));
    const slot = (l, i) => timed ? (before ? `${tm[tk](cuts[i], cuts[i + 1])} ${l.name}` : `${l.name} ${tm[tk](cuts[i], cuts[i + 1])}`) : l.name;
    truth.push({ date: `2027-01-${pad(d)}`, leads });
    const wrap = (s) => (bullet ? pick(['• ', '- ', '* ']) : '') + (bold ? s.replace(date, `*${date}*`) : s);
    if (df === 'head') { lines.push(wrap(date)); leads.forEach((l, i) => lines.push(slot(l, i))); if (R() < .4) lines.push(''); }
    else lines.push(wrap(date + (df === '1.' ? ' ' : sep) + leads.map(slot).join(pick([', ', timed ? ', ' : ' & ']))));
  }
  const text = lines.join('\n'); const r = parseByDate(text, '2027-01-01', '2027-01-30', { start: '17:00', end: '23:00' });
  if (!r) { nul++; const l = parseList(text, { start: '17:00', end: '23:00' }); if (l.unread.length) asked++; else wrong.push(['read as a plain list', text]); continue; }
  if (r.unread.length || r.unmatched.length) { asked++; continue; }
  const sq = (x) => JSON.stringify(x.map((q) => [q.date, q.leads.map((l) => [l.name, l.start || '', l.end || ''])]));
  if (sq(r.rows) === sq(truth)) good++; else wrong.push([sq(r.rows) + '\n   want ' + sq(truth), text]);
}
console.log(`schedules ${T}: right ${good}, asked to correct ${asked}, WRONG ${wrong.length}`); wrong.slice(0, 5).forEach((w) => console.log('----\n' + w[1] + '\n=> ' + w[0]));
/* broken lines must never vanish */
let silent = 0; const junk = ['Ada', '32 Jan Ada', '??', 'TBC', '1 Feb Ada', 'Sat 1 Jan Ada', '17:00-19:00', '5 Jan', 'Ada and', '4 Jan 25:00-26:00 Ada'];
for (const j of junk) { const r = parseByDate('1 Jan Ada Obi\n2 Jan Ben Eze\n' + j + '\n3 Jan Bisi', '2027-01-01', '2027-01-30', { start: '17:00', end: '23:00' }); const seen = r && (r.unread.length || r.unmatched.length || r.titles.length || r.rows.flatMap((x) => x.leads).length > 3); if (!seen) { silent++; console.log('SILENT', j, JSON.stringify(r)); } else console.log('  "' + j + '" ->', r.unread.length ? 'red: ' + r.unread[0].why : r.unmatched.length ? 'left out, shown' : r.titles.length ? 'shown as Not used' : 'read as ' + JSON.stringify(r.rows.map((x) => x.names))); }
/* time changes: slots always inside, never zero */
let bad = 0; const toM = (s) => +s.slice(0, 2) * 60 + +s.slice(3); const f = (m) => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
for (let k = 0; k < 20000; k++) { const a = 60 * Math.floor(R() * 24), len = 30 * (1 + Math.floor(R() * 16)), c = 1 + Math.floor(R() * 4); const pts = [0, ...[...Array(c - 1)].map(() => 15 * Math.floor(R() * len / 15)), len].sort((x, y) => x - y); const leads = pts.slice(1).map((p, i) => ({ id: i, name: 'n' + i, start: f(a + pts[i]), end: f(a + p) })).filter((l) => l.start !== l.end); if (!leads.length) continue;
  const na = (a + 30 * (Math.floor(R() * 9) - 4) + 1440) % 1440, nl = 30 * (1 + Math.floor(R() * 16)); const out = moveLeads({ start: f(a), end: f(a + len), leads }, f(na), f(na + nl));
  if (out.length !== leads.length) { bad++; continue; } for (const l of out) { if (!l.start && !l.end) continue; const s = (toM(l.start) - na + 1440) % 1440, e = (toM(l.end) - na + 1440) % 1440 || 1440; if (l.start === l.end || s >= nl || e > nl || e <= s) { bad++; if (bad < 4) console.log('BAD MOVE', f(a), f(a + len), JSON.stringify(leads.map((x) => x.start + '-' + x.end)), '->', f(na), f(na + nl), JSON.stringify(out.map((x) => x.start + '-' + x.end))); break; } } }
console.log('time changes 20000, slots outside or empty:', bad);
