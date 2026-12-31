import { useState, useEffect, useRef } from 'preact/hooks';
import { useApp, Icon, toast } from '../ui.jsx';
import { useCol, usePrayers, homeDays } from '../lib/hooks.js';
import { setDoc, getDoc, patchDoc, addCover, DELETE } from '../lib/db.js';
import { P, saveProg, sessionMessage } from '../lib/model.js';
import { today, addDays, hm, span, openWA, lower, fmtDay, download, stageOf, isForSession, isMeIn, rel, tookOver, lastCover, isSuperseded, undoOnRota, placeCover, holderOf, splitNames } from '../lib/util.js';
import { sessionsFrom, endOf, coverOpensAt, coverTime } from '../lib/sessions.js';
import { personFor, isMySession } from '../lib/people.js';
import { repairIfNeeded } from '../lib/push.js';

const confId = (s, email) => (s.progId || 'x') + '_' + s.date + '_' + s.itemId + '_' + lower(email);
/* The banner shows again at the same moments as the phone alerts: the day before or morning of, 1 hour before, and 10 minutes before. */
const LEVELS = [[10 * 60e3, '10m', 'in 10 minutes or less'], [60 * 60e3, '1h', 'within the hour'], [24 * 3600e3, 'day', 'in the next 24 hours']];
const levelOf = (ms) => { for (const [lim, k] of LEVELS) if (ms <= lim) return k; return null; };
const until = (ms) => { const m = Math.round(ms / 60e3); if (m < 1) return 'now'; if (m < 60) return 'in ' + m + ' min'; const h = Math.floor(m / 60); return 'in ' + h + ' hour' + (h > 1 ? 's' : '') + (m % 60 >= 10 && h < 6 ? ' ' + (m % 60) + ' min' : ''); };

const DAYS_AHEAD = 14;
const READY_DAYS = 3;

/** Is this saved answer about this session? A prayer session is known by its own id, so linking it to an event changes nothing. */
const isAnswerTo = (c, s) => c.date === s.date && isForSession(c, s) && (s.kind === 'prayer' || c.progId === (s.progId || 'x'));

function useWorld() {
  const { director, full, leaderOn, email } = useApp();
  const ok = director || full || leaderOn;
  const [progs] = useCol(ok ? 'programmes' : null, director ? [['published', '==', true]] : [['start', '>=', addDays(today(), -60)]]);
  const [prayers] = usePrayers(homeDays(), ok);
  const [conf] = useCol(ok ? 'confirmations' : null, full ? homeDays() : [['email', '==', email]]);
  return { progs, prayers, conf };
}

/** This person's own answers: what they said for a session, and how to say it. */
function useAnswers(conf) {
  const { name, email } = useApp();
  const { progs, prayers } = useWorld();
  const saved = (s) => conf.find((c) => lower(c.email) === email && isAnswerTo(c, s));
  /* whoever took a session over has already said yes to it */
  const answerOf = (s) => saved(s) || (tookOver([...progs, ...prayers], email, s) ? { status: 'ready' } : undefined);
  const save = (s, status) => {
    const old = saved(s);
    return setDoc(P.confirm(old ? old.id : confId(s, email)), {
      email, name, progId: s.progId || 'x', date: s.date, itemId: s.itemId, item: s.title, status, at: Date.now()
    });
  };
  const answer = async (sessions, status) => {
    if (!navigator.onLine) toast('Saved on this phone, not sent yet. Keep the app open until it says Synced.', true);
    const sent = await Promise.all(sessions.map((s) => save(s, status)));
    if (!sent.every(Boolean)) return; // refused: the reason is already on the screen
    toast(status === 'ready'
      ? 'Thank you. Operations can see you are ready' + (sessions.length > 1 ? ' for all ' + sessions.length + '.' : '.')
      : 'Operations has been told you cannot make it.');
  };
  return { answerOf, answer };
}

const useNow = (every = 30000) => { const [n, setN] = useState(Date.now()); useEffect(() => { const h = setInterval(() => setN(Date.now()), every); return () => clearInterval(h); }, []); return n; };

const SOON = 24 * 3600e3;
const roleWord = (s) => (s.isHost ? 'host' : 'lead');

/**
 * A banner for the person who leads or hosts something soon: within the day, 1 hour and 10 minutes before.
 * It shows the next session that still needs an answer, so none is hidden behind one already answered.
 */
export function SessionNotice({ compact = false }) {
  const { names, email, name, everyone } = useApp();
  const { progs, prayers, conf } = useWorld();
  const { answerOf, answer } = useAnswers(conf);
  const now = useNow();
  const [, bump] = useState(0);
  const mine = sessionsFrom(progs, prayers, 2).filter((s) => isMySession(s, email, names, everyone));

  /* if the alert for a session just gone never reached this phone, its address is renewed */
  const lastDue = Math.max(0, ...mine.filter((s) => s.at < now && now - s.at < SOON && (answerOf(s) || {}).status !== 'cant').map((s) => s.at - 10 * 60e3));
  useEffect(() => { repairIfNeeded({ email, name }, lastDue); }, [email, lastDue]);

  const soon = mine.filter((s) => s.at - now > -3 * 60e3 && s.at - now <= SOON);
  const waiting = soon.filter((s) => s.at > now && !answerOf(s));
  const shown = (s) => !dismissed(s, levelOf(Math.max(0, s.at - now)));
  const next = soon.find((s) => s.at - now <= 3600e3 && shown(s)) || waiting.find(shown) || soon.find(shown);
  if (!next) return null;
  const ms = Math.max(0, next.at - now), lv = levelOf(ms);
  const mineConf = answerOf(next);
  const more = soon.filter((s) => s !== next && s.at > now).length;
  /* away from the home screen: one slim line that opens home, unless it is 10 minutes away or still needs an answer within the hour */
  const needsAnswer = !mineConf && lv !== 'day';
  if (compact && lv !== '10m' && !needsAnswer) {
    return (
      <a class={'snotice slim lv-' + lv} href="#/">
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
        <span class="grow"><b>{next.isHost ? next.event : next.title}</b><div class="small">You {roleWord(next)} this {until(ms)} · {fmtDay(next.day)}{next.time ? ', ' + span(next.time, next.end) : ''}{more ? ' · ' + more + ' more soon' : ''}</div></span>
        <button class="icon" aria-label="Dismiss" onClick={() => { dismiss(next, lv); bump((x) => x + 1); }}><Icon n="x" /></button>
      </div>
      {mineConf && mineConf.status === 'cant' ? <div class="small" style="margin-top:6px">You told Operations you cannot make it. <button class="lnk" onClick={() => answer([next], 'ready')}>I can now</button></div>
        : mineConf ? <div class="small" style="margin-top:6px">✓ You said you are ready. <button class="lnk" onClick={() => answer([next], 'cant')}>Can't make it</button></div>
        : <div class="btns" style="margin-top:8px"><button class="btn sm pri" onClick={() => answer([next], 'ready')}>I'm ready</button><button class="btn sm" onClick={() => answer([next], 'cant')}>Can't make it</button></div>}
      {waiting.length > 1 && waiting.includes(next) && (
        <button class="lnk" style="margin-top:6px" onClick={() => answer(waiting, 'ready')}>I'm ready for all {waiting.length} in the next 24 hours</button>
      )}
    </div>
  );
}

/** Everything this person leads or hosts in the next two weeks. */
export function useMySessions() {
  const { names, email, everyone } = useApp();
  const { progs, prayers } = useWorld();
  const from = Date.now() - 30 * 60e3;
  return sessionsFrom(progs, prayers, DAYS_AHEAD).filter((s) => s.at.getTime() > from && isMySession(s, email, names, everyone));
}

/** The answer line under one session: two buttons until it is answered, then what was said and a way to change it. */
function AnswerLine({ s, said, answer }) {
  if (!said) {
    /* "I'm ready" is asked close to the day: a yes two weeks ahead means little, and every answer is read again and again */
    const isClose = s.date <= addDays(today(), READY_DAYS);
    return (
      <div class="answers">
        {isClose && <button class="btn sm pri" onClick={() => answer([s], 'ready')}>I'm ready</button>}
        <button class="btn sm" onClick={() => answer([s], 'cant')}>Can't make it</button>
      </div>
    );
  }
  const isReady = said.status === 'ready';
  return (
    <div class="answers">
      <span class={'state ' + said.status}>{isReady ? '✓ You are ready' : 'You can\'t make it'}</span>
      <button class="lnk" onClick={() => answer([s], isReady ? 'cant' : 'ready')}>{isReady ? 'Can\'t make it' : 'I can now'}</button>
    </div>
  );
}

/** "Your sessions" on the home screens: what, when, and an answer for every one of them. */
export function MySessions({ list, unav = [], max = 8 }) {
  const { conf } = useWorld();
  const { answerOf, answer } = useAnswers(conf);
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, max);
  const now = Date.now();
  const waiting = list.filter((s) => s.at > now && s.at - now <= SOON && !answerOf(s));
  return (<>
    <div class="sec"><h2>Your sessions</h2><span class="count">{list.length}</span><span class="sp" /><a class="lnk" href="#/rhythms">Mark dates away</a></div>
    <p class="small mute" style="margin:-4px 0 8px">What you lead or host in the next 14 days. Tell Operations early if you can't make one.</p>
    {waiting.length > 1 && <button class="btn sm pri" style="margin-bottom:8px" onClick={() => answer(waiting, 'ready')}><Icon n="check" />I'm ready for all {waiting.length} in the next 24 hours</button>}
    <div class="list">
      {shown.map((s) => (
        <div class="li static mysession" key={s.key}>
          <span class="datebox"><b>{+s.day.slice(8)}</b><span>{fmtDay(s.day).split(' ')[2]}</span></span>
          <a class="grow" href={s.kind === 'prayer' ? '#/rhythms?d=' + s.date : '#/programmes/' + s.progId} style="text-decoration:none;color:inherit">
            <span class="t">{s.kind === 'prayer' ? s.event : s.item}</span>
            <div class="s">{s.isHost ? 'You host' : 'You lead'} · {span(s.time, s.end) || hm(s.time)} · {rel(s.day)}</div>
          </a>
          {unav.some((u) => u.date === s.date) && <span class="badge bad">You're unavailable</span>}
          {s.at > now && <AnswerLine s={s} said={answerOf(s)} answer={answer} />}
        </div>
      ))}
    </div>
    {list.length > max && <button class="btn sm block ghost" style="margin-top:6px" onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show all ' + list.length}</button>}
  </>);
}

/** For directors and Setman: someone cannot make a session that starts soon (see coverOpensAt), and the first person to tap takes it. */
export function CoverNotice() {
  const { email, names, doer, everyone } = useApp();
  const { progs, prayers } = useWorld();
  const [cants] = useCol(doer ? 'confirmations' : null, [['status', '==', 'cant']]);
  const [, bump] = useState(0);
  const now = useNow(30000);
  const [busy, setBusy] = useState(false);
  const sessions = sessionsFrom(progs, prayers, 1).filter((s) => now >= coverOpensAt(s.at.getTime()) && s.at - now > -60e3);
  const hits = [];
  cants.filter((c) => lower(c.email) !== email).forEach((c) => {
    const s = sessions.find((x) => isAnswerTo(c, x) && (x.email ? x.email === lower(c.email) : isMeIn(x.who, [c.name]) || (personFor(x.who, '', everyone) || {}).email === lower(c.email)));
    if (s && !isMySession(s, email, names, everyone) && !hits.some((h) => h.s.key === s.key)) hits.push({ c, s });
  });
  /* the person who could not make it is told who took over */
  const forYou = [];
  [...progs, ...prayers].forEach((p) => Object.entries(p.covers || {}).filter(([, c]) => c && c.name).forEach(([k, c]) => { if (lower(c.fromEmail) === email && c.date >= today() && !dismissed({ key: k }, 'cv')) {
    /* if the first person to take it later could not make it either, name whoever has it now; if it came back to you, there is nothing to say */
    const holder = lastCover(p.covers, c.date, [c.itemId], c.from) || c;
    if (lower(holder.email) !== email) {
      const stillOn = (p.leads || []).some((l) => lower(l.email) === email) || (!!p.host && !p.hostEmail && !!p.leads && isMySession({ who: p.host }, email, names, everyone));
      forYou.push({ ...c, name: holder.name, k, time: coverTime(p, c), stillOn });
    }
  } }));
  if (!hits.length && !forYou.length) return null;
  const take = async (h) => {
    if (busy) return;
    if (!navigator.onLine) { toast('You are offline. Connect first, then tap again.', true); return; }
    setBusy(true);
    try {
      const cover = { from: h.s.who, fromEmail: lower(h.c.email), name: names[0], email, at: Date.now(), item: h.s.title, date: h.s.date, itemId: h.s.itemId, time: h.s.time || '', event: h.s.event, ref: h.s.ref };
      const noAnswer = new Promise((_, no) => setTimeout(() => no(new Error('slow')), 20e3));
      const spot = await Promise.race([addCover(h.s.ref, cover, placeCover), noAnswer]);
      if (spot.taken) { toast(names.some((n) => lower(n) === lower(spot.taken)) ? 'You already have this session.' : 'Already taken by ' + spot.taken + '.', true); return; }
      /* taking it is a yes, also after an earlier no. The robot looks at new answers every minute, so its alerts change at once. */
      const saidNo = cants.find((c) => lower(c.email) === email && isAnswerTo(c, h.s));
      const { progId, date, itemId, item } = saidNo || { progId: h.s.progId || 'x', date: h.s.date, itemId: h.s.itemId, item: h.s.title };
      setDoc(P.confirm(saidNo ? saidNo.id : confId(h.s, email)), { email, name: names[0], progId, date, itemId, item, status: 'ready', at: Date.now() });
      toast('You are now ' + (h.s.isHost ? 'hosting ' : 'leading ') + h.s.event + '.');
    } catch (e) {
      toast(e.message === 'gone' ? 'This session was just removed.' : /permission/.test(e.code || '') ? 'Someone else took it first.' : 'No answer from the server. Check your connection, then look here again before you count on it.', true);
    } finally { setBusy(false); }
  };
  return [...forYou.slice(0, 2).map((c) => (
    <div class="snotice" key={c.k}>
      <div class="row" style="align-items:flex-start">
        <Icon n="bell" />
        <span class="grow"><b>{c.name} is {coverText(c.item)} for you</b><div class="small">{fmtDay(c.date)}{c.time ? ', ' + hm(c.time) : ''}. {c.stillOn ? 'You still have another part in it.' : 'You are free.'}</div></span>
        <button class="icon" aria-label="Dismiss" onClick={() => { dismiss({ key: c.k }, 'cv'); bump((x) => x + 1); }}><Icon n="x" /></button>
      </div>
    </div>
  )), ...(doer ? hits.slice(0, 2) : []).map((h) => (
    <div class="snotice cover" key={h.s.key}>
      <div class="row" style="align-items:flex-start">
        <Icon n="bell" />
        <span class="grow"><b>{h.s.who} can't make it</b><div class="small">{h.s.event} · {h.s.time ? hm(h.s.time) + ' · ' : ''}{until(Math.max(0, h.s.at - now))}. First to tap {roleWord(h.s)}s it.</div></span>
      </div>
      <div class="btns" style="margin-top:8px"><button class="btn sm pri" disabled={busy} onClick={() => take(h)}>I'll take it</button></div>
    </div>
  ))];
}

/** "leading Prayer", or "hosting Prayer" for a host's session. */
const coverText = (item) => (/ \(host\)$/.test(item) ? 'hosting ' + item.replace(/ \(host\)$/, '') : 'leading ' + item);

const dkey = (s, lv) => 'dc-n-' + s.key + '-' + lv;
const dismissed = (s, lv) => { try { return localStorage.getItem(dkey(s, lv)) === '1'; } catch (e) { return false; } };
const dismiss = (s, lv) => { try { localStorage.setItem(dkey(s, lv), '1'); } catch (e) { /* private mode */ } };

/**
 * For the owner and co-owner: who cannot make it, who to remind, and who has not said they are ready.
 * part 'top' shows the urgent lists (covers, can't make it, reminders to send); part 'later' shows "Not confirmed yet",
 * so Today can put flagged problems between them.
 */
export function OwnerReminders({ part = 'all' }) {
  const { settings, everyone } = useApp();
  const { progs, prayers, conf } = useWorld();
  const [tokens] = useCol('pushTokens');
  const now = useNow(60000);
  const [showAll, setShowAll] = useState(false);
  /* someone whose phone has alerts on (and was seen this week) is reminded by the robot, so no WhatsApp is needed */
  const hasAlerts = (p) => !!p && !!p.email && tokens.some((x) => lower(x.email) === lower(p.email) && now - (x.seen || x.at || 0) < 7 * 864e5);
  const all = sessionsFrom(progs, prayers, 2).filter((s) => s.at - now > -3 * 60e3);
  const person = (s) => personFor(s.who, s.email, everyone);
  const answerOf = (s, p) => p && (conf.find((c) => lower(c.email) === lower(p.email) && isAnswerTo(c, s))
    || (tookOver([...progs, ...prayers], p.email, s) ? { status: 'ready' } : undefined));
  const cant = all.filter((s) => { const p = person(s); const a = answerOf(s, p); return a && a.status === 'cant'; });
  const soon = all.filter((s) => s.at - now <= 12 * 3600e3);
  const notReady = soon.filter((s) => !answerOf(s, person(s))); // someone who is not in People cannot answer, so they show too
  const prog = (s) => progs.find((p) => p.id === s.progId);
  const sentStage = (s) => { const info = (prog(s) && prog(s).dayInfo && prog(s).dayInfo[s.date]) || {}; const v = info.sent && info.sent[lower(s.who)]; return v === true ? 12 : v || (info.reminded ? 12 : null); };
  const dueStage = (s) => stageOf(s.at - now);
  const unsent = all.filter((s) => { const st = dueStage(s); return s.kind === 'event' && st != null && (sentStage(s) == null || sentStage(s) > st) && person(s) && person(s).phone && !hasAlerts(person(s)); });
  const notReadyOnly = notReady.filter((s) => !unsent.includes(s));
  const covered = [];
  [...progs, ...prayers].forEach((p) => Object.entries(p.covers || {}).filter(([, c]) => c && c.name).forEach(([k, c]) => { if (c.date >= addDays(today(), -1)) covered.push({ ...c, k, time: coverTime(p, c), replaced: isSuperseded(p.covers, c) || (!!p.leads && lower(holderOf(p, c)) !== lower(c.name)) }); }));
  const coveredNow = covered.filter((c) => !c.replaced);
  coveredNow.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  /* Once "Adjust today" is used, the day's own list holds the person who covered. The first person goes back there too. */
  const giveBackOnTheDay = async (c) => {
    const swap = (who) => splitNames(who).map((n) => (lower(n) === lower(c.name) ? c.from : n)).join(', ');
    const put = async (path, field) => {
      const d = await getDoc(path).catch(() => null);
      const day = d && d[field];
      if (!day || day.date !== c.date) return;
      const patch = {};
      if (Array.isArray(day.items)) patch[field + '.items'] = day.items.map((r) => (r.id === c.itemId ? { ...r, who: swap(r.who) } : r));
      if (day.who && day.who[c.itemId]) patch[field + '.who.' + c.itemId] = swap(day.who[c.itemId]);
      if (Object.keys(patch).length) patchDoc(path, patch);
    };
    put(c.ref, 'board');
    put(c.ref + '/private/main', 'live');
  };
  const lastUndo = useRef(-1e6); // the list moves up after a tap, and a second quick tap would land on someone else
  const undo = async (c) => {
    if (performance.now() - lastUndo.current < 1000) return;
    lastUndo.current = performance.now();
    const isRota = c.ref.startsWith('prayers/');
    const saved = isRota ? await getDoc(c.ref).catch(() => null) : null;
    const plan = saved && saved.covers && saved.covers[c.k] ? undoOnRota(saved, c.k) : {};
    patchDoc(c.ref, { ...plan, ['covers.' + c.k]: DELETE, updatedAt: Date.now() });
    if (!isRota) giveBackOnTheDay(c);
    toast('Back to ' + c.from + '.');
  };
  const few = (list) => (showAll ? list : list.slice(0, 6));
  const more = (list) => list.length > 6 && <button class="btn sm block ghost" style="margin-top:6px" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : 'Show all ' + list.length}</button>;
  const top = part !== 'later', later = part !== 'top';
  if (!(top && (cant.length || unsent.length || coveredNow.length)) && !(later && notReadyOnly.length)) return null;
  const send = (s) => {
    const p = person(s), pr = prog(s); if (!p) return;
    const info = (pr && pr.dayInfo && pr.dayInfo[s.date]) || {};
    openWA(p.phone, sessionMessage(settings, { name: p.name, event: s.isHost ? s.event : s.title, date: s.date, time: s.time ? span(s.time, s.end) : '', questions: info.questions || '', hosting: s.isHost }));
    if (pr && s.kind === 'event') saveProg(pr.id, { dayInfo: { ...(pr.dayInfo || {}), [s.date]: { ...info, sent: { ...(info.sent || {}), [lower(s.who)]: dueStage(s) || 1 } } } });
  };
  const row = (s, tone) => (
    <div class="li static" key={s.key}>
      <span class="grow"><span class="t">{s.who}</span><div class="s">{s.title} · {fmtDay(s.day)}{s.time ? ', ' + hm(s.time) : ''} · {until(Math.max(0, s.at - now))}{tone !== 'cant' && dueStage(s) ? ' · ' + dueStage(s) + '-hour reminder' : ''}</div></span>
      {tone === 'cant' ? <span class="badge bad">Can't make it</span> : person(s) && person(s).phone ? <button class="btn sm wa" onClick={() => send(s)}><Icon n="wa" />Message</button> : !person(s) ? <span class="badge">Not in People</span> : null}
    </div>
  );
  return (
    <div style="margin-top:14px">
      {top && coveredNow.length > 0 && <><h2>Covered ({coveredNow.length})</h2><div class="list">{coveredNow.map((c) => <div class="li static" key={c.k}><span class="grow"><span class="t">{c.name} is {coverText(c.item)}</span><div class="s">Took over from {c.from} · {fmtDay(c.date)}{c.time ? ', ' + hm(c.time) : ''}</div></span><button class="btn sm" onClick={() => undo(c)}>Undo</button></div>)}</div></>}
      {top && cant.length > 0 && <><h2 style="color:var(--bad)">Can't make it ({cant.length})</h2><div class="list">{cant.map((s) => row(s, 'cant'))}</div></>}
      {top && unsent.length > 0 && <><h2>Reminders to send ({unsent.length})</h2><p class="small mute" style="margin:-6px 0 8px">These people do not have phone alerts on, so a WhatsApp reminder is still needed.</p><div class="list">{few(unsent).map((s) => row(s))}</div>{more(unsent)}</>}
      {later && notReadyOnly.length > 0 && <><h2>Not confirmed yet ({notReadyOnly.length})</h2><p class="small mute" style="margin:-6px 0 8px">Sessions in the next 12 hours where the person has not tapped "I'm ready".</p><div class="list">{few(notReadyOnly).map((s) => row(s))}</div>{more(notReadyOnly)}</>}
    </div>
  );
}

/** One calendar file with all of a person's coming sessions. It asks for alarms 1 hour and 10 minutes before, but some calendar apps
 * drop alarms from a file, so the card tells people to check. The Alerts page has the steps (CALENDAR_STEPS). */
export function CalendarButton({ always = false }) {
  const { names, email, everyone } = useApp();
  const { progs, prayers } = useWorld();
  const mine = sessionsFrom(progs, prayers, DAYS_AHEAD).filter((s) => isMySession(s, email, names, everyone) && s.at > Date.now());
  if (!mine.length) return always ? <div class="note">No sessions for you in the next 14 days. When you have some, you can add them to your phone calendar here.</div> : null;
  const f = (d) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + 'T' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '00';
  const esc = (x) => String(x).replace(/[\;,]/g, (m) => '\\' + m).replace(/\n/g, '\\n');
  const alarm = (m, t) => 'BEGIN:VALARM\r\nTRIGGER:-PT' + m + 'M\r\nACTION:DISPLAY\r\nDESCRIPTION:' + esc(t) + '\r\nEND:VALARM\r\n';
  const make = () => {
    const ev = mine.map((s) => {
      const end = endOf(s);
      return 'BEGIN:VEVENT\r\nUID:' + s.key.replace(/[^\w|-]/g, '') + '@driven-command\r\nDTSTAMP:' + f(new Date()) + '\r\nDTSTART:' + f(s.at) + '\r\nDTEND:' + f(end) + '\r\nSUMMARY:' + esc((s.isHost ? 'You host: ' : 'You lead: ') + s.event) + '\r\nDESCRIPTION:' + esc('Planned in Driven Command. Times can change, so check the app.') + '\r\n' + alarm(60, 'You ' + roleWord(s) + ' ' + s.event + ' in 1 hour') + alarm(10, 'You ' + roleWord(s) + ' ' + s.event + ' in 10 minutes') + 'END:VEVENT\r\n';
    }).join('');
    download('my-sessions.ics', 'text/calendar', 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Driven Command//EN\r\nCALSCALE:GREGORIAN\r\n' + ev + 'END:VCALENDAR\r\n');
    toast('Open the file to add ' + mine.length + ' session' + (mine.length > 1 ? 's' : '') + ' to your calendar.');
  };
  return (
    <div class="card calcard">
      <span class="ic"><Icon n="bell" /></span>
      <span class="grow"><b>Calendar backup</b><div class="small mute">Puts your {mine.length} session{mine.length > 1 ? 's' : ''} in your phone calendar. Then open one there and check it shows a reminder: that is what rings without data. {!always && <a class="lnk" href="#/alerts">See how</a>}{always && 'Plan changed? Tap again.'}</div></span>
      <button class="btn sm pri" onClick={make}>Add to calendar</button>
    </div>
  );
}
