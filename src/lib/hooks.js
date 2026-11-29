import { useEffect, useState, useRef, useCallback } from 'preact/hooks';
import { watchDoc, watchCol, watchGroup } from './db.js';

/** Live document. Returns [data, loaded]. */
export function useDoc(path) {
  const [s, setS] = useState({ d: null, ok: false });
  useEffect(() => {
    if (!path) { setS({ d: null, ok: true }); return; }
    setS((x) => ({ ...x, ok: false }));
    return watchDoc(path, (d) => setS({ d, ok: true }));
  }, [path]);
  return [s.d, s.ok];
}

/** Live collection with simple filters: [[field, op, value]]. Pass null to skip. */
export function useCol(col, filters) {
  const key = col == null ? null : col + JSON.stringify(filters || []);
  const [s, setS] = useState({ d: [], ok: false });
  useEffect(() => {
    if (key == null) { setS({ d: [], ok: true }); return; }
    return watchCol(col, filters || [], (d) => setS({ d: d || [], ok: true }));
  }, [key]);
  return [s.d, s.ok];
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
  return useCallback((...a) => {
    last.current = a;
    clearTimeout(t.current);
    t.current = setTimeout(flush, ms);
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
