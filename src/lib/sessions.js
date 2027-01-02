import { today, addDays, lower, clean, splitNames, slotId, isMeIn, iso, slotOf } from './util.js';
import { todayItems, clockMins, eventDates } from './plan.js';

/* A session is something a named person leads at a set time: a run-order item of an event, or a lead's slot in the prayer rota. */
export const atTime = (date, mins) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 0, mins); };
export const minsOf = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };

/** Every led session from today (and yesterday's late ones) to `days` ahead. Pass events (with their own board for today) and prayer sessions. */
export function sessionsFrom(progs, prayers, days = 2) {
  const t = today(), out = [];
  progs.forEach((p) => {
    if (!p.start || p.status === 'idea') return;
    eventDates(p).filter((d) => d >= addDays(t, -1) && d <= addDays(t, days)).forEach((d) => {
      const items = todayItems(p, { live: p.board }, d).items;
      const skipped = (p.board && p.board.date === d && p.board.skipped) || {}; // left out when the day was ended early
      const cm = clockMins(items);
      items.forEach((r, i) => {
        if (!clean(r.who) || cm[i] == null || r.prayer || skipped[r.id]) return; // prayer from the rota is counted below, from the rota itself
        /* a session led by several people ("Julius, Ada") is one entry for each of them, so each gets their own notice and reminder */
        splitNames(r.who).forEach((w) => out.push({
          key: p.id + '|' + d + '|' + r.id + '|' + lower(w), kind: 'event', ref: 'programmes/' + p.id, who: w, email: '',
          title: p.name === r.item ? p.name : p.name + ': ' + r.item, event: p.name, item: r.item, progId: p.id, itemId: r.id,
          date: d, time: r.time, end: r.end, at: atTime(d, cm[i]), day: iso(atTime(d, cm[i]))
        }));
      });
    });
  });
  (prayers || []).filter((s) => s.date >= addDays(t, -1) && s.date <= addDays(t, days)).forEach((s) => {
    const base = minsOf(s.start) || 0;
    const title = clean(s.title) || 'Prayer';
    const slot = (name, email, start, end, tag, oldTag) => {
      if (!clean(name)) return;
      let m = minsOf(start);
      if (m == null) m = base;
      if (m < base) m += 1440;
      const isHost = tag === 'host';
      const key = 'pr|' + s.id + '|' + lower(name) + '|';
      out.push({
        key: key + tag, oldKey: key + oldTag, kind: 'prayer', isHost, ref: 'prayers/' + s.id, who: name, email: lower(email),
        title: title + (isHost ? ' (host)' : ''), event: title, item: title, progId: s.programmeId || '',
        itemId: s.id + tag, oldItemId: s.id + oldTag,
        date: s.date, time: start || s.start, end, at: atTime(s.date, m), day: iso(atTime(s.date, m)),
        isTurn: !isHost && m > base // starts after the session itself: their turn, not the beginning
      });
    };
    (s.leads || []).forEach((l, i) => slot(l.name, l.email, l.start, l.end, slotId(l, i), 'l' + i));
    slot(s.host, s.hostEmail, s.start, s.end, 'host', 'host');
  });
  return withoutDoubles(out).sort((a, b) => a.at - b.at);
}

/** The same prayer can be on the rota and in an event's plan. The rota's own entry counts; the plan's copy for the same person and time is dropped. */
function withoutDoubles(list) {
  const slots = list.filter((s) => s.kind === 'prayer' && !s.isHost);
  return list.filter((s) => s.kind !== 'event' || !/prayer/i.test(s.title) && !String(s.itemId).startsWith('pr-') ||
    !slots.some((x) => x.at.getTime() === s.at.getTime() && (isMeIn(s.who, x.who) || isMeIn(x.who, s.who))));
}

/** The time of the slot a cover is about, as it is now. Times can change after someone covers. */
export function coverTime(doc, cover) {
  if (cover.itemId === doc.id + 'host') return doc.start;
  const slot = doc.leads ? slotOf(doc, cover) : todayItems(doc, { live: doc.board }, cover.date).items.find((r) => r.id === cover.itemId);
  return (slot && (slot.start || slot.time)) || (doc.leads && doc.start) || cover.time;
}

/** When a session ends: the planned end time, or 45 minutes after it starts when the plan has none. */
export const endOf = (s) => {
  const em = minsOf(s.end), sm = minsOf(s.time);
  const len = em != null && sm != null ? (em - sm + 1440) % 1440 : 0;
  return new Date(s.at.getTime() + (len > 0 && len <= 600 ? len : 45) * 60e3);
};

/** A prayer session that started yesterday and runs past midnight is still today's until it ends. */
export function isStillOn(session, now = new Date()) {
  const start = minsOf(session.start);
  const end = minsOf(session.end);
  if (start == null || end == null || end >= start) return false;
  return session.date === addDays(iso(now), -1) && now.getHours() * 60 + now.getMinutes() < end;
}

/** Today's prayer sessions, with last night's while it is still going. */
export const sessionsOn = (date, sessions, now = new Date()) =>
  sessions.filter((s) => s.date === date || (date === iso(now) && isStillOn(s, now)));

/** A given hour of the evening before `ms`; for a time late in the evening, that same evening. */
export function eveningBefore(ms, hour, min = 0) {
  const d = new Date(ms);
  if (d.getHours() < 12) d.setDate(d.getDate() - 1);
  d.setHours(hour, min, 0, 0);
  return d.getTime();
}

/** When everyone is asked to cover: 1 hour before, or 8pm the evening before when that would be in the night. */
export function coverOpensAt(at) {
  const hourBefore = at - 3600e3;
  const h = new Date(hourBefore).getHours();
  return h >= 23 || h < 6 ? eveningBefore(hourBefore, 20) : hourBefore;
}

/** Stretches of a session that no lead covers. A lead with no times covers the whole session. */
export function leadGaps(session) {
  const toM = (s) => { const m = /^(\d{1,2}):(\d{2})/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
  let a = toM(session.start), b = toM(session.end);
  const leads = (session.leads || []).filter((l) => clean(l.name));
  if (a == null || b == null) return [];
  if (b <= a) b += 1440;
  if (!leads.length) return [{ start: session.start, end: session.end, all: true }];
  if (leads.some((l) => toM(l.start) == null || toM(l.end) == null)) return [];
  const iv = leads.map((l) => {
    let x = toM(l.start), y = toM(l.end);
    if (x < a) x += 1440;
    if (y <= x) y += 1440;
    return [x, y];
  }).sort((p, q) => p[0] - q[0]);
  const f = (m) => { m = ((m % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const gaps = [];
  let cur = a;
  for (const [x, y] of iv) {
    if (x > cur) gaps.push({ start: f(cur), end: f(Math.min(x, b)) });
    cur = Math.max(cur, y);
    if (cur >= b) break;
  }
  if (cur < b) gaps.push({ start: f(cur), end: f(b) });
  return gaps.filter((g) => g.start !== g.end);
}
