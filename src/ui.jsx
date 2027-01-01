import { createContext } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { useDebounced } from './lib/hooks.js';

export const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

/* ---------- icons (stroke icons, 24px grid) ---------- */
const P = {
  today: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4',
  tasks: 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 3h6v4H9zM9 14l2 2 4-4',
  chart: 'M3 3v18h18M8 17v-5M13 17V8M18 17v-7',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  year: 'M4 5h16v15H4zM4 9h16M8 3v4M16 3v4M8 13h2M12 13h2M16 13h1M8 16h2M12 16h2',
  prog: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2zM13 5v2M13 11v2M13 17v2',
  rhythm: 'M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4.1 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3a2.5 2.5 0 0 0 2.5 2.5z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  team: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.3a3 3 0 0 1 0 5.4M18 14c2 .7 3 2.8 3 6',
  lib: 'M4 4h5a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-5a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h6z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  plus: 'M12 5v14M5 12h14',
  back: 'M15 18l-6-6 6-6',
  chev: 'M9 18l6-6-6-6',
  x: 'M18 6 6 18M6 6l12 12',
  check: 'M20 6 9 17l-5-5',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  wa: 'M3 21l1.6-4.8A8.5 8.5 0 1 1 8 19.6zM9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 .9a4 4 0 0 1-2.3-2.3l.9-1-1-2z',
  up: 'M12 19V5M5 12l7-7 7 7',
  down: 'M12 5v14M19 12l-7 7-7-7',
  trash: 'M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  print: 'M6 9V3h12v6M6 18H4v-7h16v7h-2M7 14h10v7H7z',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
  download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  note: 'M4 4h16v12H8l-4 4z',
  swap: 'M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-7 8-7s8 3 8 7',
  logo: 'M12 7.5V22M8 11h8M5 15a7 7 0 0 0 14 0M3 13l2 2M21 13l-2 2'
};
export const Icon = ({ n, size }) => (
  <svg viewBox="0 0 24 24" width={size || 24} height={size || 24} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {n === 'logo' && <circle cx="12" cy="5" r="2.5" />}
    <path d={P[n]} />
  </svg>
);

/* ---------- fields that save themselves ---------- */
/** Text input bound to a stored value. Keeps local text while typing; saves after a pause and on blur. */
export function Text({ label, value, onSave, type = 'text', placeholder, multiline, className, rows, inputMode, disabled, autoFocus, hint, list, style, 'aria-label': ariaLabel }) {
  const [v, setV] = useState(value == null ? '' : value);
  const focused = useRef(false);
  const save = useDebounced((x) => onSave && onSave(x), 600);
  useEffect(() => { if (!focused.current) setV(value == null ? '' : value); }, [value]);
  const props = {
    value: v, placeholder, className, disabled, autoFocus, inputMode, list, style, 'aria-label': ariaLabel,
    onInput: (e) => { setV(e.target.value); save(e.target.value); },
    onFocus: () => { focused.current = true; },
    onBlur: (e) => { focused.current = false; save.cancel(); if (String(e.target.value) !== String(value == null ? '' : value)) onSave && onSave(e.target.value); }
  };
  const ctl = multiline ? <textarea rows={rows || 3} {...props} /> : <input type={type} {...props} />;
  if (!label) return ctl;
  return <label class="f">{label}{ctl}{hint && <div class="tiny mute" style="margin-top:4px">{hint}</div>}</label>;
}

export function Select({ label, value, options, onSave, className, disabled }) {
  const ctl = (
    <select class={className} value={value == null ? '' : value} disabled={disabled} onChange={(e) => onSave(e.target.value)}>
      {options.map((o) => {
        const [k, l] = Array.isArray(o) ? o : [o, o];
        return <option value={k}>{l}</option>;
      })}
    </select>
  );
  if (!label) return ctl;
  return <label class="f">{label}{ctl}</label>;
}

export const Toggle = ({ label, on, onChange, hint, disabled }) => (
  <div class={'toggle' + (on ? ' on' : '')} role="switch" aria-checked={!!on} tabIndex={0}
    onClick={() => !disabled && onChange(!on)} onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !disabled && (e.preventDefault(), onChange(!on))}>
    <span class="sw" />
    <span class="grow"><span class="b6">{label}</span>{hint && <div class="small mute">{hint}</div>}</span>
  </div>
);

/** A row of tabs that scrolls sideways: the chosen one is always brought into view. */
function useChosenInView(value) {
  const row = useRef(null);
  useEffect(() => {
    const on = row.current && row.current.querySelector('.on');
    if (!on) return;
    const { left, right } = on.getBoundingClientRect(), box = row.current.getBoundingClientRect();
    if (left < box.left + 16 || right > box.right - 16) row.current.scrollLeft += left - box.left - (box.width - on.offsetWidth) / 2;
  }, [value]);
  return row;
}

export function Seg({ value, options, onChange, className }) {
  const row = useChosenInView(value);
  return (
    <div class={'seg ' + (className || '')} role="tablist" ref={row}>
      {options.map(([k, l]) => (
        <button type="button" role="tab" aria-selected={k === value} class={k === value ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>
      ))}
    </div>
  );
}

export function Tabs({ value, options, onChange }) {
  const row = useChosenInView(value);
  return (
    <div class="tabs noprint" role="tablist" ref={row}>
      {options.map(([k, l]) => (
        <button type="button" role="tab" aria-selected={k === value} class={k === value ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>
      ))}
    </div>
  );
}

export const Empty = ({ title, children }) => (
  <div class="empty"><b>{title}</b>{children}</div>
);

export const Sec = ({ title, count, children }) => (
  <div class="sec"><h2>{title}</h2>{count != null && <span class="count">{count}</span>}<span class="sp" />{children}</div>
);

/* The page behind stays still while any sheet is open. They are kept in a list, because one sheet can open another. */
const openSheets = [];
const holdPage = (sheet) => {
  openSheets.push(sheet);
  document.body.style.overflow = 'hidden';
  addBackStep();
  return () => {
    openSheets.splice(openSheets.indexOf(sheet), 1);
    /* the second tap of a double tap must not land on whatever was under the sheet */
    document.body.classList.add('just-closed');
    setTimeout(() => document.body.classList.remove('just-closed'), 400);
    if (openSheets.length) return;
    document.body.style.overflow = '';
    setTimeout(dropBackStep, 50); // a moment later, in case closing it opened another sheet or another page
  };
};

/*
  The phone's Back button closes the open sheet instead of leaving the page. While any sheet is open there is one extra
  step in the browser's history, with the same address: Back uses up that step, and the sheet on top closes.
*/
let isDropping = false;
const onBackStep = () => !!(history.state && history.state.sheet);
const addBackStep = () => { if (!onBackStep()) history.pushState({ sheet: true }, ''); };
const dropBackStep = () => {
  if (openSheets.length || !onBackStep()) return;
  isDropping = true;
  history.back();
};
addEventListener('popstate', () => {
  const wasOurs = isDropping;
  isDropping = false;
  const top = openSheets[openSheets.length - 1];
  if (!top || onBackStep()) return;
  if (!wasOurs) {
    if (document.activeElement) document.activeElement.blur(); // saves the box being typed in, as a tap outside does
    top.close();
  }
  setTimeout(() => { if (openSheets.length) addBackStep(); }, 50); // another sheet is still open under it
});

/** Bottom sheet modal. */
export function Sheet({ title, onClose, children }) {
  const closeNow = useRef(onClose);
  closeNow.current = onClose;
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && closeNow.current();
    addEventListener('keydown', k);
    const release = holdPage({ close: () => closeNow.current() });
    return () => { removeEventListener('keydown', k); release(); };
  }, []);
  return (
    <div class="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div class="grab" />
        <div class="row"><h2 class="grow" style="margin:4px 0 12px">{title}</h2><button class="icon" aria-label="Close" onClick={onClose}><Icon n="x" /></button></div>
        {children}
      </div>
    </div>
  );
}

/** A button that asks for a second tap instead of a blocking browser dialog. */
export function Confirm({ children, onYes, className, confirmText }) {
  const [ask, setAsk] = useState(false);
  const askedAt = useRef(0);
  /* a double tap is one tap: the second must come after the question has been seen */
  const tap = () => {
    if (!ask) { askedAt.current = performance.now(); setAsk(true); return; }
    if (performance.now() - askedAt.current < 500) return;
    setAsk(false);
    onYes();
  };
  useEffect(() => { if (ask) { const t = setTimeout(() => setAsk(false), 4000); return () => clearTimeout(t); } }, [ask]);
  return (
    <button type="button" class={(className || 'btn dng') + (ask ? ' pri' : '')} onClick={tap}>
      {ask ? confirmText || 'Tap again to confirm' : children}
    </button>
  );
}

export const StatusBadge = ({ s }) => {
  const m = { todo: ['Not started', ''], doing: ['In progress', 'warn'], done: ['Done', 'good'], blocked: ['Blocked', 'bad'] }[s] || ['Not started', ''];
  return <span class={'badge ' + m[1]}>{m[0]}</span>;
};

export const YearBadge = ({ s }) => {
  const m = { idea: ['Idea', ''], approved: ['Approved', 'gold'], prep: ['In prep', 'warn'], done: ['Done', 'good'], reviewed: ['Reviewed', 'good'] }[s] || ['Idea', ''];
  return <span class={'badge ' + m[1]}>{m[0]}</span>;
};

export const Meter = ({ pc }) => <div class="meter"><i style={{ width: (pc || 0) + '%' }} /></div>;

/* ---------- toasts ---------- */
let toastFn = () => {};
export const toast = (msg, bad) => toastFn(msg, bad);
export function Toaster() {
  const [t, setT] = useState(null);
  useEffect(() => {
    let h;
    toastFn = (msg, bad) => { setT({ msg, bad }); clearTimeout(h); h = setTimeout(() => setT(null), bad ? 5000 : 2600); };
  }, []);
  return t ? <div class={'toast' + (t.bad ? ' bad' : '')} role="status">{t.msg}</div> : null;
}

/** Small reorder/delete controls for list rows. */
export const RowTools = ({ i, n, onMove, onDel }) => (
  <span class="row" style="gap:0">
    <button class="icon" aria-label="Move up" disabled={i === 0} onClick={() => onMove(i, -1)}><Icon n="up" /></button>
    <button class="icon" aria-label="Move down" disabled={i === n - 1} onClick={() => onMove(i, 1)}><Icon n="down" /></button>
    {onDel && <button class="icon" aria-label="Remove" onClick={() => onDel(i)}><Icon n="trash" /></button>}
  </span>
);

/** Array helpers for editing lists immutably. */
export const arr = {
  set: (a, i, v) => a.map((x, j) => (j === i ? { ...x, ...v } : x)),
  del: (a, i) => a.filter((_, j) => j !== i),
  move: (a, i, d) => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return b; [b[i], b[j]] = [b[j], b[i]]; return b; }
};
