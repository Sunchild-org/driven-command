// Cleans a Google Meet attendance file (the attendance-recorder extension or the Meet report from Technical).
// Only totals are kept afterwards; names are used during cleaning and then thrown away.

export function parseCSV(text) {
  text = String(text || '').replace(/^﻿/, '');
  const first = text.split(/\r?\n/).find((l) => l.trim()) || '';
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x));
}

export async function readFile(file) {
  const name = (file.name || '').toLowerCase();
  if (/\.(xlsx|xls|ods)$/.test(name)) {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' }).map((r) => r.map((x) => String(x).trim())).filter((r) => r.some((x) => x));
  }
  return parseCSV(await file.text());
}

const H = {
  name: /^(full\s*)?name$|participant|attendee|display\s*name|^name\b/i,
  first: /first\s*name/i,
  last: /last\s*name|surname/i,
  email: /e-?mail/i,
  join: /join|first\s*seen|arriv|^start|time\s*joined|entered/i,
  leave: /leave|left|last\s*seen|exit|^end|time\s*left/i,
  dur: /duration|time\s*in\s*call|attended|total\s*time|minutes|time\s*spent/i
};

/** Find the header row and the columns we need. */
export function detect(rows) {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const h = rows[r];
    const find = (re, not) => h.findIndex((x, i) => re.test(x) && !(not || []).includes(i));
    let first = find(H.first), last = find(H.last);
    let name = find(H.name, [first, last]);
    if (name < 0 && first < 0) continue;
    const email = find(H.email);
    const dur = find(H.dur);
    const join = find(H.join, [dur]);
    const leave = find(H.leave, [dur, join]);
    return { header: r, name, first, last, email, join, leave, dur, cols: h };
  }
  return null;
}

/** "1 hr 5 min", "1h 5m", "01:05:00", "65", "65 mins", "45 min 10 sec" -> minutes */
export function parseDuration(s) {
  s = String(s || '').trim().toLowerCase();
  if (!s) return null;
  let m = /^(\d+):(\d{1,2}):(\d{1,2})$/.exec(s);
  if (m) return +m[1] * 60 + +m[2] + +m[3] / 60;
  m = /^(\d+):(\d{1,2})$/.exec(s);
  if (m) return +m[1] * 60 + +m[2];
  const h = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/.exec(s), mi = /(\d+(?:\.\d+)?)\s*(m|min|mins|minute|minutes)\b/.exec(s), se = /(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds)\b/.exec(s);
  if (h || mi || se) return (h ? +h[1] * 60 : 0) + (mi ? +mi[1] : 0) + (se ? +se[1] / 60 : 0);
  if (/^\d+(\.\d+)?$/.test(s)) return +s;
  return null;
}

/** Time of day or full date-time -> { abs: ms or null, mod: minute of day or null } */
export function parseTime(s) {
  s = String(s || '').trim();
  if (!s) return null;
  const m = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i.exec(s);
  let mod = null;
  if (m) {
    let h = +m[1];
    const ap = (m[4] || '').toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    mod = h * 60 + +m[2] + (m[3] ? +m[3] / 60 : 0);
  }
  const hasDate = /\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|[a-z]{3,}\s+\d{1,2}/i.test(s);
  const abs = hasDate ? Date.parse(s.replace(/(\d{4}-\d{2}-\d{2}) /, '$1T')) : NaN;
  return { abs: isFinite(abs) ? abs : null, mod };
}

export const normName = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Merge repeat joins into one person each, and suggest likely duplicates. */
export function clean(rows, map) {
  const people = new Map();
  for (const r of rows.slice(map.header + 1)) {
    let name = map.name >= 0 ? r[map.name] : [r[map.first], r[map.last]].filter(Boolean).join(' ');
    if (map.first >= 0 && map.last >= 0 && map.name < 0) name = [r[map.first], r[map.last]].filter(Boolean).join(' ');
    const email = map.email >= 0 ? String(r[map.email] || '').toLowerCase() : '';
    const key = email || normName(name);
    if (!key || /^(total|summary|meeting|date|organi[sz]er)/i.test(name || '')) continue;
    let dur = map.dur >= 0 ? parseDuration(r[map.dur]) : null;
    const j = map.join >= 0 ? parseTime(r[map.join]) : null;
    const l = map.leave >= 0 ? parseTime(r[map.leave]) : null;
    if (dur == null && j && l) {
      if (j.abs != null && l.abs != null) dur = (l.abs - j.abs) / 60000;
      else if (j.mod != null && l.mod != null) { let d = l.mod - j.mod; if (d < 0) d += 1440; dur = d; }
    }
    const p = people.get(key) || { key, name: name || email, norm: normName(name), email, minutes: 0, joins: 0, iv: [] };
    p.joins++;
    p.minutes += dur || 0;
    if (j && l) p.iv.push([j.abs != null ? j.abs / 60000 : j.mod, l.abs != null ? l.abs / 60000 : l.mod]);
    people.set(key, p);
  }
  const list = [...people.values()];
  // likely duplicates
  const dupes = [];
  for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
    const a = list[i].norm, b = list[k].norm;
    if (!a || !b) continue;
    const ta = a.split(' '), tb = b.split(' ');
    const sa = new Set(ta), sb = new Set(tb);
    const same = ta.length === tb.length && ta.every((x) => sb.has(x));
    const sub = (ta.length < tb.length ? ta.every((x) => sb.has(x)) : tb.length < ta.length && tb.every((x) => sa.has(x))) && Math.min(ta.length, tb.length) >= 1 && [...sa].some((x) => sb.has(x) && x.length >= 3);
    const close = a.length >= 5 && a[0] === b[0] && lev(a, b) <= 2;
    if (same || sub || close) dupes.push({ a: list[i].key, b: list[k].key, why: same ? 'same words' : sub ? 'one name inside the other' : 'nearly the same spelling', merge: same || close });
    if (dupes.length > 200) break;
  }
  return { list, dupes };
}

/** Apply the confirmed merges, the minimum time, and work out the totals. */
export function summarise(cleaned, mergePairs, minMinutes) {
  const parent = new Map(cleaned.list.map((p) => [p.key, p.key]));
  const find = (k) => { while (parent.get(k) !== k) k = parent.get(k); return k; };
  mergePairs.forEach(({ a, b }) => { const x = find(a), y = find(b); if (x !== y) parent.set(y, x); });
  const groups = new Map();
  cleaned.list.forEach((p) => {
    const r = find(p.key);
    const g = groups.get(r) || { name: p.name, minutes: 0, joins: 0, iv: [] };
    g.minutes += p.minutes; g.joins += p.joins; g.iv.push(...p.iv);
    groups.set(r, g);
  });
  const all = [...groups.values()];
  const present = all.filter((g) => g.minutes >= (minMinutes || 0) || (g.minutes === 0 && !all.some((x) => x.minutes > 0)));
  // peak concurrent people, if times are available
  const ev = [];
  all.forEach((g) => g.iv.forEach(([s, e]) => { if (s != null && e != null) { let e2 = e < s ? e + 1440 : e; ev.push([s, 1], [e2, -1]); } }));
  ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let cur = 0, peak = 0;
  ev.forEach(([, d]) => { cur += d; if (cur > peak) peak = cur; });
  const mins = present.map((g) => g.minutes).filter((x) => x > 0).sort((a, b) => a - b);
  return {
    total: present.length,
    entries: cleaned.list.reduce((a, p) => a + p.joins, 0),
    people: all.length,
    belowMin: all.length - present.length,
    peak: peak || null,
    medianMinutes: mins.length ? Math.round(mins[Math.floor(mins.length / 2)]) : null
  };
}
