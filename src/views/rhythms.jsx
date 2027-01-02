import { useState, useRef } from 'preact/hooks';
import { useApp, Icon, Text, Select, Sheet, Empty, Sec, Confirm, Seg, Toggle, toast, arr, RowTools } from '../ui.jsx';
import { useCol, usePrayers, useNow, go } from '../lib/hooks.js';
import { newSession, saveSession, delSession, addSessions, changeSessions, delSessions, splitEvenly, someUntimed, leadMessage, isUnavailable, addUnavailable, delUnavailable, P } from '../lib/model.js';
import { setDoc, DELETE } from '../lib/db.js';
import { today, addDays, fmtDay, fmtShort, span, andList, hm, uid, clean, lower, openWA, plural, range, daysBetween, parseDate, rel, slotId, slotCovers, withoutCovers, endsWrong } from '../lib/util.js';
import { personFor, isMySession, settleNames, whoFits, nameToSave } from '../lib/people.js';
import { sessionsOn, leadGaps } from '../lib/sessions.js';
import { prayerNow, slotState } from '../lib/prayernow.js';
import { focusText, parseFocus } from '../lib/focus.js';
import { NowMark } from './livecard.jsx';
import { PersonText } from './person.jsx';
import { parseByDate, parseList, planRota, moveLeads, onWeekdays, sharedTimes, sessionsByTime, OWN_TIMES } from '../lib/rota.js';

/** The people leading one slot: "Ada and Ben (you)". Anyone who marked the date as unavailable carries a badge. */
function LeadNames({ leads, date, unav, isMine }) {
  return leads.map((l, i) => (
    <>
      {i === 0 ? '' : i === leads.length - 1 ? ' and ' : ', '}
      <span style={isMine(l) ? 'font-weight:700' : ''}>{l.name || 'Unnamed lead'}{isMine(l) ? ' (you)' : ''}</span>
      {isUnavailable(l, date, unav) && <span class="badge bad" style="margin-left:6px">Unavailable</span>}
    </>
  ));
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function Rhythms({ q }) {
  const { full, techLead, director, doer, email, names, settings, everyone } = useApp();
  const canUnav = full || doer; // directors and Setman mark their own unavailable dates
  const [view, setView] = useState(q.v || 'rota');
  const [mode, setMode] = useState('week');
  const [days, setDays] = useState(14);
  const t = today();
  const [pick, setPick] = useState(null); // select mode: { from, to }
  const [progs] = useCol('programmes', director ? [['published', '==', true]] : []);
  const seeAll = full || techLead;
  const [unav] = useCol(canUnav ? 'unavailable' : null, seeAll ? [['date', '>=', addDays(t, -1)]] : [['email', '==', email]]);
  const [open, setOpen] = useState(null);
  const [plan, setPlan] = useState(false);
  const [mark, setMark] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  // The grid is a rolling seven days that starts today, so the days that matter are always in view.
  const goDay = q.d && /^\d{4}-\d{2}-\d{2}$/.test(q.d) && q.d >= t ? q.d : t; // a warning on Today can open a given day
  const [weekStart, setWeekStart] = useState(goDay > addDays(t, 6) ? goDay : t);
  const [sel, setSel] = useState(goDay);
  /* only the days on screen are read: the free plan counts every session loaded on every phone */
  const later = (a, b) => (a > b ? a : b);
  const fetchFrom = pick ? pick.from : view === 'past' ? addDays(t, -30) : weekStart < t ? weekStart : addDays(t, -1);
  const fetchTo = pick ? pick.to : view === 'past' ? t : later(addDays(t, days), addDays(weekStart, 6));
  const [sessions, ok] = usePrayers([['date', '>=', fetchFrom], ['date', '<=', fetchTo]]);
  const end = view === 'past' ? t : addDays(t, days);
  const list = sessions.filter((s) => (view === 'past' ? s.date < t : s.date >= t && s.date <= end)).sort((a, b) => (view === 'past' ? (b.date + b.start).localeCompare(a.date + a.start) : (a.date + a.start).localeCompare(b.date + b.start)));
  const dates = [...new Set(list.map((s) => s.date))];
  const isMine = (l) => isMySession({ who: l.name, email: l.email }, email, names, everyone);
  const series = progs.filter((p) => { const ty = settings.types.find((x) => x.id === p.typeId); return ty && ty.series && (p.end || p.start) >= addDays(t, -7); }).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  const needs = (s) => !clean(s.host) || someUntimed(s) || !(s.leads || []).length || leadGaps(s).length > 0;
  const gaps = list.filter((s) => view !== 'past' && needs(s));
  const canOpen = full || techLead;
  const onSession = (s) => canOpen && setOpen(s);

  const now = new Date(useNow());
  const card = (s) => {
    const mine = (s.leads || []).some(isMine);
    const gp = leadGaps(s);
    return (
      <button class={'card tap' + (mine ? ' gold' : '')} style="margin-top:8px" onClick={() => onSession(s)}>
        <div class="row"><b class="grow">{s.title || 'Prayer'} · {span(s.start, s.end)}</b>
          {prayerNow(s, now) && <NowMark />}
          {canOpen && !clean(s.host) ? <span class="badge bad">No host</span> : null}{s.headcount ? <span class="badge">{s.headcount} present</span> : null}</div>
        <div class="small mute">Host: {s.host || 'not set'}{s.moderator ? ' · Moderator: ' + s.moderator : ''}</div>
        {focusText(s.note) && <div class="small">Focus: {focusText(s.note)}</div>}
        {(s.leads || []).length ? (
          <div style="margin-top:6px">{sharedTimes(s.leads).map((x) => (
            <div class="small">
              <span class="mute nowrap" style="display:inline-block;min-width:120px">{x.start ? span(x.start, x.end) : ''}</span>{' '}
              <LeadNames leads={x.leads} date={s.date} unav={unav} isMine={isMine} />
            </div>
          ))}</div>
        ) : canOpen ? <div class="small" style="color:var(--bad)">No leads yet</div> : <div class="small mute">Leads not set yet</div>}
        {canOpen && gp.filter((g) => !g.all).map((g) => <div class="small" style="color:var(--bad);font-weight:600">Nobody leading {span(g.start, g.end)}</div>)}
      </button>
    );
  };

  return (
    <div>
      <h1>Prayer</h1>
      <p class="mute small" style="margin:0 0 12px">{full ? 'The daily rota: one host from Technical, an optional moderator, and as many leads as the session needs.' : techLead ? 'You can set the host for each session.' : 'Who hosts and leads each prayer session.'}</p>
      <Seg value={view} onChange={setView} options={[['rota', 'Rota'], ['series', 'Series'], ...(full ? [['past', 'Past']] : [])]} />
      {view !== 'series' && (<>
        {full && !pick && (
          <div class="row" style="gap:14px;align-items:center;margin:4px 0 8px">
            <button class="btn pri" onClick={() => setPlan(true)}><Icon n="plus" />Plan sessions</button>
            <button class="lnk" onClick={() => setOpen({ new: true, date: sel })}>One session</button>
            <button class="lnk" onClick={() => setPick({ from: t, to: addDays(t, 30) })}>Select</button>
          </div>
        )}
        {full && !pick && <button class="lnk" style="margin:-4px 0 6px" onClick={() => setFocusOpen(true)}>Add the prayer focus by date</button>}
        {pick && <PickSessions sessions={sessions} ok={ok} range={pick} setRange={setPick} onDone={() => setPick(null)} />}
        {!pick && (<>
        {full && gaps.length > 0 && <div class="warn">{plural(gaps.length, 'session')} in the next {days} days {gaps.length === 1 ? 'needs' : 'need'} attention: a missing host, no leads, or a time nobody covers.</div>}
        {view === 'rota' && (
          <div class="row" style="margin:12px 0 4px">
            <span class="grow" />
            <div style="width:170px"><Seg value={mode} onChange={setMode} options={[['week', 'Week'], ['list', 'List']]} /></div>
          </div>
        )}
        {view === 'rota' && mode === 'week' ? (
          !ok ? <p class="mute">Loading…</p> : (<>
            <WeekGrid sessions={sessions} unav={unav} weekStart={weekStart} setWeekStart={setWeekStart} sel={sel} setSel={setSel} minWeek={addDays(t, -14)} needs={needs} manage={canOpen} isMine={isMine} />
            <DayTimeline date={sel} sessions={sessionsOn(sel, sessions).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))} unav={unav} isMine={isMine} onOpen={onSession} canOpen={canOpen} full={full} onAdd={() => setOpen({ new: true, date: sel })} manage={canOpen} />
          </>)
        ) : (
          !ok ? <p class="mute">Loading…</p> : !list.length ? <Empty title={view === 'past' ? 'No past sessions in the last 30 days' : 'Nothing on the rota yet'}>{full && view !== 'past' ? 'Plan a run of sessions at once: pick the dates and times, and paste the prayer team\'s lead schedule.' : ''}</Empty> : dates.map((d) => (
            <div>
              <div class="month">{d === t ? 'Today · ' : ''}{fmtDay(d)}</div>
              {list.filter((s) => s.date === d).map(card)}
            </div>
          ))
        )}
        {view === 'rota' && mode === 'list' && list.length > 0 && <div class="btns"><button class="btn sm" onClick={() => setDays(days + 14)}>Show 2 more weeks</button></div>}
        {view === 'rota' && canUnav && <Unavailable unav={unav} seeAll={seeAll} full={full} email={email} onMark={() => setMark(true)} />}
        </>)}
      </>)}
      {view === 'series' && (<>
        <p class="small mute" style="margin-top:12px">Multi-day series such as Sola Scriptura, Barracks and 21-day prayer. Each day's leader, title, questions and reminder live in the event's Plan (Run sheet, Leaders).</p>
        {!series.length ? <Empty title="No current or upcoming series">Create an event with an "Online series" type.</Empty> : series.map((p) => {
          const n = (daysBetween(p.start, p.end || p.start) || 0) + 1;
          const dayN = p.start && p.start <= t ? Math.min(n, (daysBetween(p.start, t) || 0) + 1) : 0;
          return (
            <button class="card tap" onClick={() => go('programmes/' + p.id + (full ? '?s=during&t=run' : ''))}>
              <div class="row"><span class="grow"><span class="n">{p.name}</span><span class="small mute">{range(p)} · {n} days</span></span>
                <span class="badge gold">{dayN ? 'Day ' + dayN + ' of ' + n : rel(p.start)}</span></div>
            </button>
          );
        })}
      </>)}
      {open && <SessionSheet s={open.new ? null : sessions.find((x) => x.id === open.id) || open} newDate={open.date} all={sessions} progs={progs} onClose={() => setOpen(null)} />}
      {plan && <PlanSessions progs={progs} onClose={() => setPlan(false)} />}
      {focusOpen && <AddFocus onClose={() => setFocusOpen(false)} />}
      {mark && <MarkUnavailable full={full} unav={unav} onClose={() => setMark(false)} />}
    </div>
  );
}

/* ---------- select many sessions to change or delete ---------- */
function PickSessions({ sessions, ok, range: rg, setRange, onDone }) {
  const [picked, setPicked] = useState(new Set());
  const [change, setChange] = useState(false);
  const list = sessions.filter((s) => s.date >= rg.from && s.date <= rg.to).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const chosen = list.filter((s) => picked.has(s.id));
  const set = (ids, on) => { const n = new Set(picked); ids.forEach((id) => (on ? n.add(id) : n.delete(id))); setPicked(n); };
  const W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const del = () => { delSessions(chosen.map((s) => s.id)); toast(plural(chosen.length, 'session') + ' deleted'); setPicked(new Set()); };
  return (
    <div class="card" style="margin-top:12px">
      <div class="row"><b class="grow">Select sessions</b><button class="lnk" onClick={onDone}>Done</button></div>
      <div class="g2" style="margin-top:8px">
        <Text label="From" type="date" value={rg.from} onSave={(v) => v && setRange({ ...rg, from: v, to: rg.to < v ? v : rg.to })} />
        <Text label="To" type="date" value={rg.to} onSave={(v) => v && setRange({ ...rg, to: v })} />
      </div>
      <div class="chips">
        <button class="chip" onClick={() => set(list.map((s) => s.id), true)}>All {list.length}</button>
        <button class="chip" onClick={() => setPicked(new Set())}>None</button>
        {W.map((w, i) => { const ids = onWeekdays(list, [i]).map((s) => s.id); const on = ids.length > 0 && ids.every((id) => picked.has(id)); return ids.length ? <button class={'chip' + (on ? ' on' : '')} onClick={() => set(ids, !on)}>{w}s</button> : null; })}
      </div>
      {!ok ? <p class="mute">Loading…</p> : !list.length ? <p class="small mute">No sessions between these dates.</p> : (
        <div class="list" style="margin-top:8px">{list.map((s) => (
          <label class="li" style="cursor:pointer">
            <input type="checkbox" style="width:22px;height:22px;flex:none" checked={picked.has(s.id)} onChange={(e) => set([s.id], e.target.checked)} />
            <span class="grow"><span class="t">{fmtShort(s.date)} · {s.title || 'Prayer'} · {hm(s.start)}</span>
              <div class="s">{(s.leads || []).map((l) => l.name).join(', ') || 'No leads'}{s.host ? ' · Host: ' + s.host : ''}{s.note ? ' · ' + s.note : ''}</div></span>
          </label>
        ))}</div>
      )}
      <div class="btns" style="position:sticky;bottom:calc(var(--nav) + 14px + var(--safe-b));background:var(--card);padding:8px 0">
        <button class="btn pri" disabled={!chosen.length} onClick={() => setChange(true)}>Change {chosen.length || ''}</button>
        {chosen.length > 0 && <Confirm onYes={del} confirmText={'Tap again: delete ' + plural(chosen.length, 'session')}>Delete {chosen.length}</Confirm>}
      </div>
      {change && <ChangeSessions chosen={chosen} onClose={() => setChange(false)} />}
    </div>
  );
}

/** One change applied to every chosen session. Empty boxes leave that part as it is. */
function ChangeSessions({ chosen, onClose }) {
  const [f, setF] = useState({ title: '', start: '', end: '', host: '', moderator: '', note: '', clearHost: false });
  const up = (v) => setF({ ...f, ...v });
  const save = () => {
    const list = chosen.map((s) => {
      const d = {};
      if (clean(f.title)) d.title = clean(f.title);
      if (f.start || f.end) { d.start = f.start || s.start; d.end = f.end || s.end; d.leads = moveLeads(s, d.start, d.end); }
      if (f.clearHost) d.host = ''; else if (clean(f.host)) d.host = clean(f.host);
      if ('host' in d) slotCovers(s, 'host').forEach(([k]) => { d['covers.' + k] = DELETE; }); // the new host is who you just named
      if (clean(f.moderator)) d.moderator = clean(f.moderator);
      if (clean(f.note)) d.note = clean(f.note);
      return { id: s.id, data: d };
    }).filter((x) => Object.keys(x.data).length);
    if (!list.length) { toast('Fill in what should change first.', true); return; }
    changeSessions(list);
    toast(plural(list.length, 'session') + ' changed');
    onClose();
  };
  return (
    <Sheet title={'Change ' + plural(chosen.length, 'session')} onClose={onClose}>
      <p class="small mute">Only what you fill in changes. Leave a box empty to keep each session's own value.</p>
      <Text label="Title" value={f.title} onSave={(v) => up({ title: v })} />
      <div class="g2">
        <Text label="Starts" type="time" value={f.start} onSave={(v) => up({ start: v })} />
        <Text label="Ends" type="time" value={f.end} onSave={(v) => up({ end: v })} />
      </div>
      <div class="g2">
        <PersonText check label="Host" value={f.host} onSave={(v) => up({ host: v, clearHost: false })} />
        <PersonText label="Moderator" value={f.moderator} onSave={(v) => up({ moderator: v })} />
      </div>
      <Toggle label="Remove the host from these sessions" on={f.clearHost} onChange={(v) => up({ clearHost: v })} />
      <Text label="Note (e.g. prayer focus)" value={f.note} onSave={(v) => up({ note: v })} />
      <button class="btn pri block" onClick={save}>Apply to {plural(chosen.length, 'session')}</button>
    </Sheet>
  );
}

/* ---------- the prayer focus for many dates, from one paste ---------- */
const FOCUS_DAYS = 60;

function AddFocus({ onClose }) {
  const t = today();
  const [text, setText] = useState('');
  const [sessions, ok, known] = usePrayers([['date', '>=', addDays(t, -1)], ['date', '<=', addDays(t, FOCUS_DAYS)]], true, true);
  const coming = sessions.filter((s) => s.date >= t);
  const dates = [...new Set(coming.map((s) => s.date))].sort();
  const read = parseFocus(text, dates, t);
  const days = dates.filter((d) => read.byDate.has(d)).map((d) => {
    const own = coming.filter((s) => s.date === d);
    const focus = read.byDate.get(d);
    const replaced = own.map((s) => clean(s.note)).find((n) => n && focusText(n) !== focus);
    return { date: d, focus, own, replaced };
  });
  const count = days.reduce((n, d) => n + d.own.length, 0);
  const left = [...read.titles, ...read.past];
  const save = () => {
    changeSessions(days.flatMap((d) => d.own.map((s) => ({ id: s.id, data: { note: d.focus } }))));
    toast('Prayer focus added to ' + plural(count, 'session'));
    onClose();
  };
  const waiting = !ok || !known;
  const label = read.unread.length ? 'Fix the red ' + (read.unread.length === 1 ? 'line' : 'lines') + ' first'
    : waiting ? 'Checking the rota. This needs a connection…'
    : count ? 'Add to ' + plural(count, 'session') : 'Paste the list first';
  return (
    <Sheet title="Prayer focus" onClose={onClose}>
      <p class="small mute">Paste the whole list, one date on each line. Every session on a date gets that date's focus.</p>
      <Text label="Focus for each date" multiline rows={7} value={text} onSave={setText} placeholder={'5 Jan: Thanksgiving\n6 Jan: Families\n11 - 17 Jan: The nations'} />
      {!waiting && read.unread.length > 0 && <Unread list={read.unread} />}
      {!waiting && read.empty.length > 0 && <div class="warn"><b>No session on these dates:</b> {read.empty.join('; ')}</div>}
      {days.length > 0 && (
        <div class="list" style="margin:10px 0">
          {days.map((d) => (
            <div class="li static">
              <span class="grow">
                <span class="t">{fmtDay(d.date)}</span>
                <div class="s">{d.focus}</div>
                {d.replaced && <div class="s">Replaces: {d.replaced}</div>}
              </span>
              <span class="small mute nowrap">{plural(d.own.length, 'session')}</span>
            </div>
          ))}
        </div>
      )}
      {text && !waiting && left.length > 0 && <p class="tiny mute">Left out (a heading, or a day that has passed): {left.join('; ')}</p>}
      <button class="btn pri block" disabled={!count || waiting || read.unread.length > 0} onClick={save}>{label}</button>
    </Sheet>
  );
}

/* ---------- week grid: seven days, gaps in red ---------- */
/* Owners and the Technical lead see what needs fixing. Everyone else sees the days they lead, without other people's gaps. */
function WeekGrid({ sessions, unav, weekStart, setWeekStart, sel, setSel, minWeek, needs, manage, isMine }) {
  const t = today();
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const last = addDays(weekStart, 6);
  return (
    <div class="wk">
      <div class="wk-head">
        <button class="icon" aria-label="Previous week" disabled={weekStart <= minWeek} onClick={() => setWeekStart(addDays(weekStart, -7))}><Icon n="back" /></button>
        <b class="grow center">{fmtShort(weekStart)} to {fmtShort(last)}</b>
        <button class="icon" aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))}><Icon n="chev" /></button>
      </div>
      <div class="wk-grid">
        {days.map((d, i) => {
          const ss = sessions.filter((s) => s.date === d);
          const mineHere = ss.some((s) => (s.leads || []).some(isMine) || isMine({ name: s.host }));
          const bad = manage && ss.some(needs);
          const clash = ss.some((s) => (s.leads || []).some((l) => (manage || isMine(l)) && isUnavailable(l, d, unav)));
          const state = !ss.length ? 'none' : bad ? 'gap' : !manage && mineHere ? 'mine' : 'ok';
          return (
            <button class={'wk-cell ' + state + (d === sel ? ' sel' : '') + (d === t ? ' today' : '') + (d < t ? ' past' : '')} onClick={() => setSel(d)} aria-label={fmtDay(d) + (ss.length ? ', ' + plural(ss.length, 'session') + (bad ? ', needs attention' : '') : ', no sessions')}>
              <span class="wd">{WEEKDAYS[parseDate(d).getDay()]}</span>
              <b>{+d.slice(8)}</b>
              <span class="mark">{state === 'none' ? '' : state === 'gap' ? '!' : state === 'mine' ? <Icon n="user" size={14} /> : <Icon n="check" size={14} />}</span>
              {clash && <i class={'clash' + (manage ? '' : ' me')} title={manage ? 'A lead is unavailable' : 'You are on the rota on a date you said you are unavailable'} />}
            </button>
          );
        })}
      </div>
      <div class="wk-key">
        <b>Days:</b>
        {manage
          ? <><span><i class="k ok" />Covered</span><span><i class="k gap" />Needs attention</span><span><i class="k clash" />Lead unavailable</span></>
          : <><span><i class="k mine" />You lead or host</span><span><i class="k ok" />Planned</span><span><i class="k clash me" />On a date you can't make</span></>}
      </div>
    </div>
  );
}

/** Leads and uncovered gaps, in the order they happen through the session. */
function timelineItems(session, leads, gaps) {
  const toM = (x) => { const m = /^(\d{1,2}):(\d{2})/.exec(x || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const base = toM(session.start) || 0;
  const at = (x) => { let m = toM(x); if (m == null) return base; if (m < base) m += 1440; return m; };
  return [
    ...sharedTimes(leads).map((x) => ({ slot: x, at: at(x.start) })),
    ...gaps.map((g) => ({ gap: g, at: at(g.start) }))
  ].sort((a, b) => a.at - b.at);
}

/* ---------- one day as a timeline ---------- */
function DayTimeline({ date, sessions, unav, isMine, onOpen, canOpen, full, onAdd, manage }) {
  const now = new Date(useNow());
  return (
    <div style="margin-top:16px">
      <div class="month">{date === today() ? 'Today · ' : ''}{fmtDay(date)}</div>
      {!sessions.length && (
        <div class="empty">
          <b>No sessions this day</b>
          {full ? <div class="btns" style="justify-content:center"><button class="btn sm" onClick={onAdd}><Icon n="plus" />Add a session</button></div> : 'Nothing is on the rota for this day.'}
        </div>
      )}
      {sessions.map((s) => {
        const gp = leadGaps(s);
        const leads = s.leads || [];
        return (
          <div class="tl-session">
            <button class="tl-head" onClick={() => onOpen(s)} disabled={!canOpen}>
              <span class="grow"><b>{s.title || 'Prayer'}</b><span class="small mute" style="display:block">{span(s.start, s.end)}</span></span>
              {prayerNow(s, now) && !sharedTimes(leads).some((x) => slotState(s, x, now) === 'now') && <NowMark />}
              {!clean(s.host) && manage ? <span class="badge bad">No host</span> : null}
            </button>
            {clean(s.host) && <div class="tl-role"><span>Host</span>{s.host}</div>}
            {s.moderator && <div class="tl-role"><span>Moderator</span>{s.moderator}</div>}
            {focusText(s.note) && <div class="tl-role"><span>Focus</span>{focusText(s.note)}</div>}
            <div class="tl">
              {timelineItems(s, leads, manage ? gp : []).map((it) => it.gap ? (
                <div class="tl-item gap">
                  <span class="tl-time">{hm(it.gap.start)}</span>
                  <span class="tl-body"><b>{it.gap.all ? 'No leads yet' : 'Nobody leading'}</b><span class="small"> {it.gap.all ? '' : span(it.gap.start, it.gap.end)}</span></span>
                </div>
              ) : (() => {
                const x = it.slot;
                const isAway = x.leads.some((l) => isUnavailable(l, s.date, unav));
                const state = slotState(s, x, now);
                return (
                  <div class={'tl-item' + (state ? ' is-' + state : '') + (x.leads.some(isMine) ? ' me' : '') + (isAway ? ' bad' : '')}>
                    <span class="tl-time">{state === 'now' ? 'Now' : x.start ? hm(x.start) : someUntimed(s) ? 'No time' : hm(s.start)}</span>
                    <span class="tl-body"><b><LeadNames leads={x.leads} date={s.date} unav={unav} isMine={isMine} /></b>{x.start && x.end && <span class="small mute" style="display:block">{state === 'now' ? 'until ' + hm(x.end) : span(x.start, x.end)}</span>}</span>
                  </div>
                );
              })())}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- unavailable dates ---------- */
function Unavailable({ unav, seeAll, full, email, onMark }) {
  const t = today();
  const upcoming = unav.filter((u) => u.date >= t).sort((a, b) => a.date.localeCompare(b.date) || String(a.name).localeCompare(String(b.name)));
  const mine = upcoming.filter((u) => lower(u.email) === email);
  const shown = seeAll ? upcoming : mine;
  return (
    <div>
      <Sec title="Unavailable dates" count={shown.length || null}><button class="lnk" onClick={onMark}>{full ? '+ Add for someone' : '+ Mark a date'}</button></Sec>
      <p class="small mute" style="margin:-4px 0 8px">{full || seeAll ? 'Dates people have said they cannot serve. A lead assigned on one of these dates is flagged on the rota.' : 'Dates you cannot lead. The Operations Director sees these when planning the rota.'}</p>
      {!shown.length ? <div class="empty"><b>No dates marked</b>Nobody has marked a date they can't serve.</div> : (
        <div class="list">{shown.map((u) => (
          <div class="li static">
            <span class="datebox" style="width:46px"><b>{+u.date.slice(8)}</b><span>{fmtShort(u.date).split(' ')[1]}</span></span>
            <span class="grow"><span class="t">{seeAll ? u.name || u.email : fmtDay(u.date)}</span><div class="s">{seeAll ? fmtDay(u.date) : ''}{u.note ? (seeAll ? ' · ' : '') + u.note : ''}</div></span>
            {(full || lower(u.email) === email) && <button class="icon" aria-label="Remove" onClick={() => delUnavailable(u.id)}><Icon n="trash" /></button>}
          </div>
        ))}</div>
      )}
    </div>
  );
}

function MarkUnavailable({ full, unav, onClose }) {
  const { email, name, everyone: ppl } = useApp();
  const t = today();
  const [f, setF] = useState({ who: full ? '' : email, from: addDays(t, 1), to: '', note: '' });
  const up = (v) => setF({ ...f, ...v });
  const person = full ? ppl.find((p) => (p.email || p.name) === f.who) : null;
  const save = () => {
    if (!f.from) { toast('Pick a date first.', true); return; }
    if (f.to && f.to < f.from) { toast('"Until" is before the first date. Check both.', true); return; }
    const to = f.to || f.from;
    if (daysBetween(f.from, to) > 92) { toast('That is more than 3 months. Mark it in shorter parts.', true); return; }
    const dates = [];
    for (let d = f.from; d <= to; d = addDays(d, 1)) dates.push(d);
    const who = full ? person || { name: clean(f.who), email: '' } : { name, email };
    if (!clean(who.name) && !who.email) { toast('Say who is unavailable.', true); return; }
    const isNew = (date) => !isUnavailable(who, date, unav); // a date marked before is not listed twice
    addUnavailable(dates.filter(isNew).map((date) => ({ date, email: lower(who.email || ''), name: who.name || '', note: clean(f.note), by: email })));
    toast(plural(dates.length, 'date') + ' marked unavailable');
    onClose();
  };
  return (
    <Sheet title={full ? 'Mark someone unavailable' : 'Mark dates you cannot serve'} onClose={onClose}>
      {full && <Select label="Who" value={f.who} onSave={(v) => up({ who: v })} options={[['', 'Choose a person'], ...ppl.map((p) => [p.email || p.name, p.name])]} />}
      <div class="g2">
        <Text label={f.to ? 'From' : 'Date'} type="date" value={f.from} onSave={(v) => up({ from: v })} />
        <Text label="Until (optional)" type="date" value={f.to} onSave={(v) => up({ to: v })} />
      </div>
      <Text label="Note (optional)" value={f.note} onSave={(v) => up({ note: v })} placeholder="e.g. Travelling, exams" />
      <button class="btn pri block" onClick={save}>Save</button>
    </Sheet>
  );
}

/** Edit one session. Owners edit everything; the Technical lead only host and headcount. */
function SessionSheet({ s, newDate, all, progs, onClose }) {
  const app = useApp();
  const { full, settings, everyone, email } = app;
  const isNew = !s;
  const [d, setD] = useState(s || newSession(settings, newDate ? { date: newDate } : {}));
  const [paste, setPaste] = useState(false);
  const [swap, setSwap] = useState(null);
  const up = (v) => { const n = { ...d, ...v }; setD(n); if (!isNew) saveSession(d.id, full ? v : { ...v, updatedBy: email }); };
  const leads = d.leads || [];
  /* while a time is being typed, slots are worked out from how they were before it, so "1", "18", "18:00" never pile up */
  const beforeTimes = useRef(null);
  const setLeads = (l) => { beforeTimes.current = null; up({ leads: l }); };
  /* a cleared box is someone still choosing: a session with no date or time would vanish from the rota */
  const setDate = (v) => {
    if (!v || v === d.date) return;
    const first = withoutCovers(d); // a cover is for one day only, so the first people come back
    saveSlot({ date: v, ...(d.covers ? { leads: first.leads, host: first.host } : {}) }, Object.fromEntries(Object.keys(d.covers || {}).map((k) => ['covers.' + k, DELETE])));
  };
  const setTime = (v) => {
    if (!Object.values(v)[0]) return;
    const box = Object.keys(v)[0];
    if (!beforeTimes.current || beforeTimes.current.box !== box) beforeTimes.current = { box, start: d.start, end: d.end, leads };
    const next = { start: d.start, end: d.end, ...v };
    up({ ...v, ...(next.start && next.end ? { leads: moveLeads(beforeTimes.current, next.start, next.end) } : {}) });
  };
  /* naming someone yourself settles the slot, so a cover saved for it earlier no longer applies */
  const dropCovers = (tag, oldTag) => Object.fromEntries(slotCovers(d, tag, oldTag).map(([k]) => ['covers.' + k, DELETE]));
  const saveSlot = (v, dropped) => {
    beforeTimes.current = null;
    const covers = { ...(d.covers || {}) };
    Object.keys(dropped).forEach((k) => delete covers[k.slice('covers.'.length)]);
    setD({ ...d, ...v, ...(d.covers ? { covers } : {}) });
    if (!isNew) saveSession(d.id, { ...v, ...dropped });
  };
  const phoneOf = (l) => (personFor(l.name, l.email, everyone) || {}).phone;
  /* a new name on a slot brings that person's own email, never the last one's */
  const setName = (i, name) => {
    saveSlot({ leads: arr.set(leads, i, { name, email: nameToSave(name, everyone).email }) }, dropCovers(slotId(leads[i], i), 'l' + i));
  };
  const setHost = (v) => {
    const host = clean(v);
    if (host === clean(d.host)) return;
    if (full) { saveSlot({ host }, dropCovers('host')); return; }
    up({ host });
    /* the Technical lead cannot remove a cover, so the person who took it would still show */
    if (slotCovers(d, 'host').some(([, c]) => lower(c.from) === lower(host))) toast('Someone is covering for ' + host + '. Ask Operations to tap Undo.', true);
  };
  const [copied, setCopied] = useState(false);
  const copyToNextDay = () => {
    const { id, ...plan } = withoutCovers(d);
    const date = addDays(d.date, 1);
    if (all.some((x) => x.date === date && x.start === d.start && lower(x.title) === lower(d.title))) { toast(fmtDay(date) + ' already has this session.', true); return; }
    setDoc(P.prayer(uid()), { ...plan, date, headcount: '', note: '', createdAt: Date.now(), updatedAt: Date.now() });
    setCopied(true);
    toast('Copied to ' + fmtDay(date));
  };
  const addLead = () => {
    const last = leads[leads.length - 1];
    /* a new lead follows the last one; when no time is left, the times stay empty until "Split time" */
    const start = !last ? d.start : last.end && last.end !== d.end ? last.end : '';
    setLeads([...leads, { id: uid(), name: '', email: '', start, end: start ? d.end : '' }]);
  };
  const wrongEnd = endsWrong(d.start, d.end);
  const create = () => {
    if (wrongEnd) { toast('Check the times: it ends before it starts.', true); return; }
    setDoc(P.prayer(uid()), { ...d, createdAt: Date.now(), updatedAt: Date.now() }); toast('Session added');
    onClose();
  };
  if (!full) {
    return (
      <Sheet title={fmtDay(d.date) + ' · ' + span(d.start, d.end)} onClose={onClose}>
        <PersonText check label="Host (Technical)" value={d.host} onSave={setHost} />
        <Text label="Headcount (optional)" inputMode="numeric" value={d.headcount} onSave={(v) => up({ headcount: v })} hint="One number, if you glanced at the participant count. Never required." />
        <p class="small mute">Leads: {leads.map((l) => l.name).join(', ') || 'none yet'}</p>
      </Sheet>
    );
  }
  return (
    <Sheet title={isNew ? 'New prayer session' : 'Prayer session'} onClose={onClose}>
      <Text label="Title" value={d.title} onSave={(v) => clean(v) && up({ title: v })} />
      <div class="g3">
        <Text label="Date" type="date" value={d.date} onSave={setDate} />
        <Text label="Starts" type="time" value={d.start} onSave={(v) => setTime({ start: v })} />
        <Text label="Ends" type="time" value={d.end} onSave={(v) => setTime({ end: v })} />
      </div>
      {wrongEnd && <div class="warn"><b>Check the times.</b> {hm(d.end)} is not after {hm(d.start)}.</div>}
      <div class="g2">
        <PersonText check label="Host (Technical)" value={d.host} onSave={setHost} />
        <PersonText label="Moderator (optional)" value={d.moderator} onSave={(v) => up({ moderator: v })} />
      </div>
      <div class="row" style="margin-top:4px"><b class="grow">Leads ({leads.length})</b>
        <button class="btn sm" onClick={() => setPaste(true)}>Paste</button>
        {leads.length > 1 && <button class="btn sm" onClick={() => setLeads(splitEvenly(d))} title="Share the time equally">Split time</button>}
      </div>
      {someUntimed(d) && <div class="warn"><b>Some leads have no time.</b> Set it, or tap <b>Split time</b> to share the session equally. Until then they are told it begins at {hm(d.start)}.</div>}
      <div class="card" style="padding:2px 12px;margin-top:8px">
        {!leads.length && <p class="small mute">No leads yet. Add them one by one, or paste the prayer team's schedule.</p>}
        {leads.map((l, i) => (
          <div class="lead-row">
            <span class="num">{i + 1}</span>
            <div class="grow">
              <PersonText check className="nm" value={l.name} known={!!l.email} placeholder="Lead's name" onSave={(v) => clean(v) !== l.name && setName(i, clean(v))} />
              <div class="times" style="margin-top:6px">
                <input type="time" value={l.start} aria-label="From" onChange={(e) => setLeads(arr.set(leads, i, { start: e.target.value }))} />
                <input type="time" value={l.end} aria-label="To" onChange={(e) => setLeads(arr.set(leads, i, { end: e.target.value }))} />
              </div>
            </div>
            <div class="acts row" style="gap:0">
              {phoneOf(l) && <button class="icon" aria-label={'WhatsApp ' + l.name} onClick={() => openWA(phoneOf(l), leadMessage(settings, l, d))}><Icon n="wa" /></button>}
              {!isNew && <button class="icon" aria-label="Swap with another lead" onClick={() => setSwap(i)}><Icon n="swap" /></button>}
              <RowTools i={i} n={leads.length} onMove={(i, dd) => setLeads(arr.move(leads, i, dd))} onDel={(i) => { saveSlot({ leads: arr.del(leads, i) }, dropCovers(slotId(leads[i], i), 'l' + i)); }} />
            </div>
          </div>
        ))}
        <button class="lnk" onClick={addLead}>+ Add lead</button>
      </div>
      <Select label="Part of an event (optional)" value={d.programmeId} onSave={(v) => up({ programmeId: v })} options={[['', 'No, regular prayer'], ...progs.map((p) => [p.id, p.name])]} />
      <div class="g2">
        <Text label="Headcount (optional)" inputMode="numeric" value={d.headcount} onSave={(v) => up({ headcount: v })} />
        <Text label="Note" value={d.note} onSave={(v) => up({ note: v })} />
      </div>
      {isNew ? <button class="btn pri block" onClick={create}>Add session</button> : (
        <div class="btns">
          <button class="btn" disabled={copied} onClick={copyToNextDay}><Icon n="copy" />{copied ? 'Copied' : 'Copy to next day'}</button>
          <Confirm onYes={() => { delSession(d.id); onClose(); }}>Delete</Confirm>
        </div>
      )}
      {paste && <PasteLeads within={{ start: d.start, end: d.end }} onClose={() => setPaste(false)} onAdd={(l) => { setLeads([...leads, ...l]); setPaste(false); }} />}
      {swap != null && <SwapSheet s={d} i={swap} all={all} onClose={() => setSwap(null)} onSwapped={(nl) => {
        const settled = slotCovers(d, slotId(leads[swap], swap), 'l' + swap).map(([k]) => k);
        beforeTimes.current = null;
        setD({ ...d, leads: nl, ...(d.covers ? { covers: Object.fromEntries(Object.entries(d.covers).filter(([k]) => !settled.includes(k))) } : {}) });
      }} />}
    </Sheet>
  );
}

function PasteLeads({ within, onClose, onAdd }) {
  const { everyone } = useApp();
  const [t, setT] = useState('');
  const list = parseList(t, within);
  const parsed = list.leads.map((l) => ({ id: uid(), ...l, ...nameToSave(l.name, everyone) }));
  return (
    <Sheet title="Paste leads" onClose={onClose}>
      <p class="small mute">One lead per line, with times if you have them: <b>05:00-05:20 Sis. Joy</b>. Without times, use Split time afterwards.</p>
      <textarea rows="10" value={t} onInput={(e) => setT(e.target.value)} placeholder={'05:00-05:20 Sis. Joy\n05:20-05:40 Bro. Femi\n05:40-06:00 Pastor Ade'} />
      <Unread list={list.unread} />
      {parsed.length > 0 && <div class="note">{slotTexts(parsed).map((line) => <div class="small">{line}</div>)}<NotUsed titles={list.titles} /></div>}
      <UnclearNames names={list.leads.map((l) => l.name)} />
      <button class="btn pri block" style="margin-top:10px" disabled={!parsed.length || list.unread.length > 0} onClick={() => onAdd(parsed)}>Add {parsed.length ? plural(parsed.length, 'lead') : 'leads'}</button>
    </Sheet>
  );
}

/** One line for each time, with everyone who shares it: "5:00 pm to 6:00 pm Ada and Ben". */
const slotTexts = (leads) => sharedTimes(leads).map((x) => (x.start ? span(x.start, x.end) + ' ' : '') + (x.leads[0].title ? x.leads[0].title + ': ' : '') + andList(x.leads.map((l) => l.name)));

/** Pasted lines that could not be read, each with the reason. Nothing is added while one is left. */
function Unread({ list }) {
  if (!list.length) return null;
  return (
    <div class="warn err" role="alert">
      <b>{plural(list.length, 'line')} to correct:</b>
      {list.map((u) => <div class="small" style="overflow-wrap:anywhere;margin-top:4px"><span style="color:var(--bad);font-weight:600">{u.line}</span><div class="mute">{u.why}</div></div>)}
    </div>
  );
}

/** Pasted names that alerts cannot reach: those that fit two people, and those that fit nobody. */
function UnclearNames({ names }) {
  const { everyone } = useApp();
  const unclear = [...new Map(names.map((n) => settleNames(n, everyone).unclear).filter(Boolean).map((u) => [lower(u.name), u])).values()];
  const unknown = [...new Map(names.filter((n) => clean(n) && !whoFits(n, everyone).length).map((n) => [lower(n), clean(n)])).values()];
  /* "Ada Bello" when People only has "Ada": it may be her, or somebody else */
  const close = [...new Map(names.filter((n) => personFor(n, '', everyone) && !nameToSave(n, everyone).email && lower(personFor(n, '', everyone).name) !== lower(n)).map((n) => [lower(n), n])).values()];
  return (<>
    {close.length > 0 && (
      <div class="warn">
        <b>Is this the same person?</b>
        {close.map((n) => <div class="small">{n}: the closest in People is {personFor(n, '', everyone).name}, who would get the alerts.</div>)}
        <div class="small mute">If it is the same person, write the name as it is in People. If not, add them in People first.</div>
      </div>
    )}
    {unclear.length > 0 && (
      <div class="warn">
        <b>Write these names in full</b>, so the alerts reach the right person:
        {unclear.map((u) => <div class="small">{u.name}: {u.fits.map((p) => p.name).join(' or ')}</div>)}
      </div>
    )}
    {unknown.length > 0 && (
      <div class="warn">
        <b>Not in People or Teams:</b> {unknown.join(', ')}
        <div class="small mute">Check the spelling. They will be on the rota, but no alert can reach them.</div>
      </div>
    )}
  </>);
}

/** Swap one lead with a lead in another session; both sessions update at once. */
function SwapSheet({ s, i, all, onClose, onSwapped }) {
  const a = s.leads[i];
  /* further ahead than the rota on screen, so a swap with someone at the end of the month is possible */
  const [ahead, ok] = usePrayers([['date', '>=', today()], ['date', '<=', addDays(today(), 45)]]);
  const known = new Map([...all, ...ahead].map((x) => [x.id, x]));
  const others = [...known.values()].filter((x) => x.id !== s.id && x.date >= today()).sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start)).slice(0, 90);
  const doSwap = (o, j) => {
    const b = o.leads[j];
    const nl = arr.set(s.leads, i, { name: b.name, email: b.email || '' });
    const ol = arr.set(o.leads, j, { name: a.name, email: a.email || '' });
    const settled = (x, k) => Object.fromEntries(slotCovers(x, slotId(x.leads[k], k), 'l' + k).map(([key]) => ['covers.' + key, DELETE]));
    saveSession(s.id, { leads: nl, ...settled(s, i) });
    saveSession(o.id, { leads: ol, ...settled(o, j) });
    onSwapped(nl);
    toast(`${a.name} and ${b.name} swapped`);
    onClose();
  };
  return (
    <Sheet title={'Swap ' + (a.name || 'this lead')} onClose={onClose}>
      <p class="small mute">Pick who {a.name || 'they'} swaps with. Each takes the other's slot.</p>
      {!others.some((o) => (o.leads || []).length) && (ok ? <Empty title="No other leads in upcoming sessions" /> : <p class="mute">Loading…</p>)}
      {others.filter((o) => (o.leads || []).length).map((o) => (
        <div><div class="month">{fmtDay(o.date)} · {hm(o.start)}</div>
          <div class="list">{o.leads.map((l, j) => <button class="li" onClick={() => doSwap(o, j)}><span class="grow"><span class="t">{l.name}</span><div class="s">{span(l.start || o.start, l.end || o.end)}</div></span><Icon n="swap" /></button>)}</div>
        </div>
      ))}
    </Sheet>
  );
}

/** Headings and notes that were passed over, so a person called "June" is not dropped unseen. */
function NotUsed({ titles }) {
  const all = [...new Set(titles)];
  if (!all.length) return null;
  return <div class="small" style="margin-top:4px">Not used: {all.slice(0, 6).join('; ')}{all.length > 6 ? ' and more' : ''}</div>;
}

/** What was understood from a schedule written by date, every date of it with the names as they will be saved. */
function DatesRead({ byDate }) {
  const { everyone } = useApp();
  const [all, setAll] = useState(false);
  const { rows, unmatched, titles } = byDate;
  const shown = all ? rows : rows.slice(0, 3);
  const slotsOf = (r) => slotTexts(r.leads.map((l) => ({ ...l, name: nameToSave(l.name, everyone).name })));
  const extra = (r) => (r.host ? ' · Host: ' + nameToSave(r.host, everyone).name : '') + (r.moderator ? ' · Moderator: ' + nameToSave(r.moderator, everyone).name : '');
  return (
    <div class="note">
      <b>By date:</b> {plural(rows.length, 'date')} read.
      {shown.map((r) => (r.leads.some((l) => l.start) ? (
        <div class="small" style="margin-top:6px">
          <b>{fmtDay(r.date)}</b>{extra(r)}
          {slotsOf(r).map((line) => <div>{line}</div>)}
        </div>
      ) : <div class="small">{fmtDay(r.date)}: {slotsOf(r).join(', ')}{extra(r)}</div>))}
      {rows.length > 3 && <button class="lnk" onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show all ' + rows.length + ' to check'}</button>}
      <NotUsed titles={titles} />
      {unmatched.length > 0 && <div style="color:var(--bad);margin-top:4px">Not between From and To, so left out: {unmatched.slice(0, 3).join('; ')}{unmatched.length > 3 ? ' and ' + (unmatched.length - 3) + ' more' : ''}</div>}
    </div>
  );
}

/** Create a run of sessions at once: the same lead(s) every day, leads taking turns, or a schedule written by date. */
function PlanSessions({ progs, onClose }) {
  const { settings, everyone } = useApp();
  const t = today();
  const [f, setF] = useState({ from: t, to: addDays(t, 6), days: [0, 1, 2, 3, 4, 5, 6], start: settings.prayer.start, end: settings.prayer.end, title: 'Daily prayer', host: '', moderator: '', note: '', leads: '', programmeId: '', split: true, mode: '', ownTimes: null });
  const [busy, setBusy] = useState(false);
  const up = (v) => setF({ ...f, ...v });
  const [existing, , known] = usePrayers([['date', '>=', f.from], ['date', '<=', f.to]], !!(f.from && f.to), true); // to leave days that already have this session
  const inSession = parseByDate(f.leads, f.from, f.to, { start: f.start, end: f.end });
  /* a month with mornings, evenings and single hours: each date's own times are used when they don't fit Starts and Ends */
  const asWritten = inSession && parseByDate(f.leads, f.from, f.to, OWN_TIMES);
  const canOwn = !!asWritten && asWritten.rows.length > 0 && !asWritten.unread.length;
  const own = canOwn && (f.ownTimes == null ? inSession.unread.length > 0 : f.ownTimes);
  const byDate = own ? asWritten : inSession;
  const list = byDate ? null : parseList(f.leads, { start: f.start, end: f.end });
  const lines = list ? list.lines : []; // one line is one turn, even when it names two people
  const mode = byDate ? 'date' : f.mode === 'turns' && lines.length > 1 ? 'turns' : 'all';
  const unread = (byDate || list).unread;
  const dates = [];
  for (let d = f.from; d && f.to && d <= f.to && dates.length < 370; d = addDays(d, 1)) if (f.days.includes(parseDate(d).getDay())) dates.push(d);
  const keyOf = (date, start, title) => [date, start, lower(title)].join('|');
  const taken = new Set(existing.map((s) => keyOf(s.date, s.start, s.title)));
  const isTaken = (s) => taken.has(keyOf(s.date, s.start, s.title || f.title));
  const planned = own ? sessionsByTime(byDate.rows) : [];
  const clash = new Set(existing.filter((s) => s.start === f.start && lower(s.title) === lower(f.title)).map((s) => s.date));
  const fix = unread.length > 0;
  const rows = own ? planned.filter((s) => !isTaken(s)) : planRota({ dates, turns: lines, mode, byDate, existing: clash });
  const wrongEnd = rows.some((r) => endsWrong(r.start || f.start, r.end || f.end));
  const skipped = own ? [...new Set(planned.filter(isTaken).map((s) => s.date))] : (mode === 'date' ? byDate.rows.map((r) => r.date) : dates).filter((d) => clash.has(d));
  const make = () => {
    setBusy(true); // a second tap must not make a second set
    const made = rows.map((r) => {
      let leads = r.leads.map((l) => ({ id: uid(), ...nameToSave(l.name, everyone), start: l.start, end: l.end }));
      if (leads.length === 1 && !leads[0].start) leads = [{ ...leads[0], start: f.start, end: f.end }];
      const who = (typed) => (clean(typed) ? nameToSave(clean(typed), everyone).name : '');
      const s = newSession(settings, { date: r.date, start: r.start || f.start, end: r.end || f.end, title: r.title || f.title, host: who(r.host || (list && list.host) || f.host), moderator: who(r.moderator || (list && list.moderator) || f.moderator), note: clean(f.note), programmeId: f.programmeId, leads });
      if (f.split && leads.length > 1 && leads.every((l) => !l.start)) s.leads = splitEvenly(s);
      return s;
    });
    addSessions(made);
    toast(plural(made.length, 'session') + ' added to the rota');
    onClose();
  };
  const W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return (
    <Sheet title="Plan sessions" onClose={onClose}>
      <Text label="Title" value={f.title} onSave={(v) => up({ title: v })} />
      <div class="g2">
        <Text label="From" type="date" value={f.from} onSave={(v) => v && up({ from: v, to: addDays(v, Math.max(0, daysBetween(f.from, f.to) || 0)) })} />
        <Text label="To" type="date" value={f.to} onSave={(v) => up({ to: v })} />
        {!own && <Text label="Starts" type="time" value={f.start} onSave={(v) => v && up({ start: v })} />}
        {!own && <Text label="Ends" type="time" value={f.end} onSave={(v) => v && up({ end: v })} />}
      </div>
      {mode !== 'date' && (<>
        <label class="f">On these days</label>
        <div class="chips" style="margin-top:-6px">{W.map((w, i) => <button class={'chip' + (f.days.includes(i) ? ' on' : '')} onClick={() => up({ days: f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i] })}>{w}</button>)}</div>
      </>)}
      <div class="g2">
        <PersonText check label="Host (optional)" value={f.host} onSave={(v) => up({ host: v })} hint="Technical can fill this in later." />
        <PersonText label="Moderator (optional)" value={f.moderator} onSave={(v) => up({ moderator: v })} />
      </div>
      <Text label="Leads (optional)" multiline rows={6} value={f.leads} onSave={(v) => up({ leads: v })}
        hint={'One line per date, such as "1 Jan Kelechi". For more than one lead: "1 Jan 17:00-19:00 Kelechi, 19:00-23:00 Julius". A plain list of names works too.'} />
      <Unread list={unread} />
      {canOwn && <Toggle label="Use the times in the schedule" hint="Each block of time becomes its own session." on={own} onChange={(v) => up({ ownTimes: v })} />}
      {mode === 'date' && <DatesRead byDate={byDate} />}
      {mode !== 'date' && lines.length > 0 && <div class="note"><b>Leads read:</b> {lines.map((l) => slotTexts(l).join(' and ')).join('; ')}<NotUsed titles={list.titles} /></div>}
      {mode !== 'date' && lines.length > 1 && (
        <div class="chips">
          <button class={'chip' + (mode === 'all' ? ' on' : '')} onClick={() => up({ mode: 'all' })}>All {list.leads.length} lead every session</button>
          <button class={'chip' + (mode === 'turns' ? ' on' : '')} onClick={() => up({ mode: 'turns' })}>Take turns, one per day</button>
        </div>
      )}
      <UnclearNames names={byDate ? byDate.rows.flatMap((r) => [...r.names, r.host, r.moderator]).filter(Boolean) : list.leads.map((l) => l.name)} />
      <Text label="Note (optional)" value={f.note} onSave={(v) => up({ note: v })} placeholder="e.g. Prayer focus" hint="Goes on every session made here. To give each weekday its own focus, use Select afterwards." />
      <Select label="Part of an event (optional)" value={f.programmeId} onSave={(v) => up({ programmeId: v })} options={[['', 'No, regular prayer'], ...progs.map((p) => [p.id, p.name])]} />
      <div class="note">{plural(rows.length, 'session')} will be created.{skipped.length ? ' ' + plural(skipped.length, 'date') + ' already ' + (skipped.length === 1 ? 'has' : 'have') + ' this session and will be left as they are (' + skipped.slice(0, 4).map(fmtShort).join(', ') + (skipped.length > 4 ? ' …' : '') + '). To redo them, delete them first with Select.' : ''}</div>
      {wrongEnd && <div class="warn"><b>Check the times.</b> A session ends before it starts, or at the same time.</div>}
      <button class="btn pri block" disabled={!rows.length || busy || !known || fix || wrongEnd} onClick={make}>{fix ? 'Fix the red ' + (unread.length === 1 ? 'line' : 'lines') + ' first' : busy ? 'Creating…' : !known ? 'Checking the rota. This needs a connection…' : 'Create ' + plural(rows.length, 'session')}</button>
    </Sheet>
  );
}
