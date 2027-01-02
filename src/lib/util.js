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
/** "Ada", "Ada and Ben", "Ada, Ben and Chidi" */
export const andList = (names) => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]);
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
  d = d.replace(/^\+/, '').replace(/^00/, '').replace(/\+/g, '');
  if (d.startsWith('2340')) return '234' + d.slice(4); // +234 0803…
  if (d.startsWith('0') && d.length === 11) return '234' + d.slice(1);
  if (/^[789]\d{9}$/.test(d)) return '234' + d; // 803… without its 0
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

/** An email as it must be saved: no capitals, spaces or the invisible marks that copied contacts carry. '' when it is not an email. */
export const cleanEmail = (e) => {
  const x = lower(e).replace(/[\s\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '');
  return /^[^@]+@[^@]+\.[^@]+$/.test(x) ? x : '';
};
/** How to greet someone: "Ada Obi" is Ada, and "Sis. Joy Ade" is Sis. Joy, not "Sis.". */
export const firstName = (name) => {
  const parts = clean(name).split(' ');
  let n = 0;
  while (n < parts.length - 1 && titlesIn(parts[n]).length) n++;
  return parts.slice(0, n + 1).join(' ');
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
/* Accents and dots are dropped, not turned into gaps, so "Adéọlá" is adeola and never just "ad". */
const words = (x) => lower(x).normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
export const nameTokens = (x) => words(x).filter((w) => !HONORIFICS.includes(w));
export const titlesIn = (x) => words(x).filter((w) => HONORIFICS.includes(w));
/** Is this person named in a "who leads" text like "Sir Ronald & Ma Kelechi."? */
/* Each person named must match fully: "Ada" matches Ada Obi, but "Ada Bello" does not match Ada Obi. A short name on either side still matches a longer one,
   but "Sis. Joy Ade" is not "Pastor Ade": a longer name with another title is another person. */
export const isMeIn = (who, name) => {
  const segs = splitNames(who).filter((s) => nameTokens(s).length);
  return (Array.isArray(name) ? name : [name]).some((n) => {
    const mine = nameTokens(n);
    const myTitles = titlesIn(n);
    return mine.length > 0 && segs.some((s) => {
      const t = nameTokens(s), theirs = titlesIn(s);
      const isOtherTitle = theirs.length > 0 && myTitles.length > 0 && !theirs.some((w) => myTitles.includes(w));
      return t.every((w) => mine.includes(w)) || (mine.every((w) => t.includes(w)) && !isOtherTitle);
    });
  });
};

/** The owner's "send a reminder" prompts come at 12 hours, 3 hours and 1 hour before a person's session. Returns 12, 3 or 1, or null when it is still more than 12 hours away. */
export const stageOf = (ms) => (ms <= 3600e3 ? 1 : ms <= 3 * 3600e3 ? 3 : ms <= 12 * 3600e3 ? 12 : null);

/** When someone cannot make a session and another director takes it, the cover is saved on the event as covers[key] = { from, name, ... }. */
export const coverKey = (date, itemId, from) => date + '_' + itemId + '_' + lower(from).replace(/[^a-z0-9]/g, '');
/** The saved covers for one name in one slot. The same person can be covered more than once ("..._ada", then "..._ada_2"). */
const coversFor = (covers, date, ids, name) => {
  const keys = ids.map((id) => coverKey(date, id, name));
  return Object.entries(covers || {})
    .filter(([k, c]) => c && c.name && keys.some((base) => k === base || k.startsWith(base + '_')))
    .map(([, c]) => c)
    .sort((a, b) => (a.at || 0) - (b.at || 0));
};
/**
 * Who has a slot now, starting from the name on the plan. A cover can itself be covered: Ada cannot make it and
 * Ben takes it, then Ben cannot make it and Cy, or Ada herself, takes it. Each step must be later than the one before,
 * so it always ends with the newest and never goes round in circles.
 * `ids` are the slot's id and, for older covers, its position. Returns the last cover, or null when nobody took over.
 */
export const lastCover = (covers, date, ids, name, after = -1) => {
  let last = null;
  for (let who = name, since = after; who;) {
    const next = coversFor(covers, date, ids, who).find((c) => (c.at || 0) > since);
    if (!next) break;
    last = next;
    who = next.name;
    since = next.at || 0;
  }
  return last;
};
/** Swap the person who cannot make it for the one covering, in the "who leads it" text of one run-order item. */
export const withCover = (who, covers, date, itemId) => {
  if (!covers || !who) return who;
  const names = splitNames(who);
  const out = names.map((n) => { const c = lastCover(covers, date, [itemId], n); return c ? c.name : n; });
  return out.some((n, i) => n !== names[i]) ? out.filter((n, i) => out.indexOf(n) === i).join(', ') : who;
};
/** The person who took this cover has since been covered too, so it no longer says who has the session. */
export const isSuperseded = (covers, cover) => !!lastCover(covers, cover.date, [cover.itemId], cover.name, cover.at || 0);

/** Did this person take this session over from someone? Taking it is their confirmation. `docs` are the events and prayer sessions. */
export const tookOver = (docs, email, session) =>
  docs.some((d) => Object.values(d.covers || {}).some((c) => c && lower(c.email) === lower(email) && c.date === session.date && isForSession(c, session)));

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
    const c = lastCover(s.covers, s.date, [s.id + slotId(l, i), s.id + 'l' + i], l.name);
    return c ? { ...l, name: c.name, email: c.email || '' } : l;
  });
  const hc = s.host ? lastCover(s.covers, s.date, [s.id + 'host'], s.host) : null;
  return { ...s, leads, host: hc ? hc.name : s.host, hostEmail: hc ? lower(hc.email) : '' };
};

/** The covers saved for one slot of a prayer session, oldest first: [[key, cover], ...]. */
export const slotCovers = (s, tag, oldTag = tag) =>
  Object.entries(s.covers || {})
    .filter(([, c]) => c && (c.itemId === s.id + tag || c.itemId === s.id + oldTag))
    .sort((a, b) => a[1].at - b[1].at);

/** The rota as it was planned, before anyone covered. Used when a session is copied to another day: a cover is for one day only. */
export const withoutCovers = (s) => {
  const { covers, hostEmail, ...rest } = s;
  if (!covers) return rest;
  const leads = (s.leads || []).map((l, i) => {
    const first = slotCovers(s, slotId(l, i), 'l' + i)[0];
    return first ? { ...l, name: first[1].from, email: first[1].fromEmail || '' } : l;
  });
  const host = slotCovers(s, 'host')[0];
  return { ...rest, leads, host: host ? host[1].from : s.host };
};

/**
 * What to save on a prayer session when a cover is undone. Normally the plan still holds the first person, so removing the
 * cover is enough. If the session was edited after the cover, the plan holds the person who covered: the first person goes back in.
 * If someone else altogether has been put on the slot since, they stay.
 */
export const undoOnRota = (s, key) => {
  const cover = s.covers[key];
  const covers = { ...s.covers };
  delete covers[key];
  const goesBack = (id, name) => {
    const now = (lastCover(covers, s.date, [cover.itemId, id], name) || { name }).name;
    return lower(now) !== lower(cover.from) && lower(name) === lower(cover.name);
  };
  if (cover.itemId === s.id + 'host') return goesBack(cover.itemId, s.host) ? { host: cover.from } : {};
  const at = (s.leads || []).findIndex((l, i) => cover.itemId === s.id + slotId(l, i) || cover.itemId === s.id + 'l' + i);
  if (at < 0 || !goesBack(s.id + slotId(s.leads[at], at), s.leads[at].name)) return {};
  return { leads: s.leads.map((l, i) => (i === at ? { ...l, name: cover.from, email: cover.fromEmail || '' } : l)) };
};

/** Does a session's end look like a mistake? 22:00 to 21:00 is; 23:30 to 00:30 only runs past midnight. */
export const endsWrong = (start, end) => {
  const a = toMin(start), b = toMin(end);
  return a != null && b != null && (a === b || (b - a + 1440) % 1440 > 720);
};

/** The lead's slot a cover is about. */
export const slotOf = (s, cover) => (s.leads || []).find((x, i) => cover.itemId === s.id + slotId(x, i) || cover.itemId === s.id + 'l' + i);

/** Who has the slot a cover is about, on a session with its covers applied. '' when the slot or the day is gone. */
export const holderOf = (s, cover) => {
  if (s.date !== cover.date) return '';
  if (cover.itemId === s.id + 'host') return s.host || '';
  const l = slotOf(s, cover);
  return l ? l.name : '';
};

/**
 * Where to save a new cover for `cover.from`, decided on the newest copy of the session or event: { key, at }, or
 * { taken: name } when someone has taken it since. `at` is always later than every cover there, whatever the phone's clock says.
 */
export const placeCover = (doc, cover) => {
  const covers = doc.covers || {};
  const all = Object.values(covers).filter(Boolean);
  if (doc.leads) {
    const holder = holderOf(withPrayerCovers({ ...doc, id: doc.id }), cover);
    if (lower(holder) !== lower(cover.from)) return { taken: holder || 'someone else' };
  }
  const got = Math.max(-1, ...all.filter((c) => c.itemId === cover.itemId && c.date === cover.date && lower(c.name) === lower(cover.from)).map((c) => c.at || 0));
  const newer = lastCover(covers, cover.date, [cover.itemId], cover.from, got);
  if (newer) return { taken: newer.name };
  const base = coverKey(cover.date, cover.itemId, cover.from);
  let key = base;
  for (let n = 2; covers[key]; n++) key = base + '_' + n;
  return { key, at: Math.max(cover.at, ...all.map((c) => (c.at || 0) + 1)) };
};
