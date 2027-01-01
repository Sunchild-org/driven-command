import { useEffect, useState, useRef, useCallback, useMemo } from 'preact/hooks';
import { watchDoc, watchCol, watchGroup } from './db.js';
import { withPrayerCovers, addDays, today } from './util.js';

/**
 * Live document. Returns [data, loaded, sure, latest]. `sure` is false when there is no data only because this phone
 * has not downloaded it yet: never let someone edit an "empty" record then, or the real one is overwritten.
 * `latest` is false while this is only the phone's saved copy, which may be older than what others have done since.
 */
export function useDoc(path) {
  const [s, setS] = useState({ d: null, ok: false, sure: false, path });
  useEffect(() => {
    if (!path) { setS({ d: null, ok: true, sure: true, latest: true, path }); return; }
    setS({ d: null, ok: false, sure: false, path });
    return watchDoc(path, (d, info) => setS({ d, ok: true, sure: !(info && info.unsure), latest: !(info && info.fromCache), path }));
  }, [path]);
  /* on the first look at another record, the last one's data must not show under its name */
  return s.path === path ? [s.d, s.ok, s.sure, !!s.latest] : [null, false, false, false];
}

/**
 * Live collection with simple filters: [[field, op, value]]. Pass null to skip. Returns [list, loaded, complete].
 * `complete` is only worked out when asked for with `needAll`: the server has confirmed the whole list for these filters.
 */
export function useCol(col, filters, needAll) {
  const key = col == null ? null : col + JSON.stringify(filters || []);
  const [s, setS] = useState({ d: [], ok: false, key: '' });
  useEffect(() => {
    if (key == null) { setS({ d: [], ok: true, key, all: true }); return; }
    return watchCol(col, filters || [], (d, info) => setS({ d: d || [], ok: true, key, all: !(info && info.unsure) }), needAll);
  }, [key]);
  return [s.d, s.ok, s.key === key && !!s.all];
}

/**
 * Tasks that are still open, plus any changed in the last few days (so recently finished ones show too).
 * Two small queries instead of every task ever made. Returns [tasks, loaded].
 */
const OPEN = ['todo', 'doing', 'blocked'];
export function useRecentTasks(days = 3) {
  const cut = Math.floor((Date.now() - days * 864e5) / 864e5) * 864e5; // steady for a whole day, so the query is not re-sent
  const [a, okA] = useCol('tasks', [['status', 'in', OPEN]]);
  const [b, okB] = useCol('tasks', [['updatedAt', '>=', cut]]);
  const seen = new Set();
  const all = [];
  [...a, ...b].forEach((x) => { if (!seen.has(x.id)) { seen.add(x.id); all.push(x); } });
  return [all, okA && okB];
}

/** Open tasks only. */
export function useOpenTasks(enabled = true) {
  return useCol(enabled ? 'tasks' : null, [['status', 'in', OPEN]]);
}

/** Several documents at once, as { path: data }. Only the paths you ask for are read. */
export function useDocs(paths) {
  const key = paths.join('|');
  const [m, setM] = useState({});
  useEffect(() => {
    setM({});
    const subs = paths.map((p) => watchDoc(p, (d) => setM((x) => ({ ...x, [p]: d }))));
    return () => subs.forEach((u) => u && u());
  }, [key]);
  return m;
}

export function useGroup(name, filters) {
  const key = name == null ? null : name + JSON.stringify(filters || []);
  const [s, setS] = useState({ d: [], ok: false });
  useEffect(() => {
    if (key == null) { setS({ d: [], ok: true }); return; }
    return watchGroup(name, filters || [], (d) => setS({ d: d || [], ok: true }));
  }, [key]);
  return [s.d, s.ok];
}

/** Debounced callback; flushes on unmount and when the page is hidden so typed work is never lost. */
export function useDebounced(fn, ms = 500) {
  const t = useRef(null), last = useRef(null), fnRef = useRef(fn);
  fnRef.current = fn;
  const flush = useCallback(() => {
    if (t.current) { clearTimeout(t.current); t.current = null; const a = last.current; last.current = null; fnRef.current(...a); }
  }, []);
  useEffect(() => {
    const h = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', h);
    return () => { document.removeEventListener('visibilitychange', h); flush(); };
  }, []);
  return useMemo(() => {
    const later = (...a) => {
      last.current = a;
      clearTimeout(t.current);
      t.current = setTimeout(flush, ms);
    };
    later.cancel = () => { clearTimeout(t.current); t.current = null; };
    return later;
  }, [ms]);
}

/** Hash route: "#/programmes/abc?tab=x" -> { parts: ['programmes','abc'], q: {tab:'x'} } */
export function useRoute() {
  const read = () => {
    const h = location.hash.replace(/^#\/?/, '');
    const [p, qs] = h.split('?');
    return { parts: p ? p.split('/').map(decodeURIComponent) : [], q: Object.fromEntries(new URLSearchParams(qs || '')) };
  };
  const [r, setR] = useState(read);
  useEffect(() => {
    const h = () => { setR(read()); };
    addEventListener('hashchange', h);
    return () => removeEventListener('hashchange', h);
  }, []);
  return r;
}
export const go = (path) => { location.hash = '#/' + path; };

/** The time now, refreshed every 30 seconds (or `every` ms) so the screen keeps up without a tap. */
export function useNow(every = 30e3) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

/**
 * How many days ahead the home screens look. Operations plans two weeks ahead. Everyone else gets one week, because the
 * free plan counts every session loaded on every phone.
 */
export const daysAhead = (full) => (full ? 14 : 7);

/** The days the home screens load: from yesterday, because a night session may still be on. One shared query, so it is read once. */
export const homeDays = (full) => [['date', '>=', addDays(today(), -1)], ['date', '<=', addDays(today(), daysAhead(full))]];

/** Prayer-rota sessions, with covers applied (see withPrayerCovers). Same shape as useCol: [list, loaded]. */
export function usePrayers(filters, on = true, needAll = false) {
  const [list, ok, all] = useCol(on ? 'prayers' : null, filters, needAll);
  return [useMemo(() => list.map(withPrayerCovers), [list]), ok, all];
}

/** An event with the prayer-rota sessions that belong to it attached (read by planFor). */
export function useLinkedPrayer(prog) {
  const [list, , all] = usePrayers([['programmeId', '==', prog ? prog.id : '']], !!(prog && prog.id), true);
  return useMemo(() => (prog ? { ...prog, linkedPrayer: list, linkedReady: all } : prog), [prog, list, all]);
}
