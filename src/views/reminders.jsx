import { useState, useEffect } from 'preact/hooks';
import { useApp, Icon, toast } from '../ui.jsx';
import { useCol, usePrayers } from '../lib/hooks.js';
import { setDoc } from '../lib/db.js';
import { P, saveProg, sessionMessage } from '../lib/model.js';
import { getDoc, patchDoc, DELETE } from '../lib/db.js';
import { today, addDays, hm, span, openWA, lower, clean, fmtDay, download, splitNames, stageOf, coverKey } from '../lib/util.js';
import { todayItems, clockMins, eventDates } from '../lib/plan.js';
import { isMeIn } from './during.jsx';
import { people } from './tasks.jsx';

/* A session is something a named person leads at a set time: a run-order item of an event, or a lead's slot in the prayer rota. */
const atTime = (date, mins) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 0, mins); };
const minsOf = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };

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
        splitNames(r.who).forEach((w) => out.push({ key: p.id + '|' + d + '|' + r.id + '|' + lower(w), kind: 'event', ref: P.prog(p.id), who: w, title: p.name === r.item ? p.name : p.name + ': ' + r.item, event: p.name, item: r.item, progId: p.id, itemId: r.id, date: d, time: r.time, end: r.end, at: atTime(d, cm[i]) }));
      });
    });
  });
  (prayers || []).filter((s) => s.date >= addDays(t, -1) && s.date <= addDays(t, days)).forEach((s) => {
    const base = minsOf(s.start) || 0;
    const slot = (name, start, end, tag) => {
      if (!clean(name)) return;
      let m = minsOf(start); if (m == null) m = base; if (m < base) m += 1440;
      out.push({ key: 'pr|' + s.id + '|' + lower(name) + '|' + tag, kind: 'prayer', ref: P.prayer(s.id), who: name, title: (clean(s.title) || 'Prayer') + (tag === 'host' ? ' (host)' : ''), event: clean(s.title) || 'Prayer', item: clean(s.title) || 'Prayer', progId: s.programmeId || '', itemId: s.id + tag, date: s.date, time: start || s.start, end, at: atTime(s.date, m) });
    };
    (s.leads || []).forEach((l, i) => slot(l.name, l.start, l.end, 'l' + i));
    slot(s.host, s.start, s.end, 'host');
  });
  return out.sort((a, b) => a.at - b.at);
}
const confId = (s, email) => (s.progId || 'x') + '_' + s.date + '_' + s.itemId + '_' + lower(email);
const LEVELS = [[10 * 60e3, '10m', 'in 10 minutes or less'], [60 * 60e3, '1h', 'within the hour'], [6 * 3600e3, '6h', 'in a few hours'], [24 * 3600e3, '24h', 'in the next 24 hours']];
const levelOf = (ms) => { for (const [lim, k] of LEVELS) if (ms <= lim) return k; return null; };
const until = (ms) => { const m = Math.round(ms / 60e3); if (m < 1) return 'now'; if (m < 60) return 'in ' + m + ' min'; const h = Math.floor(m / 60); return 'in ' + h + ' hour' + (h > 1 ? 's' : '') + (m % 60 >= 10 && h < 6 ? ' ' + (m % 60) + ' min' : ''); };

function useWorld() {
  const { director, full, leaderOn, email } = useApp();
  const t = today();
  const ok = director || full || leaderOn;
  const [progs] = useCol(ok ? 'programmes' : null, director ? [['published', '==', true]] : [['start', '>=', addDays(t, -60)]]);
  const [prayers] = usePrayers([['date', '>=', addDays(t, -1)]], ok);
  const [conf] = useCol(ok ? 'confirmations' : null, full ? [['date', '>=', addDays(t, -1)]] : [['email', '==', email]]);
  return { progs, prayers, conf };
}
const useNow = (every = 30000) => { const [n, setN] = useState(Date.now()); useEffect(() => { const h = setInterval(() => setN(Date.now()), every); return () => clearInterval(h); }, []); return n; };

/** A banner for the person who leads something soon: 24 hours, 6 hours, 1 hour and 10 minutes before. They can answer "I'm ready" or "Can't make it". */
export function SessionNotice() {
  const { name, names, email } = useApp();
  const { progs, prayers, conf } = useWorld();
  const now = useNow();
  const [, bump] = useState(0);
  const mine = sessionsFrom(progs, prayers, 2).filter((s) => isMeIn(s.who, names));
  const next = mine.find((s) => s.at - now > -3 * 60e3 && s.at - now <= 24 * 3600e3 && !dismissed(s, levelOf(Math.max(0, s.at - now))));
  if (!next) return null;
  const ms = Math.max(0, next.at - now), lv = levelOf(ms);
  const mineConf = conf.find((c) => c.id === confId(next, email) || (c.progId === (next.progId || 'x') && c.date === next.date && c.itemId === next.itemId && lower(c.email) === lower(email)));
  const answer = async (status) => {
    await setDoc(P.confirm(confId(next, email)), { email: lower(email), name, progId: next.progId || 'x', date: next.date, itemId: next.itemId, item: next.title, status, at: Date.now() });
    toast(status === 'ready' ? 'Thank you. Operations can see you are ready.' : 'Operations has been told you cannot make it.');
  };
  const more = mine.filter((s) => s !== next && s.at - now > 0 && s.at - now <= 24 * 3600e3).length;
  return (
    <div class={'snotice lv-' + lv} role="status">
      <div class="row" style="align-items:flex-start">
        <Icon n="bell" />
        <span class="grow"><b>{next.title}</b><div class="small">You lead this {until(ms)} · {fmtDay(next.date)}{next.time ? ', ' + span(next.time, next.end) : ''}{more ? ' · ' + more + ' more soon' : ''}</div></span>
        <button class="icon" aria-label="Dismiss" onClick={() => { dismiss(next, lv); bump((x) => x + 1); }}><Icon n="x" /></button>
      </div>
      {mineConf && mineConf.status === 'cant' ? <div class="small" style="margin-top:6px">You told Operations you cannot make it. <button class="lnk" onClick={() => answer('ready')}>I can now</button></div>
        : mineConf ? <div class="small" style="margin-top:6px">✓ You said you are ready. <button class="lnk" onClick={() => answer('cant')}>Can't make it</button></div>
        : <div class="btns" style="margin-top:8px"><button class="btn sm pri" onClick={() => answer('ready')}>I'm ready</button><button class="btn sm" onClick={() => answer('cant')}>Can't make it</button></div>}
    </div>
  );
}
/** For directors and Setman: someone cannot make a session that starts within the hour, and the first person to tap takes it. */
export function CoverNotice() {
  const { email, names, doer } = useApp();
  const { progs, prayers } = useWorld();
  const [cants] = useCol(doer ? 'confirmations' : null, [['status', '==', 'cant']]);
  const [, bump] = useState(0);
  const now = useNow(30000);
  const [busy, setBusy] = useState(false);
  const sessions = sessionsFrom(progs, prayers, 1).filter((s) => s.at - now <= 3600e3 && s.at - now > -60e3);
  const hits = [];
  cants.filter((c) => lower(c.email) !== email).forEach((c) => {
    const s = sessions.find((x) => (x.progId || 'x') === c.progId && x.date === c.date && x.itemId === c.itemId && isMeIn(x.who, [c.name]));
    if (s && !isMeIn(s.who, names) && !hits.some((h) => h.s.key === s.key)) hits.push({ c, s });
  });
  /* the person who could not make it is told who took over */
  const forYou = [];
  [...progs, ...prayers].forEach((p) => Object.entries(p.covers || {}).forEach(([k, c]) => { if (lower(c.fromEmail) === email && c.date >= today() && !dismissed({ key: k }, 'cv')) forYou.push({ ...c, k }); }));
  if (!hits.length && !forYou.length) return null;
  const take = async (h) => {
    if (busy) return; setBusy(true);
    try {
      const fresh = await getDoc(h.s.ref);
      const covers = (fresh && fresh.covers) || {};
      const key = coverKey(h.s.date, h.s.itemId, h.s.who);
      if (covers[key]) { toast('Already taken by ' + covers[key].name + '.', true); return; }
      await patchDoc(h.s.ref, { covers: { ...covers, [key]: { from: h.s.who, fromEmail: lower(h.c.email), name: names[0], email, at: Date.now(), item: h.s.title, date: h.s.date, itemId: h.s.itemId, time: h.s.time || '', event: h.s.event, ref: h.s.ref } } });
      toast('You are now leading ' + h.s.title + '.');
    } catch (e) { toast('Someone else may have taken it first. Check again.', true); } finally { setBusy(false); }
  };
  return [...forYou.slice(0, 2).map((c) => (
    <div class="snotice" key={c.k}>
      <div class="row" style="align-items:flex-start">
        <Icon n="bell" />
        <span class="grow"><b>{c.name} is leading {c.item} for you</b><div class="small">{fmtDay(c.date)}{c.time ? ', ' + hm(c.time) : ''}. You are off the hook.</div></span>
        <button class="icon" aria-label="Dismiss" onClick={() => { dismiss({ key: c.k }, 'cv'); bump((x) => x + 1); }}><Icon n="x" /></button>
      </div>
    </div>
  )), ...(doer ? hits.slice(0, 2) : []).map((h) => (
    <div class="snotice cover" key={h.s.key}>
      <div class="row" style="align-items:flex-start">
        <Icon n="bell" />
        <span class="grow"><b>{h.s.who} can't make it</b><div class="small">{h.s.title} · {h.s.time ? hm(h.s.time) + ' · ' : ''}{until(Math.max(0, h.s.at - now))}. First to tap leads it.</div></span>
      </div>
      <div class="btns" style="margin-top:8px"><button class="btn sm pri" disabled={busy} onClick={() => take(h)}>I'll take it</button></div>
    </div>
  ))];
}

const dkey = (s, lv) => 'dc-n-' + s.key + '-' + lv;
const dismissed = (s, lv) => { try { return localStorage.getItem(dkey(s, lv)) === '1'; } catch (e) { return false; } };
const dismiss = (s, lv) => { try { localStorage.setItem(dkey(s, lv), '1'); } catch (e) { /* private mode */ } };

/** For the owner and co-owner: who to remind, who has not said they are ready, and who cannot make it. */
export function OwnerReminders() {
  const { settings, members, email } = useApp();
  const { progs, prayers, conf } = useWorld();
  const now = useNow(60000);
  const ppl = people(settings, members);
  const all = sessionsFrom(progs, prayers, 2).filter((s) => s.at - now > -3 * 60e3);
  const person = (s) => ppl.find((x) => lower(x.name) === lower(s.who)) || ppl.find((x) => x.name && isMeIn(s.who, x.name));
  const answerOf = (s, p) => p && conf.find((c) => lower(c.email) === lower(p.email) && c.date === s.date && c.itemId === s.itemId && c.progId === (s.progId || 'x'));
  const cant = all.filter((s) => { const p = person(s); const a = answerOf(s, p); return a && a.status === 'cant'; });
  const soon = all.filter((s) => s.at - now <= 12 * 3600e3);
  const notReady = soon.filter((s) => { const p = person(s); return p && !answerOf(s, p); });
  const prog = (s) => progs.find((p) => p.id === s.progId);
  const sentStage = (s) => { const info = (prog(s) && prog(s).dayInfo && prog(s).dayInfo[s.date]) || {}; const v = info.sent && info.sent[lower(s.who)]; return v === true ? 12 : v || (info.reminded ? 12 : null); };
  const dueStage = (s) => stageOf(s.at - now);
  const unsent = all.filter((s) => { const st = dueStage(s); return s.kind === 'event' && st != null && (sentStage(s) == null || sentStage(s) > st) && person(s) && person(s).phone; });
  const covered = [];
  [...progs, ...prayers].forEach((p) => Object.entries(p.covers || {}).forEach(([k, c]) => { if (c.date >= addDays(today(), -1)) covered.push({ ...c, k }); }));
  covered.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const undo = (c) => patchDoc(c.ref, { ['covers.' + c.k]: DELETE }).then(() => toast('Back to ' + c.from + '.'));
  if (!cant.length && !notReady.length && !unsent.length && !covered.length) return null;
  const send = (s) => {
    const p = person(s), pr = prog(s); if (!p) return;
    const info = (pr && pr.dayInfo && pr.dayInfo[s.date]) || {};
    openWA(p.phone, sessionMessage(settings, { name: p.name, event: s.title, date: s.date, time: s.time ? span(s.time, s.end) : '', questions: info.questions || '' }));
    if (pr && s.kind === 'event') saveProg(pr.id, { dayInfo: { ...(pr.dayInfo || {}), [s.date]: { ...info, sent: { ...(info.sent || {}), [lower(s.who)]: dueStage(s) || 1 } } } });
  };
  const row = (s, tone) => (
    <div class="li static" key={s.key}>
      <span class="grow"><span class="t">{s.who}</span><div class="s">{s.title} · {fmtDay(s.date)}{s.time ? ', ' + hm(s.time) : ''} · {until(Math.max(0, s.at - now))}{tone !== 'cant' && dueStage(s) ? ' · ' + dueStage(s) + '-hour reminder' : ''}</div></span>
      {tone === 'cant' ? <span class="badge bad">Can't make it</span> : person(s) && person(s).phone ? <button class="btn sm wa" onClick={() => send(s)}><Icon n="wa" />Message</button> : null}
    </div>
  );
  return (
    <div style="margin-top:14px">
      {covered.length > 0 && <><h2>Covered ({covered.length})</h2><div class="list">{covered.map((c) => <div class="li static" key={c.k}><span class="grow"><span class="t">{c.name} is leading {c.item}</span><div class="s">Took over from {c.from} · {fmtDay(c.date)}{c.time ? ', ' + hm(c.time) : ''}</div></span><button class="btn sm" onClick={() => undo(c)}>Undo</button></div>)}</div></>}
      {cant.length > 0 && <><h2 style="color:var(--bad)">Can't make it ({cant.length})</h2><div class="list">{cant.map((s) => row(s, 'cant'))}</div></>}
      {unsent.length > 0 && <><h2>Reminders to send ({unsent.length})</h2><div class="list">{unsent.slice(0, 6).map((s) => row(s))}</div></>}
      {notReady.length > 0 && <><h2>Not confirmed yet ({notReady.length})</h2><p class="small mute" style="margin:-6px 0 8px">Sessions in the next 12 hours where the leader has not tapped "I'm ready".</p><div class="list">{notReady.slice(0, 6).map((s) => row(s))}</div></>}
    </div>
  );
}

/** One calendar file with all of a person's coming sessions and four alarms each (24 hours, 6 hours, 1 hour, 10 minutes before). */
export function CalendarButton() {
  const { names } = useApp();
  const { progs, prayers } = useWorld();
  const mine = sessionsFrom(progs, prayers, 30).filter((s) => isMeIn(s.who, names) && s.at > Date.now());
  if (!mine.length) return null;
  const f = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + 'T' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '00';
  const esc = (x) => String(x).replace(/[\;,]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  const alarm = (m, t) => 'BEGIN:VALARM\r\nTRIGGER:-PT' + m + 'M\r\nACTION:DISPLAY\r\nDESCRIPTION:' + esc(t) + '\r\nEND:VALARM\r\n';
  const make = () => {
    const ev = mine.map((s) => {
      const em = minsOf(s.end), sm = minsOf(s.time);
      const len = em != null && sm != null ? (em - sm + 1440) % 1440 : 0; // real length from the plan, 45 minutes only when the plan has no end time
      const end = new Date(s.at.getTime() + (len > 0 && len <= 600 ? len : 45) * 60e3);
      return 'BEGIN:VEVENT\r\nUID:' + s.key.replace(/[^\w|-]/g, '') + '@driven-command\r\nDTSTAMP:' + f(new Date()) + '\r\nDTSTART:' + f(s.at) + '\r\nDTEND:' + f(end) + '\r\nSUMMARY:' + esc('You lead: ' + s.title) + '\r\nDESCRIPTION:' + esc('Planned in Driven Command. Times can change, so check the app.') + '\r\n' + alarm(1440, 'You lead ' + s.title + ' tomorrow') + alarm(360, 'You lead ' + s.title + ' in 6 hours') + alarm(60, 'You lead ' + s.title + ' in 1 hour') + alarm(10, 'You lead ' + s.title + ' in 10 minutes') + 'END:VEVENT\r\n';
    }).join('');
    download('my-sessions.ics', 'text/calendar', 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Driven Command//EN\r\nCALSCALE:GREGORIAN\r\n' + ev + 'END:VCALENDAR\r\n');
    toast('Open the file to add ' + mine.length + ' session' + (mine.length > 1 ? 's' : '') + ' to your calendar.');
  };
  return (
    <div class="card" style="margin:12px 0;padding:12px 14px;display:flex;align-items:center;gap:12px">
      <span style="color:var(--gold)"><Icon n="bell" /></span>
      <span class="grow"><b>Phone alerts</b><div class="small mute">Alerts before your {mine.length} session{mine.length > 1 ? 's' : ''}. Plan changed? Tap again.</div></span>
      <button class="btn sm pri" onClick={make}>Add to calendar</button>
    </div>
  );
}
