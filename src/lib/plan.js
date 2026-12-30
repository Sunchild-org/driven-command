import { uid, clean, addDays, daysBetween, iso, withCover, toMin, fromMin } from './util.js';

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

/** Prayer-rota sessions that belong to this event become run-order items: one per lead, or one for the session. */
export function prayerItems(sessions, date) {
  return (sessions || []).filter((s) => s.date === date).sort((a, b) => (a.start || '').localeCompare(b.start || '')).flatMap((s) => {
    const title = clean(s.title) || 'Prayer';
    const leads = (s.leads || []).filter((l) => clean(l.name));
    if (!leads.length) return [{ id: 'pr-' + s.id, time: s.start || '', end: s.end || '', item: title, who: clean(s.host) || clean(s.moderator) || '', usualWho: '', prayer: true, sid: s.id }];
    return leads.map((l, i) => ({ id: 'pr-' + s.id + '-' + (l.id || i), time: l.start || s.start || '', end: l.end || '', item: title, who: l.name, usualWho: l.name, prayer: true, sid: s.id }));
  });
}
/**
 * The items in the order they happen, whatever order they were typed in. Going back more than 12 hours means the clock
 * passed midnight (23:00, then 00:30); going back less means the item was added in the wrong place (20:00, then 17:30).
 * An item with no time stays after the one it follows.
 */
export function inOrder(items) {
  let day = 0, before = null, at = -1, overnightEnd = null;
  const placed = items.map((r, i) => {
    const m = toMin(r.time);
    if (m != null) {
      const followsNight = overnightEnd != null && m >= overnightEnd && m <= overnightEnd + 180 && m < before; // 18:00 to 06:00, then 06:00
      if (before != null && (before - m > 720 || followsNight)) day += 1440;
      else if (before != null && m - before > 720 && day) day -= 1440;
      before = m;
      at = m + day;
      const end = toMin(r.end);
      overnightEnd = end != null && end < m && end - m + 1440 <= 720 ? end : null; // 19:00 to 18:00 is a mistake, not a night
    }
    return { r, i, at };
  });
  return placed.sort((a, b) => a.at - b.at || a.i - b.i).map((x) => x.r);
}
/** The event's saved lists put in time order, as { runOrder, specialDays } with only what changes. The robot reads them as saved. */
export function sortedPlan(prog) {
  const isSorted = (list) => inOrder(list).every((r, i) => r === list[i]);
  const out = {};
  const usual = prog.runOrder || [], special = prog.specialDays || [];
  if (!isSorted(usual)) out.runOrder = inOrder(usual);
  if (special.some((d) => !isSorted(d.items || []))) out.specialDays = special.map((d) => ({ ...d, items: inOrder(d.items || []) }));
  return out;
}
/** Put prayer items into the day in time order. A plan item that is the same prayer session (named prayer, same start) is replaced. */
function mergePrayer(items, pr) {
  const starts = new Set(pr.map((x) => x.time));
  const keep = items.filter((r) => !(/prayer/i.test(r.item) && starts.has(r.time)));
  return inOrder([...keep, ...pr]);
}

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
  let items = inOrder(base.filter((r) => clean(r.item))).map((r) => ({ ...r, who: withCover(lead[r.id] ? lead[r.id] : r.who || '', prog.covers, date, r.id), usualWho: r.who || '' }));
  const pr = prayerItems(prog.linkedPrayer, date);
  if (pr.length) items = mergePrayer(items, pr);
  /* A title typed for the date (e.g. Prayerthon), else the special day's name. */
  const title = clean((prog.dayTitles && prog.dayTitles[date]) || (special && special.label) || '');
  return { items, src, special, title };
}

/** When an item is planned to end: its own end, or the start of the next item at a later time. */
const plannedEnd = (items, i) => {
  if (items[i].end) return items[i].end;
  const next = items.slice(i + 1).find((x) => x.time && x.time !== items[i].time);
  return next ? next.time : '';
};

/** Make sure the Day log has a day for `date` with one session per plan item. Returns the new days list. */
export function ensureDay(days, date, items, label, base) {
  const bs = base || items;
  const out = (days || []).slice();
  let di = out.findIndex((d) => d.date === date);
  if (di < 0) { out.push({ id: uid(), label: label || 'Day', date, sessions: [] }); di = out.length - 1; }
  const d = { ...out[di] };
  const ses = (d.sessions || []).filter((s) => clean(s.title) || s.as || s.ae || s.own).map((s) => ({ ...s }));
  items.forEach((r, i) => {
    const at = ses.findIndex((s) => s.pid === r.id || (!s.pid && s.title === r.item && s.ps === r.time));
    /* planned times always come from the plan; items added or re-timed in Adjust today have no planned time */
    const bi = bs.findIndex((x) => x.id === r.id), b = bi >= 0 ? bs[bi] : null;
    if (at < 0) ses.push({ id: uid(), pid: r.id, title: r.item, who: r.who || '', ps: b ? b.time || '' : '', pe: b ? plannedEnd(bs, bi) : '', as: '', ae: '', note: '' });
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

/* ---- changing the order of a day while it runs ---- */

/** The order set in "Adjust today". Prayer from the rota is never frozen in it: whoever has the slot now, at its time now, is shown. */
function ownOrder(prog, saved, date) {
  const items = saved.filter((r) => clean(r.item));
  const rota = prog.linkedPrayer || [];
  const useRota = (!!prog.linkedPrayer && prog.linkedReady !== false) || (rota.length > 0 && !items.some((r) => r.prayer));
  return inOrder(useRota ? [...items.filter((r) => !r.prayer), ...prayerItems(rota, date)] : items);
}

/** Today's list: the plan, unless Live mode has adjusted it for today. */
export function todayItems(prog, priv, date) {
  const p = planFor(prog, priv, date);
  /* the owner's own live data, or the board the owner shares with directors */
  const lv = priv && priv.live && priv.live.date === date ? priv.live : prog && prog.board && prog.board.date === date ? prog.board : null;
  if (!lv) return { ...p, adjusted: false };
  /* "Led by someone else" alone does not freeze the order: the plan is still followed, with the new name on that item */
  const isOwnOrder = Array.isArray(lv.items) && lv.adjusted !== false;
  const items = isOwnOrder ? ownOrder(prog, lv.items, date) : p.items;
  return { ...p, adjusted: isOwnOrder, items: items.map((r) => ({ ...r, who: withCover((lv.who && lv.who[r.id]) || r.who, prog.covers, date, r.id) })) };
}

const lengthOf = (a, next) => {
  const s = toMin(a.time), e = toMin(a.end), n = next ? toMin(next.time) : null;
  if (s != null && e != null) return (e - s + 1440) % 1440;
  if (s != null && n != null) return (n - s + 1440) % 1440;
  return null;
};

/** Swap item i with the one after it. Each keeps its own length, and the times are worked out again. */
export function swapNext(items, i) {
  if (i < 0 || i >= items.length - 1) return items;
  const a = items[i], b = items[i + 1], after = items[i + 2];
  const start = toMin(a.time);
  const out = items.slice();
  if (start == null) { out[i] = b; out[i + 1] = a; return out; }
  const lenA = lengthOf(a, b), lenB = lengthOf(b, after);
  const nb = { ...b, time: fromMin(start), end: b.end && lenB != null ? fromMin(start + lenB) : b.end ? b.end : '' };
  const aStart = lenB != null ? start + lenB : toMin(b.time) != null ? toMin(b.time) : start;
  const na = { ...a, time: fromMin(aStart), end: a.end && lenA != null ? fromMin(aStart + lenA) : a.end ? a.end : '' };
  out[i] = nb; out[i + 1] = na;
  return out;
}

/** Push every item from index `from` onwards later (or earlier) by `mins`. */
export function shiftFrom(items, from, mins) {
  return items.map((r, i) => {
    if (i < from || r.prayer) return r; // the prayer rota keeps its own times
    const s = toMin(r.time), e = toMin(r.end);
    return { ...r, time: s != null ? fromMin(s + mins) : r.time, end: e != null ? fromMin(e + mins) : r.end };
  });
}

/** Item start times in minutes, counting past midnight: a time earlier than the one before it is the next morning (+24h). */
export function clockMins(items) {
  let prev = null, add = 0;
  return items.map((r) => {
    const m = toMin(r.time);
    if (m == null) return null;
    if (prev != null && m + add < prev) add += 1440;
    prev = m + add;
    return prev;
  });
}
/** Index of the item that should be running now by the clock (-1 before the first). */
export function clockIndex(items, nowMin) {
  let cur = -1;
  clockMins(items).forEach((m, i) => { if (m != null && m <= nowMin) cur = i; });
  return cur;
}

/* ---- an event day that runs past midnight ---- */
const covers = (p, d) => !!(p && p.start && p.start <= d && (p.end || p.start) >= d);
const EARLY = 12; // before noon, a night programme that is still going is still that day

/** Is this event running right now? Until its end that includes yesterday's event unless Live was ended. */
export function runningNow(p, priv, now = new Date()) {
  const d = liveDate(p, priv, now);
  return covers(p, d) && p.status !== 'idea';
}
/** The date Live mode and the Live card should work on: today, or yesterday in the small hours of a night programme. */
export function liveDate(p, priv, now = new Date()) {
  const t = iso(now);
  if (now.getHours() < EARLY) {
    const y = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    const own = priv && priv.live;
    const lv = own && own.date === y ? own : p.board && p.board.date === y ? p.board : null;
    /* anything recorded for today replaced last night's record, so its "ended" mark is gone and today has begun */
    const startedToday = (!!own && own.date === t) || (!!p.board && p.board.date === t);
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (covers(p, y) && lv && lv.ended && !startedToday) {
      const end = toMin(lv.ended);
      const first = clockMins(todayItems(p, lv ? { ...priv, live: lv } : priv, y).items).find((m) => m != null);
      const isPastMidnight = end != null && first != null && end < first; // not a morning that ended at 8:00
      if (isPastMidnight && end < EARLY * 60 && nowMin >= end && nowMin - end <= FINISH_GRACE) return y; // ended a moment ago: "Undo end" is still there
    }
    if (covers(p, y) && !(lv && lv.ended) && !startedToday) {
      /* only while yesterday's own order is still going: later than planned, pushed back in "Adjust today" or kept live all count.
         Otherwise midnight is simply a new day (the next day of a several-day event, for example). */
      const end = expectedEnd(todayItems(p, lv ? { ...priv, live: lv } : priv, y).items, lv);
      const until = end == null ? -1 : Math.max(end + FINISH_GRACE, lv && lv.keepUntil != null ? +lv.keepUntil : -1);
      if (until > nowMin + 1440) return y;
    }
  }
  return t;
}
/** Minutes since the start of that date, so 12:30am of the next day is 1470. */
export function minutesOn(date, now = new Date()) {
  return now.getHours() * 60 + now.getMinutes() + (iso(now) === date ? 0 : 1440);
}

/**
 * Move an old "Series days" list into the event's plan: the daily topic becomes the day title, the lead becomes the leader of the
 * usual session, questions and the reminder tick go to the day's notes, and headcounts become attendance records.
 * Returns { prog, attendance } patches. Nothing is deleted from the old list.
 */
export function mergeSeries(prog, priv) {
  const series = (priv && priv.series) || [];
  let runOrder = (prog.runOrder || []).filter((r) => clean(r.item));
  if (!runOrder.length) runOrder = [{ id: uid(), time: '', end: '', item: 'Daily session', who: '' }];
  const sid = runOrder[0].id;
  const dayTitles = { ...(prog.dayTitles || {}) }, leaders = { ...(prog.leaders || {}) }, dayInfo = { ...(prog.dayInfo || {}) };
  const att = (priv.attendance || []).slice();
  series.forEach((d) => {
    if (!d.date) return;
    if (clean(d.topic) && !dayTitles[d.date]) dayTitles[d.date] = d.topic;
    if (clean(d.lead)) leaders[d.date] = { ...(leaders[d.date] || {}), [sid]: leaders[d.date] && leaders[d.date][sid] ? leaders[d.date][sid] : d.lead };
    dayInfo[d.date] = { ...(dayInfo[d.date] || {}), questions: (dayInfo[d.date] && dayInfo[d.date].questions) || d.quiz || '', reminded: !!(d.reminder || (dayInfo[d.date] && dayInfo[d.date].reminded)) };
    const n = parseInt(d.headcount, 10);
    if (n > 0 && !att.some((a) => a.id === 'series-' + d.date)) att.push({ id: 'series-' + d.date, label: clean(d.topic) || 'Day', date: d.date, total: String(n), peak: String(n), source: 'Headcount', from: 'series' });
  });
  att.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  return { prog: { runOrder, dayTitles, leaders, dayInfo, seriesMerged: true }, attendance: att };
}

/** How the day really ran against the plan, from the Day log. Null when no real times were recorded. */
export function dayLogTiming(priv, grace = 5) {
  const days = ((priv && priv.days) || []).filter((d) => (d.sessions || []).some((s) => s.as));
  if (!days.length) return null;
  /* minutes from the day's first planned start, so the order of the list and midnight do not matter; up to 4 hours early counts as early */
  const measure = (day) => {
    const planned = inOrder((day.sessions || []).map((x) => ({ ...x, time: x.ps }))).filter((x) => toMin(x.ps) != null);
    if (!planned.length) return null;
    const base = toMin(planned[0].ps);
    const from = (t) => { const m = toMin(t); return m == null ? null : ((m - base + 240 + 1440) % 1440) - 240; };
    const list = (k, only = () => true) => day.sessions.filter(only).map((x) => from(x[k])).filter((x) => x != null);
    /* the item that started last says whether the day has ended: until it has an end time, nobody knows */
    const begun = day.sessions.filter((x) => from(x.as) != null).sort((a, b) => from(b.as) - from(a.as))[0];
    return { ps: list('ps'), pe: list('pe'), as: list('as', (x) => x.ps), ae: list('ae'), over: !!begun && !!begun.ae };
  };
  const first = measure(days[0]), last = measure(days[days.length - 1]);
  const start = first && first.as.length ? Math.min(...first.as) - Math.min(...first.ps) : null;
  const end = last && last.over && last.pe.length ? Math.max(...last.ae) - Math.max(...last.pe) : null;
  const signed = (plan, act) => { const a = toMin(plan), b = toMin(act); return a == null || b == null ? null : ((b - a + 720 + 1440) % 1440) - 720; };
  const late = days.flatMap((d) => d.sessions.filter((s) => s.as && s.ps).map((s) => signed(s.ps, s.as))).filter((x) => x != null);
  const worst = late.length ? Math.max(...late) : 0;
  const say = (d, what) => d == null ? '' : d === 0 ? what + ' on time' : what + ' ' + Math.abs(d) + ' min ' + (d > 0 ? 'late' : 'early');
  return { start, end, startOk: start == null ? null : Math.abs(start) <= grace, endOk: end == null ? null : end <= grace, worst, text: [say(start, 'Started'), say(end, 'ended')].filter(Boolean).join(', ') };
}

/**
 * Keep a Day log day in step with the Plan. Sessions that came from an old plan item and have no real times yet are dropped
 * (for example the usual day once a special day replaces it); new plan items are added; planned times follow the plan.
 * Sessions with real times, and ones typed by hand, are never removed.
 */
export function followPlan(days, date, items) {
  if (!date || !items || !items.length) return days;
  const ids = new Set(items.map((r) => r.id));
  const had = (days || []).some((d) => d.date === date);
  let out = (days || []).map((d) => d.date !== date ? d : { ...d, sessions: (d.sessions || []).filter((s) => !s.pid || ids.has(s.pid) || s.as || s.ae || s.skip) });
  out = ensureDay(out, date, items, '', items);
  return out.map((d) => {
    if (d.date !== date) return d;
    const planned = (s) => { const i = items.findIndex((r) => r.id === s.pid); if (i < 0) return s; const r = items[i];
      return { ...s, ps: r.time || '', pe: plannedEnd(items, i), ...(s.as || s.ae ? {} : { title: r.item, who: r.who || '' }) }; };
    const ses = d.sessions.map(planned);
    const base = toMin(items[0].time); // a day runs from its first item, so 00:30 after a 21:00 start comes last, but a day that starts at 00:00 starts there
    const at = (s) => { const m = toMin(s.ps); return m == null || base == null ? 9999 : (m - base + 1440) % 1440; };
    return { ...d, sessions: ses.map((s, i) => [s, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map((x) => x[0]) };
  });
}

/* ---- the end of a programme day ---- */
export const FINISH_GRACE = 30; // minutes after the expected end before the day counts as finished by itself

/**
 * When the day is expected to end, in minutes from the start of its date (can pass 1440 for a night programme).
 * The planned end of the last item, moved later by how late things are running (the latest started item's delay),
 * or, once the last item has started, its real start plus its planned length.
 */
export function expectedEnd(items, live) {
  const mins = clockMins(items);
  const li = mins.reduce((at, m, i) => (m == null ? at : i), -1); // "Closing" with no time at the end says nothing about when the day ends
  if (li < 0) return null;
  const last = items[li];
  const len = toMin(last.end) != null ? (toMin(last.end) - toMin(last.time) + 1440) % 1440 : 60;
  const started = (live && live.started) || {};
  const shift = (i) => { const st = toMin(started[items[i].id]); if (st == null || mins[i] == null) return 0; return ((st - (mins[i] % 1440) + 1440 + 720) % 1440) - 720; };
  /* an untimed item after it, once started, gets an hour */
  const extra = items.slice(li + 1).map((r) => toMin(started[r.id])).filter((m) => m != null)
    .map((m) => mins[li] + ((m - (mins[li] % 1440) + 720 + 1440) % 1440) - 720 + 60);
  let delay = 0;
  items.forEach((r, i) => { if (started[r.id] && mins[i] != null) delay = shift(i); });
  const end = mins[li] + (started[last.id] ? shift(li) : Math.max(0, delay)) + len;
  return Math.max(end, ...extra);
}

/**
 * Is the day over? Ended by a tap, or (when nobody tapped End) the clock has passed the expected end plus the grace.
 * "Keep it live" (live.keepUntil) pushes that out. Returns { done, by: 'tap' | 'clock' | null, at }.
 */
export function finishState(items, live, nowMin) {
  if (live && live.ended) return { done: true, by: 'tap', at: live.ended };
  const end = expectedEnd(items, live);
  if (end == null) return { done: false, by: null, at: '' };
  const keep = live && live.keepUntil != null ? +live.keepUntil : -1;
  const done = nowMin >= Math.max(end + FINISH_GRACE, keep);
  return { done, by: done ? 'clock' : null, at: done ? fromMin(end % 1440) : '' };
}
