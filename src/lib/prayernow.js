import { clean } from './util.js';
import { atTime, minsOf } from './sessions.js';
import { sharedTimes } from './rota.js';

/** A session's lead slots as minutes from midnight of its own date, so a slot after midnight comes after the evening ones. */
function timedSlots(session) {
  const start = minsOf(session.start);
  const leads = (session.leads || []).filter((l) => clean(l.name) && l.start && l.end);
  return sharedTimes(leads).map((slot) => {
    let from = minsOf(slot.start);
    let to = minsOf(slot.end);
    if (from < start) {
      from += 1440;
      to += 1440;
    }
    if (to <= from) to += 1440;
    return { ...slot, from, to };
  });
}

/** Minutes from midnight of the session's date to now. */
const minutesSince = (date, now) => (now - atTime(date, 0)) / 60e3;

/**
 * Where a prayer session stands right now, or null when it is not on.
 * { leads, until, next }: who leads now, when their time ends, and the slot after them.
 * It follows the rota, so it cannot know who is really on the call.
 */
export function prayerNow(session, now = new Date()) {
  const start = minsOf(session.start);
  let end = minsOf(session.end);
  if (!session.date || start == null || end == null) return null;
  if (end <= start) end += 1440;
  const at = minutesSince(session.date, now);
  if (at < start || at >= end) return null;

  const slots = timedSlots(session).sort((a, b) => a.from - b.from);
  const current = slots.filter((s) => s.from <= at && at < s.to);
  const next = slots.find((s) => s.from > at) || null;
  if (current.length) {
    const soonest = current.reduce((a, b) => (b.to < a.to ? b : a));
    return { leads: current.flatMap((s) => s.leads), until: soonest.end, next };
  }
  /* leads without times share the whole session */
  const untimed = (session.leads || []).filter((l) => clean(l.name) && !l.start);
  return { leads: untimed, until: untimed.length ? session.end : '', next };
}

/** For one slot on the day's timeline: 'now', 'past' or ''. */
export function slotState(session, slot, now = new Date()) {
  const own = timedSlots(session).find((s) => s.start === slot.start && s.end === slot.end);
  if (!own) return '';
  const at = minutesSince(session.date, now);
  if (at >= own.to) return 'past';
  return at >= own.from ? 'now' : '';
}
