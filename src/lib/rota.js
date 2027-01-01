/* Prayer rota helpers. Pure (no database), so they can be tested. */
import { parseDate, toMin, fromMin } from './util.js';

export { parseByDate, parseList, OWN_TIMES } from './schedule.js';

/**
 * Which leads each date gets when planning a run of sessions. `turns` are the pasted lines, each a list of leads.
 *   mode 'date':  from a by-date schedule (only the dates listed)
 *   mode 'turns': one line per date, in order; the turn follows the date, so a date that is
 *                 skipped (already on the rota) never pushes the names after it onto the wrong day
 *   mode 'all':   every lead on every date
 * Returns [{ date, leads: [..] }] for the dates that will be created (existing dates left out).
 */
export function planRota({ dates, turns = [], mode, byDate, existing = new Set() }) {
  let rows;
  if (mode === 'date' && byDate) rows = byDate.rows;
  else if (mode === 'turns' && turns.length) rows = dates.map((d, i) => ({ date: d, leads: turns[i % turns.length] }));
  else rows = dates.map((d) => ({ date: d, leads: turns.flat() }));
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
  const share = (x) => (x >= oldLen ? newLen : Math.round((x * newLen) / oldLen / step) * step);
  const moved = place(share);
  /* nobody is left with no time at all: a slot too short to keep its share is measured to the minute */
  const isEmpty = (l) => l.start && l.end && l.start === l.end && newLen < 1440;
  if (!moved.some(isEmpty)) return moved;
  return place((x) => (x >= oldLen ? newLen : Math.round((x * newLen) / oldLen)));
}

/**
 * A dated schedule cut into sessions by its own times. Times that follow on are one session; a break starts another:
 * "6am-8am Ada, 4pm-5pm Ben, 5pm-6pm Chidi" is a session at 6 am and one at 4 pm.
 * Returns [{ date, start, end, title, host, moderator, leads }], earliest first.
 */
export function sessionsByTime(rows) {
  return rows.flatMap((row) => {
    let blocks = [];
    row.leads.forEach(({ title, ...lead }) => {
      let from = toMin(lead.start), to = toMin(lead.end);
      if (to <= from) to += 1440;
      if (from === 0 && blocks.some((b) => b.to === 1440)) { // carries on past midnight
        from += 1440;
        to += 1440;
      }
      const joins = (b) => from <= b.to && to >= b.from && (b.title || '') === (title || '');
      const touching = blocks.filter(joins);
      blocks = blocks.filter((b) => !joins(b));
      blocks.push({
        from: Math.min(from, ...touching.map((b) => b.from)),
        to: Math.max(to, ...touching.map((b) => b.to)),
        title: title || '',
        leads: [...touching.flatMap((b) => b.leads), { lead, from }]
      });
    });
    return blocks.sort((a, b) => a.from - b.from).map((b) => ({
      date: row.date, start: fromMin(b.from), end: fromMin(b.to), title: b.title, host: row.host, moderator: row.moderator,
      leads: b.leads.sort((x, y) => x.from - y.from).map((x) => x.lead)
    }));
  });
}

/** Leads who have the same time, together: [{ start, end, leads: [..] }], in order. A lead with no time stands alone. */
export function sharedTimes(leads) {
  const slots = [];
  (leads || []).forEach((lead) => {
    const same = lead.start && slots.find((s) => s.start === lead.start && s.end === lead.end);
    if (same) same.leads.push(lead);
    else slots.push({ start: lead.start, end: lead.end, leads: [lead] });
  });
  return slots;
}

/** Sessions on these weekdays (0 = Sunday). */
export const onWeekdays = (sessions, days) => sessions.filter((s) => days.includes(parseDate(s.date).getDay()));
