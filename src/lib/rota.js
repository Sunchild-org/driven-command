/* Prayer rota helpers. Pure (no database), so they can be tested. */
import { addDays, parseDate, clean, lower, splitNames, toMin, fromMin } from './util.js';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthOf = (w) => { const i = MONTHS.indexOf(lower(w).slice(0, 3)); return i >= 0 && /^[a-z]{3,9}\.?$/i.test(w) ? i + 1 : 0; };
const DAYWORD = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*,?$/i;

/**
 * Read a schedule written by date, one line per date:
 *   "1. Nifemi"  "1 Dec Nifemi"  "Dec 1 - Nifemi"  "Tue 1st: Nifemi"  "2026-12-01 Nifemi"
 * The date is matched inside [from, to]. Returns null unless every line starts with a date,
 * so an ordinary list of names (or "05:00-05:20 Joy") is never mistaken for one.
 * Result: { rows: [{ date, names: [..] }], unmatched: [line, ..] }
 */
export function parseByDate(text, from, to) {
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length || !from || !to) return null;
  const rows = [], unmatched = [];
  for (const line of lines) {
    let date = '', rest = '';
    const isoM = /^(\d{4}-\d{2}-\d{2})\b[\s.)\-–,]*(.*)$/.exec(line);
    if (isoM) { date = isoM[1]; rest = isoM[2]; }
    else {
      let w = line.split(/\s+/);
      if (DAYWORD.test(w[0])) w = w.slice(1);
      let day = 0, month = 0;
      const dnum = (s) => { const m = /^(\d{1,2})(?:st|nd|rd|th)?[.):,\-–]?$/i.exec(s || ''); return m ? +m[1] : 0; };
      if (dnum(w[0])) {
        day = dnum(w[0]); w = w.slice(1);
        if (monthOf((w[0] || '').replace(/[.,:\-–]$/, ''))) { month = monthOf(w[0].replace(/[.,:\-–]$/, '')); w = w.slice(1); }
      } else if (monthOf(w[0] || '') && dnum(w[1])) {
        month = monthOf(w[0]); day = dnum(w[1]); w = w.slice(2);
      } else return null; // not a dated line, so this is not a by-date schedule
      if (day < 1 || day > 31) return null;
      rest = w.join(' ');
      for (let d = from; d <= to; d = addDays(d, 1)) {
        if (+d.slice(8) === day && (!month || +d.slice(5, 7) === month)) { date = d; break; }
      }
    }
    rest = clean(rest.replace(/^[\s:,\-–.)]+/, ''));
    if (!date || date < from || date > to || !rest) { unmatched.push(line); continue; }
    rows.push({ date, names: splitNames(rest) });
  }
  return rows.length ? { rows, unmatched } : null;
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
 * Apply a time change to a session's leads: a lead who covered the whole session follows the
 * new times; leads with their own slots move by the same amount the start moved.
 */
export function moveLeads(session, start, end) {
  const leads = session.leads || [];
  const a = toMin(session.start), na = toMin(start || session.start);
  const delta = a != null && na != null ? na - a : 0;
  const shift = (t) => { const m = toMin(t); return m == null ? t : fromMin(((m + delta) % 1440 + 1440) % 1440); };
  return leads.map((l) => {
    const whole = (!l.start && !l.end) || (l.start === session.start && l.end === session.end);
    if (whole) return { ...l, start: l.start ? start || session.start : l.start, end: l.end ? end || session.end : l.end };
    return { ...l, start: shift(l.start), end: shift(l.end) };
  });
}

/** Sessions on these weekdays (0 = Sunday). */
export const onWeekdays = (sessions, days) => sessions.filter((s) => days.includes(parseDate(s.date).getDay()));
