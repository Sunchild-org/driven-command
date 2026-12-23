import { today, addDays, lower, clean, splitNames, slotId } from './util.js';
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
      const cm = clockMins(items);
      items.forEach((r, i) => {
        if (!clean(r.who) || cm[i] == null) return;
        /* a session led by several people ("Julius, Ada") is one entry for each of them, so each gets their own notice and reminder */
        splitNames(r.who).forEach((w) => out.push({ key: p.id + '|' + d + '|' + r.id + '|' + lower(w), kind: 'event', ref: 'programmes/' + p.id, who: w, title: p.name === r.item ? p.name : p.name + ': ' + r.item, event: p.name, item: r.item, progId: p.id, itemId: r.id, date: d, time: r.time, end: r.end, at: atTime(d, cm[i]) }));
      });
    });
  });
  (prayers || []).filter((s) => s.date >= addDays(t, -1) && s.date <= addDays(t, days)).forEach((s) => {
    const base = minsOf(s.start) || 0;
    const title = clean(s.title) || 'Prayer';
    const slot = (name, start, end, tag, oldTag) => {
      if (!clean(name)) return;
      let m = minsOf(start);
      if (m == null) m = base;
      if (m < base) m += 1440;
      const isHost = tag === 'host';
      const key = 'pr|' + s.id + '|' + lower(name) + '|';
      out.push({
        key: key + tag, oldKey: key + oldTag, kind: 'prayer', isHost, ref: 'prayers/' + s.id, who: name,
        title: title + (isHost ? ' (host)' : ''), event: title, item: title, progId: s.programmeId || '',
        itemId: s.id + tag, oldItemId: s.id + oldTag,
        date: s.date, time: start || s.start, end, at: atTime(s.date, m)
      });
    };
    (s.leads || []).forEach((l, i) => slot(l.name, l.start, l.end, slotId(l, i), 'l' + i));
    slot(s.host, s.start, s.end, 'host', 'host');
  });
  return out.sort((a, b) => a.at - b.at);
}

/** When a session ends: the planned end time, or 45 minutes after it starts when the plan has none. */
export const endOf = (s) => {
  const em = minsOf(s.end), sm = minsOf(s.time);
  const len = em != null && sm != null ? (em - sm + 1440) % 1440 : 0;
  return new Date(s.at.getTime() + (len > 0 && len <= 600 ? len : 45) * 60e3);
};
