/*
  Reads a list of prayer focuses pasted from WhatsApp, a note or Excel, one date on each line:

    5 Jan: Thanksgiving
    11 - 17 Jan: Families

  Lines under a date, such as a Bible verse, join that date's focus. As with the rota, nothing is guessed:
  a line that cannot be read comes back with the reason.
*/
import { addDays, clean, lower, parseDate } from './util.js';
import { dateOf, fullDate, weekdaySaid, fullDay, say, plainLine, DAYS, WEEKDAY } from './schedule.js';

const LABEL = /^(?:prayer\s+)?(?:focus|theme|topic)\s*[:-]\s*/i;
const TO = /^\s*(?:-|to\b|till?\b|until\b)\s*/i;
const WEEK_N = /^week\s*\d+\s*[-:.,(]*\s*/i;

/** A session's note as a prayer focus, without the word "Focus:" in front, because the screen already says it. */
export const focusText = (note) => clean(note).replace(LABEL, '');

/**
 * The date or dates a line starts with: { first, last, rest }, each date as { day, month, year }, or null.
 * "5 Jan", "5 - 8 Jan", "Jan 5-8", "Mon 5 Jan to Sun 11 Jan", "Week 2 (11 - 17 Jan)".
 */
function datesOf(line) {
  const text = line.replace(WEEK_N, '');
  const bare = text.replace(WEEKDAY, '');

  const fromDay = /^(\d{1,2})(?:st|nd|rd|th)?(?=\s*(?:-|to\b|till?\b))/i.exec(bare);
  if (fromDay) {
    const last = fullDate(bare.slice(fromDay[0].length).replace(TO, '').replace(WEEKDAY, ''));
    if (last && +fromDay[1] < last.day) return { first: { ...last, day: +fromDay[1] }, last, rest: last.rest };
  }

  const first = dateOf(text);
  if (!first) return null;
  const after = first.rest.replace(TO, '');
  if (!first.month || after === first.rest) return { first, last: first, rest: first.rest };
  const last = fullDate(after.replace(WEEKDAY, ''));
  if (last) return { first, last, rest: last.rest };
  const lastDay = /^(\d{1,2})(?:st|nd|rd|th)?(?=\s*[:)-])/i.exec(after);
  if (lastDay && +lastDay[1] > first.day) return { first, last: { ...first, day: +lastDay[1] }, rest: after.slice(lastDay[0].length) };
  return { first, last: first, rest: first.rest };
}

/**
 * `dates` are the dates that have sessions, and `from` is the first day that can still change.
 * Returns { byDate: Map(date → focus), past: [line], empty: [date with no session], unread: [{ line, why }], titles: [line] }.
 */
export function parseFocus(text, dates, from) {
  const out = { byDate: new Map(), past: [], empty: [], unread: [], titles: [] };
  const lines = String(text || '').split(/\r?\n/).map(plainLine).filter((x) => x.plain);
  const last = dates.reduce((a, b) => (b > a ? b : a), from);
  const refuse = (line, why) => out.unread.push({ line, why });
  const hasMonths = lines.some((x) => { const d = datesOf(x.plain); return d && d.first.month; });

  /* the year that puts the date nearest to today, when none is written */
  const dateFrom = ({ day, month, year }) => {
    const pad = (n) => String(n).padStart(2, '0');
    const write = (y) => y + '-' + pad(month) + '-' + pad(day);
    const valid = (d) => parseDate(d).getDate() === day;
    if (!month) {
      const fits = dates.filter((d) => +d.slice(8) === day && d >= from);
      const only = [...new Set(fits)];
      return only.length === 1 ? only[0] : '';
    }
    const thisYear = +from.slice(0, 4);
    const date = year ? write(year) : [thisYear - 1, thisYear, thisYear + 1].map(write).filter(valid)
      .sort((a, b) => Math.abs(parseDate(a) - parseDate(from)) - Math.abs(parseDate(b) - parseDate(from)))[0];
    return date && valid(date) ? date : '';
  };

  let under = []; // the dates the last line was about, for a focus written below them
  let started = false;
  let skipping = false; // the line above was past or unread, so what is under it is left out with it
  for (const { raw, plain } of lines) {
    const found = datesOf(plain);
    const isDate = found && (found.first.month || found.first.count || !hasMonths);
    if (!isDate) {
      if (!started) out.titles.push(raw);
      else if (!skipping) under.forEach((d) => out.byDate.set(d, [out.byDate.get(d), raw.replace(LABEL, '')].filter(Boolean).join(' · ')));
      continue;
    }
    started = true;
    skipping = true;
    under = [];
    if (found.first.count) { refuse(raw, 'write the date, such as "5 Jan"'); continue; }
    const first = dateFrom(found.first), end = dateFrom(found.last);
    if (!first || !end || end < first) { refuse(raw, found.first.month ? 'this date does not exist' : 'write the month beside the day'); continue; }
    const said = weekdaySaid(plain.replace(WEEK_N, ''));
    if (said && said !== DAYS[parseDate(first).getDay()]) { refuse(raw, say(first) + ' is a ' + fullDay(first)); continue; }
    if (end < from) { out.past.push(raw); continue; }

    /* the focus is cut from the line as it was written, so its own dashes and signs stay */
    const focus = clean(raw.slice(raw.length - found.rest.length).replace(/^[\s:,.()|\]\u2010-\u2015-]+/, '')
      .replace(WEEKDAY, (w) => (lower(w).slice(0, 3) === DAYS[parseDate(first).getDay()] ? '' : w)).replace(/^[\s:,.()|\]\u2010-\u2015-]+/, '').replace(LABEL, ''));
    const days = [];
    for (let d = first < from ? from : first; d <= end && d <= last; d = addDays(d, 1)) days.push(d);
    if (days.some((d) => out.byDate.has(d))) { refuse(raw, 'this date is already on a line above'); continue; }
    const used = days.filter((d) => dates.includes(d));
    if (!used.length) { out.empty.push(raw); continue; }
    used.forEach((d) => out.byDate.set(d, focus));
    under = used;
    skipping = false;
  }

  out.byDate.forEach((focus, d) => { if (!focus) { out.byDate.delete(d); refuse(say(d), 'no focus is written for this date'); } });
  return out;
}
