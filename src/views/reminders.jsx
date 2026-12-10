import { useState, useEffect } from 'preact/hooks';
import { useApp, Icon, toast } from '../ui.jsx';
import { useCol, usePrayers } from '../lib/hooks.js';
import { setDoc } from '../lib/db.js';
import { P, saveProg, sessionMessage } from '../lib/model.js';
import { getDoc, patchDoc, DELETE } from '../lib/db.js';
import { today, addDays, hm, span, openWA, lower, clean, fmtDay, download, splitNames, stageOf, coverKey } from '../lib/util.js';
import { sessionsFrom, endOf } from '../lib/sessions.js';
import { isMeIn } from './during.jsx';
import { people } from '../lib/people.js';

const confId = (s, email) => (s.progId || 'x') + '_' + s.date + '_' + s.itemId + '_' + lower(email);
/* The banner shows again at the same moments as the phone alerts: the day before or morning of, 1 hour before, and 10 minutes before. */
const LEVELS = [[10 * 60e3, '10m', 'in 10 minutes or less'], [60 * 60e3, '1h', 'within the hour'], [24 * 3600e3, 'day', 'in the next 24 hours']];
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

/** A banner for the person who leads something soon: within the day, 1 hour and 10 minutes before. They can answer "I'm ready" or "Can't make it". */
export function SessionNotice({ compact = false }) {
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
  /* away from the home screen: one slim line that opens home, unless it is 10 minutes away or still needs an answer within the hour */
  const needsAnswer = !mineConf && lv !== 'day';
  if (compact && lv !== '10m' && !needsAnswer) {
    return (
      <a class={'snotice slim lv-' + lv} href="#/" role="status">
        <Icon n="bell" />
        <span class="when">{until(ms).replace(/^in /, 'In ')}</span>
        <span class="grow">{next.title}</span>
        <Icon n="chev" />
      </a>
    );
  }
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

/**
 * For the owner and co-owner: who cannot make it, who to remind, and who has not said they are ready.
 * part 'top' shows the urgent lists (covers, can't make it, reminders to send); part 'later' shows "Not confirmed yet",
 * so Today can put flagged problems between them.
 */
export function OwnerReminders({ part = 'all' }) {
  const { settings, members, email } = useApp();
  const { progs, prayers, conf } = useWorld();
  const [tokens] = useCol('pushTokens');
  const now = useNow(60000);
  const ppl = people(settings, members);
  /* someone whose phone has alerts on (and was seen this week) is reminded by the robot, so no WhatsApp is needed */
  const hasAlerts = (p) => !!p && !!p.email && tokens.some((x) => lower(x.email) === lower(p.email) && now - (x.seen || x.at || 0) < 7 * 864e5);
  const all = sessionsFrom(progs, prayers, 2).filter((s) => s.at - now > -3 * 60e3);
  const person = (s) => ppl.find((x) => lower(x.name) === lower(s.who)) || ppl.find((x) => x.name && isMeIn(s.who, x.name));
  const answerOf = (s, p) => p && conf.find((c) => lower(c.email) === lower(p.email) && c.date === s.date && c.itemId === s.itemId && c.progId === (s.progId || 'x'));
  const cant = all.filter((s) => { const p = person(s); const a = answerOf(s, p); return a && a.status === 'cant'; });
  const soon = all.filter((s) => s.at - now <= 12 * 3600e3);
  const notReady = soon.filter((s) => { const p = person(s); return p && !answerOf(s, p); });
  const prog = (s) => progs.find((p) => p.id === s.progId);
  const sentStage = (s) => { const info = (prog(s) && prog(s).dayInfo && prog(s).dayInfo[s.date]) || {}; const v = info.sent && info.sent[lower(s.who)]; return v === true ? 12 : v || (info.reminded ? 12 : null); };
  const dueStage = (s) => stageOf(s.at - now);
  const unsent = all.filter((s) => { const st = dueStage(s); return s.kind === 'event' && st != null && (sentStage(s) == null || sentStage(s) > st) && person(s) && person(s).phone && !hasAlerts(person(s)); });
  const notReadyOnly = notReady.filter((s) => !unsent.includes(s));
  const covered = [];
  [...progs, ...prayers].forEach((p) => Object.entries(p.covers || {}).forEach(([k, c]) => { if (c.date >= addDays(today(), -1)) covered.push({ ...c, k }); }));
  covered.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const undo = (c) => patchDoc(c.ref, { ['covers.' + c.k]: DELETE }).then(() => toast('Back to ' + c.from + '.'));
  const top = part !== 'later', later = part !== 'top';
  if (!(top && (cant.length || unsent.length || covered.length)) && !(later && notReadyOnly.length)) return null;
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
      {top && covered.length > 0 && <><h2>Covered ({covered.length})</h2><div class="list">{covered.map((c) => <div class="li static" key={c.k}><span class="grow"><span class="t">{c.name} is leading {c.item}</span><div class="s">Took over from {c.from} · {fmtDay(c.date)}{c.time ? ', ' + hm(c.time) : ''}</div></span><button class="btn sm" onClick={() => undo(c)}>Undo</button></div>)}</div></>}
      {top && cant.length > 0 && <><h2 style="color:var(--bad)">Can't make it ({cant.length})</h2><div class="list">{cant.map((s) => row(s, 'cant'))}</div></>}
      {top && unsent.length > 0 && <><h2>Reminders to send ({unsent.length})</h2><p class="small mute" style="margin:-6px 0 8px">These people do not have phone alerts on, so a WhatsApp reminder is still needed.</p><div class="list">{unsent.slice(0, 6).map((s) => row(s))}</div></>}
      {later && notReadyOnly.length > 0 && <><h2>Not confirmed yet ({notReadyOnly.length})</h2><p class="small mute" style="margin:-6px 0 8px">Sessions in the next 12 hours where the leader has not tapped "I'm ready".</p><div class="list">{notReadyOnly.slice(0, 6).map((s) => row(s))}</div></>}
    </div>
  );
}

/** One calendar file with all of a person's coming sessions. Its alarms (1 hour and 10 minutes before) ring even with data off, so it backs up the phone alerts. */
export function CalendarButton({ always = false }) {
  const { names } = useApp();
  const { progs, prayers } = useWorld();
  const mine = sessionsFrom(progs, prayers, 30).filter((s) => isMeIn(s.who, names) && s.at > Date.now());
  if (!mine.length) return always ? <div class="note">No sessions for you in the next 30 days. When you have some, you can add them to your phone calendar here.</div> : null;
  const f = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + 'T' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '00';
  const esc = (x) => String(x).replace(/[\;,]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  const alarm = (m, t) => 'BEGIN:VALARM\r\nTRIGGER:-PT' + m + 'M\r\nACTION:DISPLAY\r\nDESCRIPTION:' + esc(t) + '\r\nEND:VALARM\r\n';
  const make = () => {
    const ev = mine.map((s) => {
      const end = endOf(s);
      return 'BEGIN:VEVENT\r\nUID:' + s.key.replace(/[^\w|-]/g, '') + '@driven-command\r\nDTSTAMP:' + f(new Date()) + '\r\nDTSTART:' + f(s.at) + '\r\nDTEND:' + f(end) + '\r\nSUMMARY:' + esc('You lead: ' + s.title) + '\r\nDESCRIPTION:' + esc('Planned in Driven Command. Times can change, so check the app.') + '\r\n' + alarm(60, 'You lead ' + s.title + ' in 1 hour') + alarm(10, 'You lead ' + s.title + ' in 10 minutes') + 'END:VEVENT\r\n';
    }).join('');
    download('my-sessions.ics', 'text/calendar', 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Driven Command//EN\r\nCALSCALE:GREGORIAN\r\n' + ev + 'END:VCALENDAR\r\n');
    toast('Open the file to add ' + mine.length + ' session' + (mine.length > 1 ? 's' : '') + ' to your calendar.');
  };
  return (
    <div class="card" style="margin:12px 0;padding:12px 14px;display:flex;align-items:center;gap:12px">
      <span style="color:var(--gold)"><Icon n="bell" /></span>
      <span class="grow"><b>Calendar backup</b><div class="small mute">Puts your {mine.length} session{mine.length > 1 ? 's' : ''} in your phone calendar. Its alarms ring even with data off. Plan changed? Tap again.</div></span>
      <button class="btn sm pri" onClick={make}>Add to calendar</button>
    </div>
  );
}
