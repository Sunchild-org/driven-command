/*
  Reads a prayer schedule pasted from WhatsApp, a note or Excel.

  The rule for everything here: read what is certain, and hand back every line that is not, with the reason.
  Nothing is guessed, because a wrong name or day on the rota is worse than a line that must be corrected.

  `within` is the session the names belong to: { start, end }. For a schedule whose days have different times it is
  OWN_TIMES instead: every time is taken as written, so each one needs its start, its end, and am or pm.
*/
import { addDays, clean, lower, parseDate, splitNames, toMin, fromMin } from './util.js';

export const OWN_TIMES = { own: true };

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(?:jan[uary]{0,6}|feb[ruary]{0,6}|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const YEAR = '(\\d{4}|\\d{2})';
const monthNo = (w) => MONTHS.indexOf(lower(w).slice(0, 3)) + 1;
const yearNo = (y) => (y ? +('20' + y).slice(-4) : 0);
const re = (source, flags = 'i') => new RegExp(source, flags);

/* ---------- tidying what was pasted ---------- */
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF\uFE0E\uFE0F\u20E3]/g;
const SPACES = /[\u00A0\u2000-\u200A\u202F\u3000]/g;
const PICTURES = /\p{Extended_Pictographic}|\p{Emoji_Modifier}/gu;
const DASHES = /[\u2010-\u2015\u2212]/g;

/** One way of writing each thing: plain spaces and dashes, "pm" for "p.m.", "12am" for "midnight", "5pm-7pm" for "5pm till 7pm". */
const tidy = (text) => String(text || '')
  .replace(/\r\n?/g, '\n')
  .replace(INVISIBLE, '')
  .replace(SPACES, ' ')
  .replace(PICTURES, ' ')
  .replace(DASHES, '-')
  .replace(/(\d\s?)([ap])\s?\.\s?m\b\.?/gi, '$1$2m')
  .replace(/\b(?:12\s*)?noon\b/gi, '12pm')
  .replace(/\b(?:12\s*)?midnight\b/gi, '12am')
  .replace(/(\d|\d\s?[ap]m)\s*(?:~|\btill?\b|\buntil\b|\bup\s?to\b)\s*(?=\d)/gi, '$1-');
/* WhatsApp's *bold* and _italic_ marks, and bullets or emoji in front of a line */
const tidyLine = (line) => line.replace(/[*_~`]/g, '').replace(/^[^\p{L}\p{N}]+/u, '').trim();

/**
 * One pasted line without its bullet, marks and hidden characters. `plain` has every dash written the same way, so a date
 * can be read from it. `raw` is the same length and keeps the line's own words and dashes.
 */
export const plainLine = (line) => {
  const raw = tidyLine(line.replace(INVISIBLE, '').replace(SPACES, ' '));
  return { raw, plain: raw.replace(DASHES, '-') };
};

/* ---------- dates ---------- */
export const WEEKDAY = /^(?:mon|tues?|weds?|wednes|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\b[\s.,:)-]*/i;
const FULL_DATES = [ // each with where its year, month and day are
  [/^(\d{4})-(\d{2})-(\d{2})\b/, (m) => [m[1], +m[2], m[3]]],
  [/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/, (m) => [m[3], +m[2], m[1]]], // day first: 02/01/27 is 2 January
  [/^(\d{1,2})\/(\d{1,2})(?![\d/])/, (m) => ['', +m[2], m[1]]],
  [re('^(\\d{1,2})(?:st|nd|rd|th)?[\\s-]*(?:of\\s+)?(' + MONTH + ')\\b\\.?(?:[\\s,-]+' + YEAR + '\\b(?![:.]\\d|\\s*[ap]m|\\s*-\\s*\\d))?'), (m) => [m[3], monthNo(m[2]), m[1]]],
  [re('^(' + MONTH + ')\\.?[\\s-]*(\\d{1,2})(?:st|nd|rd|th)?\\b(?![:.]\\d)(?:,?\\s+(\\d{4})\\b)?'), (m) => [m[3], monthNo(m[1]), m[2]]]
];
const LIST_NUMBER = /^\d{1,2}\s*[.):](?:\s+|(?!\d))/;
const DAY_ONLY = /^(\d{1,2})(?:(?:st|nd|rd|th)\b[.):,]?|[.):](?!\d)|-(?!\s*\d)|(?=\s|$))/i; // "1." "1-" "1st" "1 "
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const DAY_N = re('^day\\s*(\\d{1,2}|' + NUMBERS.join('|') + ')\\b[\\s.,:)-]*'); // "Day 1" is the first day of the run
const DATE_INSIDE = re('\\b\\d{1,2}(?:st|nd|rd|th)?[\\s-]*(?:of\\s+)?' + MONTH + '\\b|\\b' + MONTH + '[\\s.-]*\\d{1,2}(?:st|nd|rd|th)?\\b(?![:.]\\d)|\\b\\d{1,2}[/.]\\d{1,2}[/.]\\d{2,4}\\b|\\b\\d{1,2}/\\d{1,2}\\b');

export const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** The day of the week written at the start of the text ("Fri 1 Jan", "1. Fri", "(Friday)"), as 'fri', or ''. */
export const weekdaySaid = (text) => {
  const m = WEEKDAY.exec(withoutLabel(text).replace(LIST_NUMBER, '').replace(/^[\s:,(|.-]+/, ''));
  return m ? lower(m[0]).slice(0, 3) : '';
};
export const fullDay = (date) => parseDate(date).toLocaleDateString('en-GB', { weekday: 'long' });
export const say = (date) => +date.slice(8) + ' ' + MONTHS[+date.slice(5, 7) - 1].replace(/^./, (c) => c.toUpperCase());

/** A date with its month at the start of the text: { day, month, year, rest }, or null. */
export function fullDate(text) {
  for (const [pattern, parts] of FULL_DATES) {
    const m = pattern.exec(text);
    if (!m) continue;
    const [year, month, day] = parts(m);
    if (month < 1 || month > 12) continue; // "17.00-18" is a time
    return { year: yearNo(year), month, day: +day, rest: text.slice(m[0].length) };
  }
  return null;
}
const withoutLabel = (line) => line.replace(/^(?:date\s*[:-]\s*|on\s+(?=\d))/i, '');
/** What date a line starts with, however it is written. `full` means it has a month, or is "Day 1". */
export function dateOf(line) {
  let rest = withoutLabel(line);
  const n = DAY_N.exec(rest);
  if (n) {
    const count = +n[1] || NUMBERS.indexOf(lower(n[1])) + 1;
    rest = rest.slice(n[0].length);
    const exact = fullDate(rest.replace(/^[(\s]+/, '').replace(WEEKDAY, ''));
    return exact ? { ...exact, full: true } : { count, full: true, rest };
  }
  rest = rest.replace(WEEKDAY, '');
  const exact = fullDate(rest) || fullDate(rest.replace(LIST_NUMBER, '').replace(WEEKDAY, ''));
  if (exact) return { ...exact, full: true };
  if (startsWithTime(rest)) return null;
  const only = DAY_ONLY.exec(rest);
  return only ? { day: +only[1], month: 0, year: 0, full: false, rest: rest.slice(only[0].length) } : null;
}

/* ---------- times ---------- */
const CLOCK = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm)?';
const RANGE = '(?:\\bfrom\\s+)?\\b' + CLOCK + '\\s*(?:-|\\bto\\b)\\s*' + CLOCK + '(?!\\d|[:.]\\d|[a-z])';
const ONE = '(?:\\bat\\s+)?\\b(?:(\\d{1,2})[:.](\\d{2})\\s*(am|pm)?|(\\d{1,2})\\s*(am|pm))(?!\\d|[a-z])';
const hasClock = (m) => !!(m[2] || m[3] || m[5] || m[6]); // "5-7" alone could be anything; "5-7pm" and "5:00-7:00" are times
const startsWithTime = (text) => {
  const m = re('^' + RANGE).exec(text);
  return !!(m && hasClock(m)) || re('^' + ONE).test(text);
};

const mins = (h, mm, half) => {
  const pm = /pm/i.test(half || ''), am = /am/i.test(half || '');
  return ((pm && +h < 12 ? +h + 12 : am && +h === 12 ? 0 : +h) * 60) + (+mm || 0);
};

/** Puts clock times inside the session. In an evening session "5:00" is 5 pm; a time that cannot fall inside gives null. */
function placer(within) {
  const from = within ? toMin(within.start) : null, to = within ? toMin(within.end) : null;
  if (from == null || to == null) return (m) => m;
  const length = ((to - from + 1440) % 1440) || 1440;
  const inside = (m) => (m - from + 1440) % 1440 <= length;
  return (m, half) => (inside(m) ? m % 1440 : !half && inside(m + 720) ? (m + 720) % 1440 : null);
}

/** Every time written in the text: [{ at, to, start, end }], with start or end null when it is outside the session. */
function timesIn(text, place, within) {
  const found = [];
  for (const m of text.matchAll(re(RANGE, 'gi'))) {
    const both = !hasClock(m);
    let a = mins(m[1], m[2], m[3] || m[6]);
    const b = mins(m[4], m[5], m[6] || (m[3] && +m[4] >= +m[1] ? m[3] : ''));
    if (!m[3] && m[6] && a > b && b !== 0) a = mins(m[1], m[2], ''); // "11-1pm" starts in the morning
    const start = place(a, !!(m[3] || m[6])), end = place(b, !!(m[3] || m[6]));
    if (both && (!within || within.own || start == null || end == null)) continue; // a bare "5-7" counts only when it fits the session
    found.push({ at: m.index, to: m.index + m[0].length, start, end, range: true });
  }
  for (const m of text.matchAll(re(ONE, 'gi'))) {
    if (found.some((f) => m.index < f.to && m.index + m[0].length > f.at)) continue;
    found.push({ at: m.index, to: m.index + m[0].length, start: place(mins(m[1] || m[4], m[2], m[3] || m[5]), !!(m[3] || m[5])), end: null, range: false });
  }
  return found.sort((x, y) => x.at - y.at);
}

/* ---------- names ---------- */
const TITLES = 'mrs?|miss|ms|bro|sis|pastor|pst|dr|prof|min|minister|engr|barr|rev|evang?|deacon(?:ess)?|elder|sir|ma';
const NOT_A_NAME = /\b(?:hosts?|hosting|moderators?|assist\w*|back-?up|others?|tb[acd]|nil|none|nobody|vacant|same|above|ditto|no|off|till|o.?clock|everyone|everybody|all|daily|please|pls|kindly|thanks?|bless|amen|join|link|and co)\b/i;
const NUMBERED = /^(?:\d{1,2}\s?(?:hrs?|hours?)\s+\p{L}.*|(?:group|team|zone|cell|batch|unit)\s*\d+)$/iu; // "24hrs Prayerthon", "Team 2"
const ONLY_TITLE = re('^(?:(?:' + TITLES + ')\\.?\\s*)+$');
const trimName = (s) => clean(s.replace(/[()[\]|\t]/g, ' ').replace(/^[\s:,.@-]+|[\s:,-]+$/g, ''));

/** Whether this can go on the rota as a person's (or team's) name. */
function isName(name) {
  if (!/\p{L}/u.test(name) || /[:!?@#=]|\s-\s|:\/\//.test(name) || NOT_A_NAME.test(name)) return false;
  if (ONLY_TITLE.test(name)) return false; // "Pastor & Mrs Ade": who is "Pastor"?
  if (/\d/.test(name) && !NUMBERED.test(name)) return false;
  return name.split(' ').length <= 6;
}
/** "(Mrs)" belongs to a name; "(Julius to assist)" is a remark nobody should lose. */
const hasRemark = (text) => [...text.matchAll(/\(([^)]*)\)/g)].some((m) => clean(m[1]) && clean(text.replace(m[0], '')) && !re('^(?:' + TITLES + ')\\.?$').test(clean(m[1])));

/* ---------- one line of leads ---------- */
const LEAD_LABEL = /^(?:prayer\s+)?(?:leads?|leaders?|led by|leading|lead by)\s*[:-]\s*/i;
const HOST_LABEL = /^(?:hosts?|hosted by|technical(?: host)?)\s*[:-]\s*/i;
const MODERATOR_LABEL = /^(?:moderators?|moderated by|anchors?)\s*[:-]\s*/i;
const TIME_LABEL = /^time\s*[:-]\s*/i;
const NOTE_LABEL = /^(?:theme|topic|focus|prayer (?:focus|points?|topics?)|scriptures?|bible (?:text|reading)|text|reading|venue|platform|(?:meeting |meet )?link|notes?|nb|reminder)\s*[:-]|https?:\/\/|\bmeet\.google|\bzoom\.us/i;

/* "Recharge Session: Ada and Ben" names the session as well as its leads */
const SESSION_TITLE = /^\s*(\p{L}[\p{L}\d ]*\b(?:session|meeting|service|prayers?|vigil|watch))\s*:\s*/iu;

/** Cuts "5-7pm Femi 7-9pm Joy" so each piece has one time. */
function cutByTime(text, place, within) {
  const times = timesIn(text, place, within);
  if (times.length < 2) return [{ time: times[0] || null, name: times[0] ? text.slice(0, times[0].at) + ' ' + text.slice(times[0].to) : text }];
  const timeFirst = !trimName(text.slice(0, times[0].at));
  return times.map((t, i) => ({
    time: t,
    name: timeFirst ? text.slice(t.to, times[i + 1] ? times[i + 1].at : undefined)
      : text.slice(i ? times[i - 1].to : 0, t.at) + (i === times.length - 1 ? ' ' + text.slice(t.to) : '')
  }));
}

/**
 * The people on one line: { leads: [{ name, start, end }], host, moderator, time }, or { why } when it cannot be read.
 * `time` is a time on a line of its own, for the name on the next line. A start with no end has end ''.
 */
function readLine(line, within) {
  const place = placer(within);
  const text = line.replace(LEAD_LABEL, '').replace(TIME_LABEL, '').replace(/\bwith\b|\bw\/|\s[x×]\s/gi, ' & ');
  if (/\bn\s*\/\s*a\b/i.test(text)) return { why: 'there is no name' };
  const out = { leads: [], host: '', moderator: '', time: null };
  const pieces = [];
  for (const part of text.split(/[,;|\t]/).map((x) => x.trim()).filter(Boolean)) {
    const label = HOST_LABEL.test(part) ? 'host' : MODERATOR_LABEL.test(part) ? 'moderator' : '';
    if (label) {
      const name = trimName(part.replace(HOST_LABEL, '').replace(MODERATOR_LABEL, ''));
      if (!isName(name)) return { why: 'the ' + label + "'s name could not be read" };
      out[label] = name;
      continue;
    }
    pieces.push(...cutByTime(part.replace(LEAD_LABEL, ''), place, within));
  }
  if (pieces.some((p) => p.time && (p.time.start == null || (p.time.range && p.time.end == null)))) return { why: 'the time is outside the session' };

  /* a time beside a comma belongs to the name after it, or before it, depending on which the line starts with */
  const blank = (p) => !trimName(p.name);
  const timeFirst = pieces.length > 0 && !!pieces[0].time && !trimName(text.slice(0, timesIn(text, place, within)[0].at));
  let waiting = null, last = null;
  for (const piece of pieces) {
    if (blank(piece)) {
      if (!piece.time) continue;
      if (timeFirst) {
        if (waiting) return { why: 'two times with no name between them' };
        waiting = piece.time;
      } else if (last && !last.time) last.time = piece.time;
      else return { why: 'a time with no name' };
      continue;
    }
    const titled = within && within.own ? SESSION_TITLE.exec(piece.name) : null;
    if (titled) piece.name = piece.name.slice(titled[0].length);
    if (hasRemark(piece.name)) return { why: 'only names and times can be read, not remarks' };
    if (piece.time && waiting) return { why: 'two times with no name between them' };
    const names = splitNames(piece.name).map(trimName).filter(Boolean);
    if (!names.length || !names.every(isName)) return { why: 'the name could not be read' };
    last = { time: piece.time || waiting || (timeFirst && last ? last.time : null), names, title: titled ? clean(titled[1]) : !piece.time && last ? last.title : '' };
    waiting = null;
    out.leads.push(last);
  }
  if (waiting && out.leads.length) return { why: 'a time with no name' };
  out.time = waiting;
  out.leads = out.leads.flatMap(({ time, names, title }) => names.map((name) => ({ ...slot(name, time), ...(title ? { title } : {}) })));
  return out;
}
const slot = (name, time) => ({ name, start: time ? fromMin(time.start) : '', end: time && time.end != null ? fromMin(time.end) : '' });

/** Ends that were not written: a lead ends when the next one starts, and the last ends with the session. */
function fillEnds(leads, within) {
  leads.forEach((l, i) => {
    if (!l.start || l.end) return;
    const next = leads.slice(i + 1).find((x) => x.start && x.start !== l.start);
    l.end = next ? next.start : (within && within.end) || '';
  });
}
const isMixed = (leads) => leads.some((l) => l.start) && leads.some((l) => !l.start);
const isWholeSession = (time, within) => !!within && fromMin(time.start) === within.start && time.end != null && fromMin(time.end) === within.end;

/* ---------- a table from Excel ---------- */
const COLUMN = /^(?:date|day|time|names?|leads?|leaders?|prayer leads?|hosts?|moderators?|s\/?n|no\.?)$/i;
/** With a heading row ("Date  Lead  Host"), a name in the Host column is marked as the host, not taken for a lead. */
function labelColumns(lines) {
  const cells = (l) => l.split(/\t|\|/).map((x) => x.trim());
  const at = lines.findIndex((l) => { const c = cells(l).filter(Boolean); return c.length > 1 && c.every((x) => COLUMN.test(x)); });
  if (at < 0) return lines;
  const heads = cells(lines[at]);
  return lines.map((l, i) => {
    const row = cells(l);
    if (i < at || row.length !== heads.length) return l;
    if (i === at) return 'Schedule: ' + heads.filter(Boolean).join(', ');
    return row.map((x, k) => (!x ? '' : /^host/i.test(heads[k]) ? 'Host: ' + x : /^moderator/i.test(heads[k]) ? 'Moderator: ' + x : /^(?:s\/?n|no)/i.test(heads[k]) ? '' : x)).filter(Boolean).join('\t');
  });
}

/* ---------- headings ---------- */
const HEADING = re('^(?:week\\b.*|\\d+\\s*days?\\s+of\\b.*|\\d+\\s*days?\\b[^\\d]*|' + MONTH + '\\.?(?:\\s+\\d{4})?)$');
const HOURS_HEADING = /^\d+\s*(?:hrs?|hours?)\b.*\b(?:prayers?|fasting)\b/i;
const HEADING_WORDS = /\b(?:rota|roster|schedule|time\s?table)\b/i;
const GREETING = /^(?:good (?:morning|afternoon|evening|day)|dear|hello|hi|greetings|below|kindly|please find|find below|calvary greetings)\b/i;
const LOOSE_HEADING = /\b(?:prayers?|fasting|leads|leaders|month|year)\b/i;

/**
 * A schedule written by date, in any of the usual ways:
 *   "1. Kelechi"  "1 Jan Kelechi"  "Fri 1st: Kelechi"  "01/01 Kelechi"  "1.1.27 Kelechi"  "Day 1: Kelechi"
 *   "1 Jan 17:00-19:00 Kelechi, 7-11pm Julius"
 *   or a date on its own line with the leads (and "Host: Tolu") under it.
 * Returns null when no line has a date. Otherwise:
 *   rows       [{ date, names, leads: [{ name, start, end }], host, moderator }]
 *   unmatched  dated lines outside [from, to]
 *   unread     [{ line, why }] to correct before anything is created
 *   titles     headings and notes that were passed over
 */
export function parseByDate(text, from, to, within) {
  const lines = labelColumns(tidy(text).split('\n')).map(tidyLine);
  if (!from || !to || !lines.some(Boolean)) return null;
  /* once dates carry their month, a bare "2." is a list number, not the 2nd */
  const monthly = lines.some((l) => { const d = l && !HEADING.test(l) ? dateOf(l) : null; return d && d.full; });
  const rows = new Map();
  const unmatched = [], unread = [], titles = [];
  let dated = 0, lastDay = 0;
  let under = null, waiting = null, gap = false; // the date being filled from the lines below it, a time waiting for its name, a blank line passed

  const findDates = ({ count, day, month, year }) => {
    if (count) return [addDays(from, count - 1)];
    const found = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      if (+d.slice(8) === day && (!month || +d.slice(5, 7) === month) && (!year || +d.slice(0, 4) === year)) found.push(d);
    }
    return found;
  };
  const rowOf = (date) => {
    if (!rows.has(date)) rows.set(date, { date, names: [], leads: [], host: '', moderator: '' });
    return rows.get(date);
  };
  const refused = new Set(); // dates that already have a line in red
  const refuse = (line, why, date) => { unread.push({ line, why }); if (date) refused.add(date); };
  const fill = (date, rest, line) => {
    if (DATE_INSIDE.test(rest)) { refuse(line, 'write one date on each line', date); return false; }
    const got = readLine(rest, within);
    if (got.why) { refuse(line, got.why, date); return false; }
    const row = rowOf(date);
    if (waiting && got.leads.length && got.leads.every((l) => !l.start)) got.leads.forEach((l) => Object.assign(l, slot(l.name, waiting)));
    else if (waiting) refuse(line, 'the time above it has no name', date);
    waiting = got.time && !isWholeSession(got.time, within) ? got.time : null;
    row.leads.push(...got.leads.filter((l) => !row.leads.some((x) => x.name === l.name && x.start === l.start && x.end === l.end)));
    if (got.host) row.host = got.host;
    if (got.moderator) row.moderator = got.moderator;
    return got.leads.length > 0;
  };

  for (const line of lines) {
    if (!line) { gap = true; continue; }
    const afterGap = gap;
    gap = false;
    if (HEADING.test(line) || HEADING_WORDS.test(line) || (!under && HOURS_HEADING.test(line))) { titles.push(line); under = null; continue; }
    let d = dateOf(line);
    if (d && !d.full && monthly) {
      const next = !under && d.day === lastDay + 1 && !/\d/.test(d.rest) && isName(trimName(d.rest)); // "1 Jan Ada", then "2 Ben"
      if (!next) {
        if (!under) { refuse(line, DATE_INSIDE.test(line) ? 'write one date on each line' : 'write the month beside the day'); continue; }
        d = null;
      }
    }
    if (d) {
      dated++;
      const [date, another] = findDates(d);
      lastDay = d.day || 0;
      waiting = null;
      if (another && !d.month) { refuse(line, 'this day comes twice between From and To: write the month beside it'); under = null; continue; }
      if (!date || date < from || date > to) { unmatched.push(line); under = null; continue; }
      const rest = d.rest.replace(/^[\s:,()|\].-]+/, (x) => (x.includes('(') && !x.includes(')') ? '(' : '')).replace(/^\(?\s*(?=(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\s*\))/i, '').replace(WEEKDAY, '');
      const before = weekdaySaid(line), said = before || weekdaySaid(d.rest);
      if (said && said !== DAYS[parseDate(date).getDay()]) { refuse(line, say(date) + ' is a ' + fullDay(date) + (before ? '' : '. If it is a name, put a title before it, such as "Bro"'), date); under = null; continue; }
      if (clean(rest).replace(/[()\s]/g, '')) { under = null; if (NOTE_LABEL.test(rest)) { under = date; rowOf(date); titles.push(line); } else if (!fill(date, rest, line) && !refused.has(date)) under = date; }
      else { under = date; rowOf(date); }
      continue;
    }
    if (NOTE_LABEL.test(line)) { titles.push(line); continue; }
    if (!under) {
      if (!dated && (HOST_LABEL.test(line) || MODERATOR_LABEL.test(line) || TIME_LABEL.test(line) || GREETING.test(line) || (LOOSE_HEADING.test(line) && !/\d/.test(line)))) titles.push(line);
      else refuse(line, 'no date');
      continue;
    }
    const bare = line.replace(/^\d{1,2}\s*(?:[.)]|-(?!\s*\d))\s*(?!\d)|^\d{1,2}\s+(?=\p{L})(?!(?:am|pm|to|o.?clock|hrs?|hours?)\b)/iu, '');
    if (afterGap && rowOf(under).leads.length && !timesIn(bare, placer(within), within).length && !waiting && !HOST_LABEL.test(bare) && !MODERATOR_LABEL.test(bare)) { refuse(line, 'no date'); continue; }
    fill(under, bare, line);
  }

  if (!dated) return null;
  /* a numbered list of names whose numbers are not dates in this run is just a list */
  if (!monthly && !rows.size && !unread.length) return null;
  const list = [...rows.values()].sort((a, b) => a.date.localeCompare(b.date));
  list.forEach((r) => {
    if (!r.leads.length && refused.has(r.date)) return;
    if (!r.leads.length) refuse(say(r.date), 'no name for this date');
    else if (isMixed(r.leads)) refuse(say(r.date) + ': ' + r.leads.filter((l) => !l.start).map((l) => l.name).join(', '), 'the others that day have a time');
    if (within && within.own) {
      const open = r.leads.filter((l) => !l.start || !l.end);
      if (open.length) refuse(say(r.date) + ': ' + open.map((l) => l.name).join(', '), 'write when it starts and ends, such as "7am-8am"');
    } else fillEnds(r.leads, within);
    r.names = r.leads.map((l) => l.name);
  });
  return { rows: list.filter((r) => r.leads.length), unmatched, unread, titles };
}

/**
 * A list of leads without dates, one line each: "Kelechi", "1. Kelechi & Ada", "5-7pm Sis. Joy".
 * Returns { lines: [[{ name, start, end }]], leads: all of them, host, moderator, unread: [{ line, why }], titles }.
 */
export function parseList(text, within) {
  const out = { lines: [], leads: [], host: '', moderator: '', unread: [], titles: [] };
  let waiting = null;
  const lines = tidy(text).split('\n').map(tidyLine).filter(Boolean);
  const said = lines.map(weekdaySaid).filter(Boolean);
  const isByWeekday = new Set(said).size > 1 || lines.some((l) => weekdaySaid(l) && /\d/.test(l)); // "Monday Ada", "Tuesday Ben", or "Fri 5-7pm Kay"
  for (const line of lines) {
    if (isByWeekday && weekdaySaid(line)) { out.unread.push({ line, why: 'write the date, such as "1 Jan Kelechi". If it is a name, put a title before it, such as "Bro"' }); continue; }
    if (HEADING.test(line) || HEADING_WORDS.test(line) || HOURS_HEADING.test(line) || NOTE_LABEL.test(line)) { out.titles.push(line); continue; }
    if (DATE_INSIDE.test(line)) { out.unread.push({ line, why: 'the date must come first on the line, such as "1 Jan Kelechi"' }); continue; }
    const got = readLine(line.replace(/^\d{1,2}\s*(?:[.)]|-(?!\s*\d))\s*(?!\d)|^\d{1,2}\s+(?=\p{L})(?!\s*(?:am|pm)\b)/iu, ''), within);
    if (got.why) { out.unread.push({ line, why: got.why }); continue; }
    if (waiting && got.leads.length && got.leads.every((l) => !l.start)) got.leads.forEach((l) => Object.assign(l, slot(l.name, waiting)));
    else if (waiting) out.unread.push({ line, why: 'the time above it has no name' });
    waiting = got.time && !isWholeSession(got.time, within) ? got.time : null;
    if (got.leads.length) out.lines.push(got.leads);
    if (got.host) out.host = got.host;
    if (got.moderator) out.moderator = got.moderator;
  }
  out.leads = out.lines.flat();
  if (isMixed(out.leads)) out.unread.push({ line: out.leads.filter((l) => !l.start).map((l) => l.name).join(', '), why: 'the others have a time' });
  fillEnds(out.leads, within);
  return out;
}
