/* Prayer rota helpers. Pure (no database), so they can be tested. */
import { addDays, parseDate, clean, lower, splitNames, toMin, fromMin } from './util.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthNo = (w) => MONTHS.indexOf(lower(w).slice(0, 3)) + 1;
const WEEKDAY = /^(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\b[\s.,:)\-–—]*/i;

/* ---------- reading a date at the start of a line ---------- */
const ISO = /^(\d{4})-(\d{2})-(\d{2})\b/;
const SLASHED = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\d/])/; // day first: 02/01 is 2 January
const DAY_MONTH = new RegExp('^(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?(' + MONTH + ')\\b\\.?(?:,?\\s+(\\d{4})\\b)?', 'i');
const MONTH_DAY = new RegExp('^(' + MONTH + ')\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?![:.]\\d)(?:,?\\s+(\\d{4})\\b)?', 'i');
const DAY_ONLY = /^(\d{1,2})(?:(?:st|nd|rd|th)\b[.):,]?|[.):](?!\d)|(?=\s|$))(?!\s*(?:am|pm)\b)/i; // "1." "1st" "1 ", but not "5:30" or "5 pm"
const DAY_N = /^day\s*(\d{1,2})\b[\s.,:)\-–—]*/i; // "Day 1" is the first day of the run

/** The date a line starts with: { day, month, year, rest }, or null. */
function readDate(line) {
  let m;
  if ((m = ISO.exec(line))) return { year: +m[1], month: +m[2], day: +m[3], rest: line.slice(m[0].length) };
  if ((m = SLASHED.exec(line))) return { year: m[3] ? +('20' + m[3]).slice(-4) : 0, month: +m[2], day: +m[1], rest: line.slice(m[0].length) };
  if ((m = DAY_MONTH.exec(line))) return { year: +m[3] || 0, month: monthNo(m[2]), day: +m[1], rest: line.slice(m[0].length) };
  if ((m = MONTH_DAY.exec(line))) return { year: +m[3] || 0, month: monthNo(m[1]), day: +m[2], rest: line.slice(m[0].length) };
  if ((m = DAY_ONLY.exec(line))) return { year: 0, month: 0, day: +m[1], rest: line.slice(m[0].length) };
  return null;
}

/* ---------- reading times beside a name ---------- */
const CLOCK = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?';
const TIME_RANGE = new RegExp('(?:\\bfrom\\s+)?\\b' + CLOCK + '\\s*(?:-|–|—|\\bto\\b)\\s*' + CLOCK + '(?![\\d:])', 'i');
const TIME_ONE = new RegExp('(?:\\bat\\s+)?\\b(?:(\\d{1,2})[:.](\\d{2})\\s*(am|pm)?|(\\d{1,2})\\s*(am|pm))\\b', 'i');

const toMins = (h, mm, half) => {
  const pm = /pm/i.test(half || ''), am = /am/i.test(half || '');
  return ((pm && +h < 12 ? +h + 12 : am && +h === 12 ? 0 : +h) * 60) + (+mm || 0);
};

/** Times and names of one part, such as "17:00-19:00 Nifemi" or "Julius 7-11pm". Minutes of the day, or null when there is no time. */
function readSlot(text) {
  let m = TIME_RANGE.exec(text);
  if (m && (m[2] || m[3] || m[5] || m[6])) {
    let start = toMins(m[1], m[2], m[3] || m[6]);
    const end = toMins(m[4], m[5], m[6] || (m[3] && +m[4] >= +m[1] ? m[3] : ''));
    if (!m[3] && m[6] && start > end) start = toMins(m[1], m[2], ''); // "11-1pm" starts in the morning
    return { start, end, half: !!(m[3] || m[6]), rest: text.replace(m[0], ' ') };
  }
  m = TIME_ONE.exec(text);
  if (m) return { start: toMins(m[1] || m[4], m[2], m[3] || m[5]), end: null, half: !!(m[3] || m[5]), rest: text.replace(m[0], ' ') };
  return { start: null, end: null, half: false, rest: text };
}

const trimName = (s) => clean(s.replace(/[()[\]]/g, ' ').replace(/^[\s:,.\-–—]+|[\s:,\-–—]+$/g, ''));

/**
 * The leads written after a date: [{ name, start, end }], or null when they cannot be read.
 * `within` is the session's own start and end. "5:00" in an evening session is taken as 5 pm,
 * and a time that does not fall inside the session is refused instead of guessed.
 */
function readLeads(text, within) {
  const from = within ? toMin(within.start) : null, to = within ? toMin(within.end) : null;
  const length = from != null && to != null ? ((to - from + 1440) % 1440) || 1440 : null;
  const offset = (m) => (m - from + 1440) % 1440;
  const place = (m, half) => {
    if (length == null || offset(m) <= length) return m;
    return !half && offset(m + 720) <= length ? m + 720 : null;
  };
  const out = [];
  for (const part of text.split(/[,;|]/)) {
    if (!clean(part)) continue;
    const slot = readSlot(part);
    const names = splitNames(slot.rest).map(trimName).filter(Boolean);
    if (!names.length || names.some((n) => /^\d{1,2}(?:[:.]\d{2})?(?:\s|$)/.test(n) || !/\p{L}/u.test(n))) return null;
    const start = slot.start == null ? null : place(slot.start, slot.half);
    const end = slot.end == null ? null : place(slot.end, slot.half);
    if ((slot.start != null && start == null) || (slot.end != null && end == null)) return null;
    if (length != null && start != null && end != null && offset(end) <= offset(start) && end !== from) return null;
    names.forEach((name) => out.push({ name, start: start == null ? '' : fromMin(start), end: end == null ? '' : fromMin(end) }));
  }
  /* "17:00 Ada, 19:00 Ben": Ada's time ends when Ben's starts, and the last one ends with the session */
  out.forEach((l, i) => {
    if (!l.start || l.end) return;
    const next = out.slice(i + 1).find((x) => x.start && x.start !== l.start);
    l.end = next ? next.start : (within && within.end) || '';
  });
  return out.length ? out : null;
}

/* ---------- the whole pasted schedule ---------- */
/* WhatsApp's *bold* and _italic_ marks, and bullets or emoji in front of a line */
const tidyLine = (l) => l.replace(/[*_~`]/g, '').replace(/^[^\p{L}\p{N}]+/u, '').trim();
const TITLE_ALWAYS = new RegExp('^(?:week\\b.*|\\d+\\s*days?\\s+of\\b.*|' + MONTH + '\\.?(?:\\s+\\d{4})?)$', 'i');
const TITLE_UNDATED = /\b(?:rota|roster|schedule|time\s?table|prayers?|fasting|leads|leaders)\b/i;

/**
 * Read a schedule written by date:
 *   "1. Nifemi"  "1 Jan Nifemi"  "Jan 1 - Nifemi"  "Fri 1st: Nifemi"  "01/01 Nifemi"  "Day 1: Nifemi"
 *   "1 Jan 17:00-19:00 Nifemi, 19:00-23:00 Julius"
 *   or a date on its own line with the leads under it.
 * Dates are matched inside [from, to]. Returns null when no line has a date, so an ordinary list of names
 * (or "05:00-05:20 Joy") is never mistaken for one.
 * Result: {
 *   rows: [{ date, names, leads: [{ name, start, end }] }],
 *   unmatched: dated lines outside [from, to],
 *   unread: lines that need fixing before anything is created,
 *   titles: headings that were passed over
 * }
 */
export function parseByDate(text, from, to, within) {
  const lines = String(text || '').split('\n').map(tidyLine).filter(Boolean);
  if (!lines.length || !from || !to) return null;
  const rows = new Map();
  const unmatched = [], unread = [], titles = [];
  let dated = 0, sure = false; // sure: at least one date that is more than a list number
  let under = null; // the date a line of its own gave, for the leads written below it

  const findDate = ({ day, month, year }) => {
    for (let d = from; d <= to; d = addDays(d, 1)) {
      if (+d.slice(8) === day && (!month || +d.slice(5, 7) === month) && (!year || +d.slice(0, 4) === year)) return d;
    }
    return '';
  };
  const put = (date, leads) => {
    const row = rows.get(date) || { date, names: [], leads: [] };
    row.leads.push(...leads);
    row.names = row.leads.map((l) => l.name);
    rows.set(date, row);
  };

  for (const line of lines) {
    if (TITLE_ALWAYS.test(line)) { titles.push(line); under = null; continue; }
    let rest = line, date = '', found = false;
    const dayN = DAY_N.exec(rest);
    if (dayN) { found = true; sure = true; date = addDays(from, +dayN[1] - 1); rest = rest.slice(dayN[0].length); }
    rest = rest.replace(/^[(\s]+/, '').replace(WEEKDAY, '');
    const read = readDate(rest);
    /* after "Day 1" only a full date counts, never a bare number */
    if (read && (!found || read.month)) {
      found = true;
      if (read.month) sure = true;
      date = findDate(read);
      rest = read.rest;
    }
    if (!found) {
      if (under) { const leads = readLeads(rest, within); if (leads) put(under, leads); else unread.push(line); }
      else if (TITLE_UNDATED.test(line)) titles.push(line);
      else unread.push(line);
      continue;
    }
    dated++;
    rest = rest.replace(/^[\s:,()\-–—.]+/, '').replace(WEEKDAY, '');
    if (!date || date < from || date > to) { unmatched.push(line); under = null; continue; }
    under = clean(rest) ? null : date;
    if (under) { if (!rows.has(date)) rows.set(date, { date, names: [], leads: [] }); continue; }
    const leads = readLeads(rest, within);
    if (leads) put(date, leads); else unread.push(line);
  }
  if (!dated) return null;
  /* a numbered list of names whose numbers are not dates in this run is just a list */
  if (!sure && !rows.size && !unread.length) return null;
  const list = [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
  list.filter((r) => !r.leads.length).forEach((r) => unread.push(+r.date.slice(8) + ' ' + MONTHS[+r.date.slice(5, 7) - 1].replace(/^./, (c) => c.toUpperCase()) + ' (no name)'));
  return { rows: list.filter((r) => r.leads.length), unmatched, unread, titles };
}

/**
 * Which leads each date gets when planning a run of sessions.
 *   mode 'date':  from a by-date schedule (only the dates listed)
 *   mode 'turns': one lead per date, in order; the turn follows the date, so a date that is
 *                 skipped (already on the rota) never pushes the names after it onto the wrong day
 *   mode 'all':   every lead on every date
 * Returns [{ date, names: [..] }] for the dates that will be created (existing dates left out).
 */
export function planRota({ dates, names, mode, byDate, existing = new Set() }) {
  let rows;
  if (mode === 'date' && byDate) rows = byDate.rows;
  else if (mode === 'turns' && names.length) rows = dates.map((d, i) => ({ date: d, names: [names[i % names.length]] }));
  else rows = dates.map((d) => ({ date: d, names: [...names] }));
  return rows.filter((r) => !existing.has(r.date));
}

/**
 * Apply a time change to a session's leads, so every slot still falls inside the session:
 *   - a lead who had the whole session, or no times, follows the new times
 *   - the session only moved (same length): every slot moves with it
 *   - only the start or only the end changed: slots keep their clock times and the first or last one is cut or stretched
 *   - otherwise, or when that would leave someone with no time: the slots keep their share of the new length
 */
export function moveLeads(session, start, end) {
  const leads = session.leads || [];
  const newStart = start || session.start, newEnd = end || session.end;
  const a = toMin(session.start), b = toMin(session.end), na = toMin(newStart), nb = toMin(newEnd);
  if ([a, b, na, nb].some((x) => x == null)) return leads;
  const day = (m) => ((m % 1440) + 1440) % 1440;
  const oldLen = day(b - a) || 1440, newLen = day(nb - na) || 1440;
  const isWhole = (l) => (!l.start && !l.end) || (l.start === session.start && l.end === session.end);
  const whole = (l) => ({ ...l, start: l.start ? newStart : l.start, end: l.end ? newEnd : l.end });
  /* minutes from the start of the session; an end at the same minute as the start is the end of the session */
  const from = (l) => (toMin(l.start) == null ? null : Math.min(day(toMin(l.start) - a), oldLen));
  const until = (l) => (toMin(l.end) == null ? null : Math.min(day(toMin(l.end) - a) || oldLen, oldLen));
  const place = (move) => leads.map((l) => {
    if (isWhole(l)) return whole(l);
    const x = from(l), y = until(l);
    return { ...l, start: x == null ? l.start : fromMin(na + move(x)), end: y == null ? l.end : fromMin(na + move(y)) };
  });
  if (oldLen === newLen) return place((x) => x);

  const shift = day(na - a) > 720 ? day(na - a) - 1440 : day(na - a);
  if (na === a || nb === b) {
    const cut = (x) => (x <= 0 ? 0 : x >= oldLen ? newLen : Math.max(0, Math.min(newLen, x - shift)));
    const fits = leads.every((l) => isWhole(l) || from(l) == null || until(l) == null || cut(until(l)) > cut(from(l)));
    if (fits) return place(cut);
  }
  const step = newLen / Math.max(1, leads.length) >= 15 ? 5 : 1;
  return place((x) => (x >= oldLen ? newLen : Math.round((x * newLen) / oldLen / step) * step));
}

/** Sessions on these weekdays (0 = Sunday). */
export const onWeekdays = (sessions, days) => sessions.filter((s) => days.includes(parseDate(s.date).getDay()));
