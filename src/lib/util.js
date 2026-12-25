// Small shared helpers: ids, dates, money, text, WhatsApp links.

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const today = () => iso(new Date());
export const parseDate = (s) => (s ? new Date(s + 'T00:00') : null);
export const addDays = (s, n) => {
  const d = parseDate(s);
  if (!d) return '';
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const daysBetween = (a, b) => {
  const x = parseDate(a), y = parseDate(b);
  if (!x || !y) return null;
  return Math.round((y - x) / 864e5);
};
export const fmtDate = (s, opts) =>
  s ? parseDate(s).toLocaleDateString('en-GB', opts || { day: 'numeric', month: 'short', year: 'numeric' }) : '';
export const fmtShort = (s) => (s ? parseDate(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
export const fmtDay = (s) =>
  s ? parseDate(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
export const fmtLong = (s) =>
  s ? parseDate(s).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
export const monthName = (m) => new Date(2000, m, 1).toLocaleDateString('en-GB', { month: 'long' });

export const range = (p) => {
  if (!p || !p.start) return 'No date set';
  if (p.end && p.end !== p.start) {
    const a = parseDate(p.start), b = parseDate(p.end);
    if (a.getFullYear() === b.getFullYear()) return fmtShort(p.start) + ' to ' + fmtDate(p.end);
    return fmtDate(p.start) + ' to ' + fmtDate(p.end);
  }
  return fmtDate(p.start);
};

/** "in 3 days", "today", "2 days ago" */
export const rel = (s) => {
  const d = daysBetween(today(), s);
  if (d == null) return '';
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  if (d > 0) return d < 14 ? `in ${d} days` : `in ${Math.round(d / 7)} weeks`;
  return -d < 14 ? `${-d} days ago` : `${Math.round(-d / 7)} weeks ago`;
};

// Times as "HH:MM" strings
export const toMin = (s) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(s || '');
  return m ? +m[1] * 60 + +m[2] : null;
};
export const fromMin = (m) => {
  m = ((m % 1440) + 1440) % 1440;
  return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
};
export const hm = (s) => {
  const m = toMin(s);
  if (m == null) return '';
  const h = Math.floor(m / 60);
  return ((h % 12) || 12) + ':' + pad(m % 60) + (h >= 12 ? ' pm' : ' am');
};
export const span = (a, b) => (a && b ? hm(a) + ' to ' + hm(b) : hm(a) || hm(b));
/** signed minutes from planned to actual, handling midnight */
export const diffMin = (planned, actual) => {
  const x = toMin(planned), y = toMin(actual);
  if (x == null || y == null) return null;
  let d = y - x;
  if (d < -720) d += 1440;
  if (d > 720) d -= 1440;
  return d;
};
export const variance = (d) => (d == null ? '' : d === 0 ? 'on time' : (d > 0 ? '+' : '−') + Math.abs(d) + ' min');

// Money
export const num = (v) => {
  const x = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
  return isFinite(x) ? x : 0;
};
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const money = (n, cur = '₦') => {
  n = Math.round(n * 100) / 100;
  const a = Math.abs(n);
  const s = cur + a.toLocaleString('en-US', Number.isInteger(a) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n < 0 ? '(' + s + ')' : s;
};

export const plural = (n, w, pl) => n + ' ' + (n === 1 ? w : pl || w + 's');
export const clean = (s) => String(s || '').trim().replace(/\s+/g, ' ');
export const lower = (s) => clean(s).toLowerCase();
export const initials = (s) =>
  clean(s)
    .split(' ')
    .slice(0, 2)
    .map((x) => x[0] || '')
    .join('')
    .toUpperCase();

/** Normalise a Nigerian or international phone number for wa.me (digits only, country code). */
export const waNumber = (phone) => {
  let d = String(phone || '').replace(/[^0-9+]/g, '');
  if (!d) return '';
  if (d.startsWith('+')) return d.slice(1);
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('0') && d.length === 11) return '234' + d.slice(1);
  return d;
};
export const waLink = (phone, text) => {
  const n = waNumber(phone);
  return 'https://wa.me/' + n + '?text=' + encodeURIComponent(text);
};
export const openWA = (phone, text) => {
  window.open(waLink(phone, text), '_blank', 'noopener');
};

export const appUrl = () => location.origin + location.pathname;

export const download = (name, type, data) => {
  const u = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = u;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 2000);
};

export const slug = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'item';

export const byDate = (k = 'start') => (a, b) => String(a[k] || '9999').localeCompare(String(b[k] || '9999'));

export const copyText = async (t) => {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = t;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e2) {}
    ta.remove();
    return ok;
  }
};

/** Fill {placeholders} in a template string. */
export const fillTpl = (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));

/* ---- people in a team: any number, each with a title the owner chooses ---- */
const filled = (p) => p && (p.name || p.email || p.phone);
/** A team's people. Teams saved before the flexible list fall back to their old director and assistant boxes. */
export const teamPeople = (t) => {
  if (!t) return [];
  if (Array.isArray(t.people)) return t.people;
  return [['director', 'Director'], ['assistant', 'Assistant director']].filter(([k]) => filled(t[k])).map(([k, title]) => ({ id: 'legacy-' + k, title, name: t[k].name || '', phone: t[k].phone || '', email: t[k].email || '' }));
};
/** The person to contact for a team: whoever is titled director or lead, otherwise the first person. */
export const teamLead = (t) => { const ps = teamPeople(t).filter(filled); return ps.find((p) => /director|lead|head|chair|coordinator/i.test(p.title || '')) || ps[0] || null; };

/** "Julius, Fagoyinbo Temitayo & Ada" becomes three names. A session can be led by several people. */
export const splitNames = (who) => String(who || '').split(/,|&|\+|;|\/|\band\b/i).map((x) => x.trim()).filter(Boolean);

const HONORIFICS = ['sir', 'ma', 'mr', 'mrs', 'miss', 'bro', 'sis', 'pastor', 'pst', 'dr', 'prof', 'min', 'minister'];
const nameTokens = (x) => lower(x).replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !HONORIFICS.includes(w));
/** Is this person named in a "who leads" text like "Sir Daniel & Ma Nifemi."? */
/* Each person named must match fully: "Ada" matches Ada Obi, but "Ada Bello" does not match Ada Obi. A short name on either side still matches a longer one. */
export const isMeIn = (who, name) => {
  const segs = splitNames(who).map(nameTokens).filter((t) => t.length);
  return (Array.isArray(name) ? name : [name]).some((n) => {
    const mine = nameTokens(n);
    return mine.length > 0 && segs.some((t) => t.every((w) => mine.includes(w)) || mine.every((w) => t.includes(w)));
  });
};

/** The owner's "send a reminder" prompts come at 12 hours, 3 hours and 1 hour before a person's session. Returns 12, 3 or 1, or null when it is still more than 12 hours away. */
export const stageOf = (ms) => (ms <= 3600e3 ? 1 : ms <= 3 * 3600e3 ? 3 : ms <= 12 * 3600e3 ? 12 : null);

/** When someone cannot make a session and another director takes it, the cover is saved on the event as covers[key] = { from, name, ... }. */
export const coverKey = (date, itemId, from) => date + '_' + itemId + '_' + lower(from).replace(/[^a-z0-9]/g, '');
/** Swap the person who cannot make it for the one covering, in the "who leads it" text of one run-order item. */
export const withCover = (who, covers, date, itemId) => {
  if (!covers || !who) return who;
  const names = splitNames(who);
  const out = names.map((n) => { const c = covers[coverKey(date, itemId, n)]; return c && c.name ? c.name : n; });
  return out.some((n, i) => n !== names[i]) ? out.filter((n, i) => out.indexOf(n) === i).join(', ') : who;
};

/** Did this person take this session over from someone? Taking it is their confirmation. `docs` are the events and prayer sessions. */
export const tookOver = (docs, email, session) =>
  docs.some((d) => Object.values(d.covers || {}).some((c) => lower(c.email) === lower(email) && c.date === session.date && isForSession(c, session)));

/**
 * What identifies one lead's slot inside a prayer session. The slot's own id, so changing the order of
 * the leads changes nothing for anyone; older slots without an id still go by their position.
 */
export const slotId = (lead, i) => (lead && lead.id ? 'i' + lead.id : 'l' + i);
/** Does this answer or cover belong to this session? Answers saved before slots had ids used the position. */
export const isForSession = (saved, session) =>
  saved.itemId === session.itemId || (!!session.oldItemId && saved.itemId === session.oldItemId);

/** A prayer-rota session with its covers applied: whoever took over a lead or host slot shows in place of the person who could not make it. */
export const withPrayerCovers = (s) => {
  if (!s || !s.covers) return s;
  const leads = (s.leads || []).map((l, i) => {
    const c = s.covers[coverKey(s.date, s.id + slotId(l, i), l.name)] || s.covers[coverKey(s.date, s.id + 'l' + i, l.name)];
    return c ? { ...l, name: c.name, email: c.email || '' } : l;
  });
  const hc = s.host ? s.covers[coverKey(s.date, s.id + 'host', s.host)] : null;
  return { ...s, leads, host: hc ? hc.name : s.host, hostEmail: hc ? lower(hc.email) : '' };
};
