/* The calendar robot's brain. Pure functions: no Google services in here, so they can be tested.
   It reuses the app's own plan code, so the robot and the app always agree on who leads what and when. */
import { sessionsFrom, endOf } from '../src/lib/sessions.js';
import { people, personFor } from '../src/lib/people.js';
import { withPrayerCovers, lower, clean } from '../src/lib/util.js';

const APP = 'https://sunchild-org.github.io/driven-command/';

/** Firestore's REST answer wraps every value in a type tag. This turns one document back into a plain object. */
export function decodeValue(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  return null;
}
export const decodeFields = (f) => { const o = {}; Object.keys(f || {}).forEach((k) => { o[k] = decodeValue(f[k]); }); return o; };
export const decodeDoc = (d) => ({ id: String(d.name || '').split('/').pop(), ...decodeFields(d.fields) });

/** Every invite that should exist right now: one per person per session that starts within the next `hours` (12), for people who have an email. */
export function wantedInvites({ settings, members, progs, prayers }, now = Date.now(), hours = 12) {
  const ppl = people(settings || { teams: [] }, members || []);
  const paused = new Set((members || []).filter((m) => m.active === false).map((m) => lower(m.email)));
  const published = (progs || []).filter((p) => p.published === true);
  const out = [], skipped = [];
  sessionsFrom(published, (prayers || []).map(withPrayerCovers), 2).forEach((s) => {
    if (s.at.getTime() < now - 30 * 60e3) return; // already over
    if (s.at.getTime() > now + hours * 3600e3) return; // not time yet: the invite goes out 12 hours before
    const p = personFor(s.who, s.email, ppl);
    if (!p || !clean(p.email) || paused.has(p.email)) { skipped.push(s.who); return; }
    out.push({
      key: s.key + '|' + p.email, oldKey: (s.oldKey || s.key) + '|' + p.email, email: p.email, who: s.who,
      title: s.title,
      start: s.at.getTime(), end: endOf(s).getTime(),
      description: 'You are ' + (s.isHost ? 'hosting' : 'leading') + ' this session. Planned in Driven Command: ' + APP + '\nTimes can change. This invite updates itself when the plan does.'
    });
  });
  return { wanted: out, skipped: [...new Set(skipped)] };
}

/** Compare what is on the calendar with what should be there. Past sessions are never touched. */
export function planSync(existing, wanted, now = Date.now()) {
  const have = new Map(existing.map((e) => [e.key, e]));
  const eventFor = (w) => have.get(w.key) || have.get(w.oldKey); // invites made before slots had ids are kept, not sent again
  const kept = new Set(wanted.map(eventFor).filter(Boolean));
  const create = wanted.filter((w) => !eventFor(w));
  const update = wanted
    .map((w) => ({ w, e: eventFor(w) }))
    .filter(({ w, e }) => e && (e.start !== w.start || e.end !== w.end || e.title !== w.title))
    .map(({ w, e }) => ({ ...w, eventId: e.eventId }));
  const remove = existing.filter((e) => !kept.has(e) && e.start > now);
  return { create, update, remove };
}
export const hasChanges = (plan) => plan.create.length + plan.update.length + plan.remove.length > 0;
