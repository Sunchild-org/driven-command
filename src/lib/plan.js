import { uid, clean, addDays, daysBetween } from './util.js';

/*
  The plan for one date of a programme.

  Order of preference:
    1. A "special day" set for exactly that date (e.g. a Prayerthon).
    2. The "usual day" run order of the programme.
    3. Whatever is in the Day log for that date (this is where imported
       Operations Hub events keep their sessions).
  Leaders set for that date in the Leaders grid replace the usual leader.
*/

export const isMulti = (p) => !!p && !!p.start && !!p.end && p.end > p.start;

export const eventDates = (p, cap = 60) => {
  if (!p || !p.start) return [];
  const n = Math.min((daysBetween(p.start, p.end || p.start) || 0) + 1, cap);
  return Array.from({ length: n }, (_, i) => addDays(p.start, i));
};

export function planFor(prog, priv, date) {
  const lead = (prog.leaders && prog.leaders[date]) || {};
  const special = (prog.specialDays || []).find((s) => s.date === date);
  const usual = (prog.runOrder || []).filter((r) => clean(r.item));
  let base, src;
  if (special && (special.items || []).some((r) => clean(r.item))) { base = special.items; src = 'special'; }
  else if (usual.length) { base = usual; src = 'usual'; }
  else {
    const d = ((priv && priv.days) || []).find((x) => x.date === date);
    base = d ? d.sessions.filter((s) => clean(s.title)).map((s) => ({ id: s.pid || s.id, time: s.ps, end: s.pe, item: s.title, who: s.who })) : [];
    src = 'daylog';
  }
  const items = base.filter((r) => clean(r.item)).map((r) => ({ ...r, who: lead[r.id] ? lead[r.id] : r.who || '', usualWho: r.who || '' }));
  /* A title typed for the date (e.g. Prayerthon), else the special day's name. */
  const title = clean((prog.dayTitles && prog.dayTitles[date]) || (special && special.label) || '');
  return { items, src, special, title };
}

/** Make sure the Day log has a day for `date` with one session per plan item. Returns the new days list. */
export function ensureDay(days, date, items, label) {
  const out = (days || []).slice();
  let di = out.findIndex((d) => d.date === date);
  if (di < 0) { out.push({ id: uid(), label: label || 'Day', date, sessions: [] }); di = out.length - 1; }
  const d = { ...out[di] };
  const ses = (d.sessions || []).filter((s) => clean(s.title) || s.as || s.ae).map((s) => ({ ...s }));
  items.forEach((r, i) => {
    const at = ses.findIndex((s) => s.pid === r.id || (!s.pid && s.title === r.item && s.ps === r.time));
    if (at < 0) ses.push({ id: uid(), pid: r.id, title: r.item, who: r.who || '', ps: r.time || '', pe: r.end || (items[i + 1] ? items[i + 1].time || '' : ''), as: '', ae: '', note: '' });
    else ses[at].pid = r.id;
  });
  d.sessions = ses;
  out[di] = d;
  return out;
}

/** Change one session of one day (found by plan item id). */
export function patchSession(days, date, itemId, patch) {
  return days.map((d) => (d.date !== date ? d : { ...d, sessions: d.sessions.map((s) => (s.pid === itemId ? { ...s, ...patch } : s)) }));
}
