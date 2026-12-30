import { useState, useEffect, useRef } from 'preact/hooks';
import { useApp, Icon, Text, Select, Sheet, Toggle, Empty, Sec, Confirm, Seg, toast, arr, RowTools } from '../ui.jsx';
import { planFor, todayItems, liveDate, minutesOn, finishState, isMulti, eventDates, mergeSeries, followPlan, sortedPlan } from '../lib/plan.js';
import { P, saveProg, savePriv, addTask } from '../lib/model.js';
import { getDoc } from '../lib/db.js';
import { firstName, uid, today, addDays, daysBetween, fmtDay, fmtShort, hm, toMin, span, diffMin, variance, fromMin, clean, lower, openWA, num, plural, isMeIn } from '../lib/util.js';
import { readFile, parseCSV, detect, clean as cleanRows, summarise } from '../lib/attendance.js';
import { people } from '../lib/people.js';
import { PersonText } from './person.jsx';
import { settleNames } from '../lib/people.js';
import { usePrayers, useLinkedPrayer, go } from '../lib/hooks.js';
import { saveSession, sessionMessage } from '../lib/model.js';

/* ---------------- plan: usual day, special days, leaders + Meet block ---------------- */
const RUN_VIEWS = [['usual', 'Usual day'], ['special', 'Special days'], ['leaders', 'Leaders']];

/** One editable list of run order items (used for the usual day and for each special day). */
function ItemsEditor({ items, onSave }) {
  const [paste, setPaste] = useState(false);
  return (
    <div class="card" style="padding:6px 12px">
      {!items.length && <p class="mute small">No items yet. Add them one by one, or paste a list.</p>}
      {items.map((r, i) => (
        <div style="padding:8px 0;border-top:1px solid var(--line)" key={r.id}>
          <div class="row">
            <div class="timebox"><Text type="time" value={r.time} onSave={(v) => onSave(arr.set(items, i, { time: v }))} /></div>
            <span class="small mute">to</span>
            <div class="timebox"><Text type="time" value={r.end} onSave={(v) => onSave(arr.set(items, i, { end: v }))} /></div>
          </div>
          <div style="margin-top:6px"><Text value={r.item} placeholder="Item (e.g. Word session)" onSave={(v) => onSave(arr.set(items, i, { item: v }))} /></div>
          <div class="row" style="margin-top:6px">
            <div class="grow"><PersonText value={r.who} placeholder="Usual leader (optional)" onSave={(v) => onSave(arr.set(items, i, { who: v }))} /></div>
            <RowTools i={i} n={items.length} onMove={(i, d) => onSave(arr.move(items, i, d))} onDel={(i) => onSave(arr.del(items, i))} />
          </div>
        </div>
      ))}
      <div class="btns"><button class="btn sm" onClick={() => onSave([...items, { id: uid(), time: '', end: '', item: '', who: '' }])}>+ Add item</button><button class="btn sm" onClick={() => setPaste(true)}>Paste a list</button></div>
      {paste && <PasteRun onClose={() => setPaste(false)} onAdd={(x) => { onSave([...items, ...x]); setPaste(false); }} />}
    </div>
  );
}

export { isMeIn };

/** Read-only run order. `me` highlights the items you lead; `now` marks the item running at this moment (today only). */
export function ReadItems({ items, me, now }) {
  let cur = -1;
  if (now) { const d = new Date(), m = d.getHours() * 60 + d.getMinutes(); items.forEach((r, i) => { const t = toMin(r.time); if (t != null && t <= m) cur = i; }); }
  return (
    <div class="list">{items.map((r, i) => {
      const mine = me && isMeIn(r.who, me);
      return (
        <div class={'li static' + (mine ? ' mine' : '')}>
          <span class="b6 nowrap" style="width:72px">{hm(r.time)}{r.end ? <div class="s mute" style="font-weight:400">to {hm(r.end)}</div> : null}</span>
          <span class="grow"><span class="t">{r.item}</span><div class="s">{r.who}</div></span>
          {i === cur ? <span class="badge gold">Now</span> : mine ? <span class="badge good">You</span> : null}
        </div>
      );
    })}</div>
  );
}

/** Day by day plan that directors can read (usual day, special days and the leaders set for each date). */
export function DayPlans({ prog: progIn, limit = 14, me }) {
  const prog = useLinkedPrayer(progIn);
  const t = today();
  const from = prog.start && t > prog.start ? addDays(t, -1) : prog.start;
  const dates = eventDates(prog).filter((d) => d >= (from || '')).slice(0, limit);
  return (
    <div>
      {dates.map((d) => {
        const { items, src, title } = todayItems(prog, null, d);
        if (!items.length && !title) return null;
        return (
          <div style="margin-bottom:14px">
            <div class="row"><b class="grow">{fmtDay(d)}{d === t ? ' · today' : ''}</b>{title ? <span class="badge gold">{title}</span> : src === 'special' ? <span class="badge gold">Special day</span> : null}</div>
            <ReadItems items={items} me={me} now={d === t} />
            {prog.dayInfo && prog.dayInfo[d] && clean(prog.dayInfo[d].questions) ? <div class="note small" style="white-space:pre-wrap;margin-top:8px"><b>Questions for the day</b>{'\n'}{prog.dayInfo[d].questions}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

function SpecialDays({ prog, readOnly, onChange }) {
  const list = prog.specialDays || [];
  const save = (l) => { onChange(); saveProg(prog.id, { specialDays: l }); };
  return (
    <div>
      <p class="small mute" style="margin:10px 0">A special day has its own run order, for example a Prayerthon. It replaces the usual day on that date only. The next day goes back to the usual day by itself.</p>
      {!list.length && <Empty title="No special days">All days follow the usual day.</Empty>}
      {list.map((sd, i) => (
        <div class="card">
          <div class="g2">
            <Text label="Date" type="date" value={sd.date} onSave={(v) => save(arr.set(list, i, { date: v }))} />
            <Text label="Name (shows everywhere)" value={sd.label} placeholder="6hrs Prayerthon" onSave={(v) => save(arr.set(list, i, { label: v }))} />
          </div>
          <ItemsEditor items={sd.items || []} onSave={(x) => save(arr.set(list, i, { items: x }))} />
          <Confirm className="btn sm ghost dng" onYes={() => save(arr.del(list, i))}>Remove this special day</Confirm>
        </div>
      ))}
      <div class="btns"><button class="btn sm" onClick={() => save([...list, { id: uid(), date: prog.start || '', label: '', items: [] }])}>+ Add a special day</button>
        {(prog.runOrder || []).length > 0 && <span class="small mute">Tip: paste a list to build it quickly.</span>}</div>
    </div>
  );
}

/** Type a name once and fill it for one session on every normal day. Special days are left alone. */
function FillAll({ titles, withItems, leaders, onSave }) {
  const { everyone } = useApp();
  const [title, setTitle] = useState('');
  const [who, setWho] = useState('');
  const pick = title || titles[0] || '';
  const run = (replace) => {
    const { text: name, unclear } = settleNames(who, everyone);
    if (!name) { toast('Type the name first.', true); return; }
    if (unclear) { toast('Which ' + unclear.name + '? Write ' + unclear.fits.map((p) => p.name).join(' or ') + '.', true); return; }
    const next = { ...leaders };
    let n = 0;
    withItems.forEach(({ d, items, src }) => {
      if (src === 'special') return;
      items.filter((r) => lower(r.item) === lower(pick)).forEach((r) => {
        if (!replace && next[d] && next[d][r.id]) return;
        next[d] = { ...(next[d] || {}), [r.id]: name }; n++;
      });
    });
    onSave(next);
    toast(n ? 'Set ' + name + ' on ' + n + (n === 1 ? ' day' : ' days') + '.' : 'Nothing to fill: every day already has a leader.');
  };
  if (!titles.length) return null;
  return (
    <div class="card">
      <b>Same leader on every day</b>
      <p class="small mute" style="margin:4px 0 8px">Pick a session, type a name, and fill it for all the normal days at once. Special days are not touched.</p>
      <Select value={pick} options={titles} onSave={setTitle} />
      <input list="people-list" style="margin-top:8px" value={who} placeholder="Who leads it?" onInput={(e) => setWho(e.target.value)} />
      <div class="btns"><button class="btn sm pri" onClick={() => run(false)}>Fill empty days</button><button class="btn sm" onClick={() => run(true)}>Replace every day</button></div>
    </div>
  );
}

/** One row per day. Fill in only who leads each session on that day. */
function Leaders({ prog, priv }) {
  const { settings, members } = useApp();
  const ppl = people(settings, members);
  const info = prog.dayInfo || {};
  const setInfo = (d, v) => saveProg(prog.id, { dayInfo: { ...info, [d]: { ...(info[d] || {}), ...v } } });
  const dates = eventDates(prog);
  const leaders = prog.leaders || {};
  const set = (date, id, v) => saveProg(prog.id, { leaders: { ...leaders, [date]: { ...(leaders[date] || {}), [id]: v } } });
  if (!dates.length) return <Empty title="Set the event dates first" />;
  const withItems = dates.map((d) => ({ d, ...planFor(prog, priv, d) }));
  if (!withItems.some((x) => x.items.length)) return <Empty title="Add the usual day first">Leaders are chosen per session, so the sessions need to exist.</Empty>;
  const empty = withItems.reduce((n, x) => n + x.items.filter((r) => !r.who).length, 0);
  const titles = [...new Set(withItems.filter((x) => x.src !== 'special').flatMap((x) => x.items.map((r) => r.item)))];
  return (
    <div>
      <FillAll titles={titles} withItems={withItems} leaders={leaders} onSave={(l) => saveProg(prog.id, { leaders: l })} />
      <p class="small mute" style="margin:10px 0">Type who leads each session on each day. Leave it empty if the usual leader applies. {empty > 0 ? empty + (empty === 1 ? ' session still has' : ' sessions still have') + ' no leader.' : 'Every session has a leader.'}</p>
      {withItems.map(({ d, items, src }) => items.length > 0 && (
        <div class="card">
          <div class="row"><b class="grow">{fmtDay(d)}</b>{src === 'special' && <span class="badge gold">Special day</span>}</div>
          <div style="margin-top:8px"><Text value={(prog.dayTitles && prog.dayTitles[d]) || ''} placeholder={'Day title (optional), e.g. Prayerthon'} onSave={(v) => saveProg(prog.id, { dayTitles: { ...(prog.dayTitles || {}), [d]: v } })} /></div>
          {items.map((r) => (
            <div style="margin-top:10px">
              <div class="small"><b>{r.item}</b>{r.time ? <span class="mute"> · {hm(r.time)}</span> : null}</div>
              <PersonText value={(leaders[d] && leaders[d][r.id]) || ''} placeholder={r.usualWho || 'Who leads?'} onSave={(v) => set(d, r.id, v)} />
            </div>
          ))}
          <div style="margin-top:12px"><Text label="Questions or notes for this day (leaders see them)" multiline value={(info[d] && info[d].questions) || ''} onSave={(v) => setInfo(d, { questions: v })} /></div>
          <Toggle label="Reminder sent" on={!!(info[d] && info[d].reminded)} onChange={(v) => setInfo(d, { reminded: v })} />
          <div class="btns">{dayLeaders(items, leaders[d]).map(({ name, item }) => {
            const p = ppl.find((x) => lower(x.name) === lower(name));
            return p && p.phone ? <button class="btn sm wa" onClick={() => { openWA(p.phone, sessionMessage(settings, { name: p.name, event: item.item === prog.name ? prog.name : prog.name + ' (' + item.item + ')', date: d, time: item.time ? span(item.time, item.end) : '', questions: (info[d] && info[d].questions) || '' })); setInfo(d, { reminded: true }); }}><Icon n="wa" />Remind {firstName(p.name)}</button> : null;
          })}</div>
        </div>
      ))}
    </div>
  );
}

/** Attach the Prayer-rota sessions that fall inside the event's dates, so prayer appears in this event's days, Live and Day log. */
function LinkPrayer({ prog }) {
  const { isOwner, full } = useApp();
  const [all] = usePrayers([['date', '>=', prog.start || ''], ['date', '<=', prog.end || prog.start || '']], !!prog.start);
  const end = prog.end || prog.start;
  const inRange = all.filter((s) => s.date <= end);
  const mine = inRange.filter((s) => s.programmeId === prog.id);
  const free = inRange.filter((s) => !s.programmeId);
  if (!full || (!mine.length && !free.length)) return null;
  /* a typed "Prayer" item with a leader, at the same time as a linked session: two people would each be told they lead */
  const doubled = (prog.runOrder || []).filter((r) => clean(r.who) && /prayer/i.test(r.item) && mine.some((s) => s.start === r.time));
  const link = () => { free.forEach((s) => saveSession(s.id, { programmeId: prog.id })); toast('Linked ' + free.length + (free.length > 1 ? ' prayer sessions.' : ' prayer session.')); };
  const unlink = () => { mine.forEach((s) => saveSession(s.id, { programmeId: '' })); toast('Unlinked.'); };
  return (
    <div class="card" style="margin:8px 0">
      <b>Prayer in this event</b>
      <p class="small mute" style="margin:4px 0 8px">{mine.length ? mine.length + ' prayer session' + (mine.length > 1 ? 's' : '') + ' from the Prayer tab show inside this event: in its days, in Live and in the Day log.' : 'No prayer sessions are linked to this event yet.'}{free.length ? ' ' + free.length + ' more in these dates are not linked.' : ''}</p>
      <div class="btns">
        {free.length > 0 && <button class="btn sm pri" onClick={link}>Link {free.length} prayer session{free.length > 1 ? 's' : ''} in these dates</button>}
        {mine.length > 0 && <button class="btn sm ghost" onClick={unlink}>Unlink all</button>}
      </div>
      {doubled.map((r) => <div class="warn small">The plan also names <b>{r.who}</b> for {r.item}, {hm(r.time)}. The rota decides who leads it, so clear that name.</div>)}
    </div>
  );
}

/** Each person leading something on a day, with the first item they lead (for the reminder message). */
const dayLeaders = (items, set) => {
  const seen = new Map();
  items.forEach((r) => { const n = clean((set && set[r.id]) || r.who); if (n && !seen.has(lower(n))) seen.set(lower(n), { name: n, item: r }); });
  return [...seen.values()];
};

export function RunSheet({ prog, priv, readOnly }) {
  const ro = prog.runOrder || [];
  const meet = prog.meet || {};
  const multi = isMulti(prog);
  const [view, setView] = useState('usual');
  const isChanged = useRef(false); // only a plan changed on this screen is tidied, never one that was just looked at
  const save = (r) => { isChanged.current = true; saveProg(prog.id, { runOrder: r }); };
  const sm = (v) => saveProg(prog.id, { meet: { ...meet, ...v } });
  const online = prog.format !== 'Physical';
  const nSpecial = (prog.specialDays || []).length;
  const oneDay = planFor(useLinkedPrayer(prog), null, prog.start).items; // with covers and linked prayer
  const isUnsorted = Object.keys(sortedPlan(prog)).length > 0;
  const isAdjusted = !!priv && !!priv.live && priv.live.date === today() && Array.isArray(priv.live.items);
  /* items typed out of order are put in time order when you leave the plan, not while you are typing */
  useEffect(() => {
    if (readOnly) return;
    const tidy = () => setTimeout(async () => {
      if (!isChanged.current) return;
      isChanged.current = false;
      const saved = await getDoc(P.prog(prog.id)).catch(() => null);
      const sorted = saved ? sortedPlan(saved) : {};
      if (Object.keys(sorted).length) saveProg(prog.id, sorted);
    }, 50); // after the last box being typed in has saved
    const isTyping = () => /INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName);
    const onHide = () => document.visibilityState === 'hidden' && !isTyping() && tidy();
    document.addEventListener('visibilitychange', onHide);
    return () => { document.removeEventListener('visibilitychange', onHide); tidy(); };
  }, [prog.id, readOnly]);
  return (
    <div>
      <Sec title={multi ? 'Plan' : 'Run order'} count={!multi && ro.length ? plural(ro.length, 'item') : null} />
      <p class="small mute" style="margin-top:-4px">Directors serving at this event can see this once the event is approved.</p>
      {!readOnly && isAdjusted && <div class="warn"><b>Today's order was changed in Live.</b> Changes here do not reach today until you tap <b>Adjust today</b>, then <b>Back to the plan</b>.</div>}
      {!readOnly && <LinkPrayer prog={prog} />}
      {multi && !readOnly && <Seg value={view} options={RUN_VIEWS.map(([k, l]) => [k, k === 'special' && nSpecial ? l + ' (' + nSpecial + ')' : l])} onChange={setView} />}
      {readOnly ? (
        multi ? <DayPlans prog={prog} limit={60} /> : oneDay.length ? <ReadItems items={oneDay} /> : <Empty title="No run order yet" />
      ) : (<>
        {(!multi || view === 'usual') && (<>
          {multi && <p class="small mute" style="margin:10px 0">The usual day: the order every day follows unless a special day is set. Leaders can differ per day, so leave them empty here if they change.</p>}
          {multi && !ro.length && ((priv && priv.days) || []).some((d) => d.sessions.some((s) => clean(s.title))) && <p class="note">The sessions from your old Operations Hub are in the Day log. The Leaders tab and Live mode already use them. You only need the usual day if you want to plan ahead.</p>}
          <ItemsEditor items={ro} onSave={save} />
        </>)}
        {isUnsorted && <div class="warn"><b>Some items are not in time order.</b> Alerts for them can come on the wrong day. <button class="lnk" onClick={() => saveProg(prog.id, sortedPlan(prog))}>Put them in order</button></div>}
        {multi && view === 'special' && <SpecialDays onChange={() => { isChanged.current = true; }} prog={prog} />}
        {multi && view === 'leaders' && <Leaders prog={prog} priv={priv} />}
      </>)}
      {online && (<>
        <Sec title="Google Meet roles" />
        <p class="small mute" style="margin-top:-4px">The Meet link is never stored here. The host joins with the community account and makes each lead a co-host.</p>
        {readOnly ? (
          <div class="card"><dl class="kv"><dt>Host</dt><dd>{meet.host || '-'}</dd><dt>Moderator</dt><dd>{meet.moderator || 'None'}</dd><dt>Leads</dt><dd style="white-space:pre-line">{meet.leads || '-'}</dd><dt>Chat</dt><dd>{meet.chat || '-'}</dd><dt>Recording</dt><dd>{meet.recording ? 'Yes' : 'No'}</dd></dl></div>
        ) : (
          <div class="card">
            <div class="g2">
              <Text label="Host (Technical)" value={meet.host} onSave={(v) => sm({ host: v })} />
              <Text label="Moderator (optional)" value={meet.moderator} onSave={(v) => sm({ moderator: v })} />
            </div>
            <Text label="Session leads (one per line)" multiline value={meet.leads} onSave={(v) => sm({ leads: v })} />
            <Text label="Who watches the chat" value={meet.chat} onSave={(v) => sm({ chat: v })} />
            <Text label="Display (scriptures and flyers) handled by" value={meet.display} onSave={(v) => sm({ display: v })} />
            <Toggle label="Record the sessions" on={!!meet.recording} onChange={(v) => sm({ recording: v })} />
          </div>
        )}
      </>)}
    </div>
  );
}

function PasteRun({ onClose, onAdd }) {
  const { everyone } = useApp();
  const [t, setT] = useState('');
  const parse = () => t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const to24 = (hh, mm, ap) => { let h = +hh; ap = (ap || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; return String(h).padStart(2, '0') + ':' + mm; };
    /* "10:00-10:30 Opening prayer" has a start and an end; "10:00 Opening prayer" has only a start */
    const rg = /^(\d{1,2})[:.](\d{2})\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})[:.](\d{2})\s*(am|pm)?\s*[-–:]?\s*/i.exec(l);
    const m = rg || /^(\d{1,2})[:.](\d{2})\s*(am|pm)?\s*[-–:]?\s*/i.exec(l);
    let time = '', end = '', rest = l;
    if (rg) { time = to24(rg[1], rg[2], rg[3] || rg[6]); end = to24(rg[4], rg[5], rg[6]); rest = l.slice(rg[0].length); }
    else if (m) { time = to24(m[1], m[2], m[3]); rest = l.slice(m[0].length); }
    rest = rest.replace(/^\d{1,2}[:.]\d{2}\s*(am|pm)?\s*[-–]\s*/i, '');
    const [item, who] = rest.split(/\s+[-–|]\s+|\s*\|\s*/);
    return { id: uid(), time, end, item: clean(item), who: settleNames(who || '', everyone).text };
  });
  return (
    <Sheet title="Paste a run order" onClose={onClose}>
      <p class="small mute">One item per line. Start with the time if you have it. Put a dash before the person, e.g. <b>10:00-10:30 Opening prayer - Bro. Tunde</b>. The end time is optional.</p>
      <textarea rows="8" value={t} onInput={(e) => setT(e.target.value)} />
      <button class="btn pri block" style="margin-top:12px" onClick={() => onAdd(parse())}>Add {parse().length ? plural(parse().length, 'item') : 'items'}</button>
    </Sheet>
  );
}

/* ---------------- series tracker ---------------- */
export function SeriesTracker({ prog, priv, readOnly }) {
  const { settings, members } = useApp();
  const days = priv.series || [];
  const save = (d) => savePriv(prog.id, { series: d });
  const ppl = people(settings, members);
  const moveIn = async () => {
    const r = mergeSeries(prog, priv);
    saveProg(prog.id, r.prog);
    savePriv(prog.id, { attendance: r.attendance });
    toast('Moved into the plan.'); go('programmes/' + prog.id + '?s=during&t=run');
  };
  const mk = () => {
    const n = (daysBetween(prog.start, prog.end || prog.start) || 0) + 1;
    if (!prog.start) { toast('Set the start and end dates first.', true); return; }
    const have = new Set(days.map((d) => d.date));
    const add = Array.from({ length: Math.min(n, 120) }, (_, i) => addDays(prog.start, i)).filter((d) => !have.has(d)).map((d, i) => ({ id: uid(), date: d, topic: '', lead: '', reminder: false, quiz: '', headcount: '' }));
    save([...days, ...add].sort((a, b) => a.date.localeCompare(b.date)));
  };
  const t = today();
  const counts = days.map((d) => num(d.headcount)).filter((x) => x > 0);
  const missingLead = days.filter((d) => !clean(d.lead) && d.date >= t).length;
  const noReminder = days.filter((d) => !d.reminder && d.date <= addDays(t, 1) && d.date >= t).length;
  return (
    <div>
      <div class="note"><b>Series days now live in the Plan.</b> Tap below to move this list into the Plan: the topic becomes the day title, the lead becomes the leader, and questions, reminders and headcounts go to their new places. Nothing is deleted.
        {!readOnly && <div class="btns"><button class="btn pri" onClick={moveIn}>Move into the plan</button></div>}</div>
      {days.length > 0 && (
        <div class="stats">
          <div class="stat"><b>{days.length}</b><span>Days</span></div>
          <div class={'stat' + (missingLead ? ' bad' : '')}><b>{missingLead}</b><span>Upcoming days with no lead</span></div>
          <div class={'stat' + (noReminder ? ' bad' : '')}><b>{noReminder}</b><span>Reminders due now</span></div>
          <div class="stat"><b>{counts.length ? Math.round(counts.reduce((a, b) => a + b, 0) / counts.length) : '-'}</b><span>Average headcount</span></div>
        </div>
      )}
      {counts.length >= 2 && <Trend days={days} />}
      {!days.length && <Empty title="No days yet" />}
      {days.map((d, i) => {
        const p = ppl.find((x) => lower(x.name) === lower(d.lead));
        const isToday = d.date === t;
        return (
          <details class={'card' + (isToday ? ' gold' : '')} open={isToday}>
            <summary class="row" style="cursor:pointer;list-style:none">
              <span class="datebox"><b>{d.date ? +d.date.slice(8) : i + 1}</b><span>{d.date ? fmtShort(d.date).split(' ')[1] : ''}</span></span>
              <span class="grow"><b>{d.topic || 'Day ' + (i + 1)}</b><div class="small mute">{d.lead || 'No lead yet'}{d.headcount ? ' · ' + d.headcount + ' present' : ''}</div></span>
              {d.reminder ? <span class="badge good">Reminded</span> : d.date >= t ? <span class="badge">No reminder</span> : null}
            </summary>
            {readOnly ? <p class="small">{d.quiz}</p> : (
              <div style="margin-top:12px">
                <div class="g2">
                  <Text label="Date" type="date" value={d.date} onSave={(v) => save(arr.set(days, i, { date: v }))} />
                  <Text label="Headcount" inputMode="numeric" value={d.headcount} onSave={(v) => save(arr.set(days, i, { headcount: v }))} />
                </div>
                <Text label="Topic or passage" value={d.topic} onSave={(v) => save(arr.set(days, i, { topic: v }))} />
                <Text label="Lead" value={d.lead} onSave={(v) => save(arr.set(days, i, { lead: v }))} />
                <Text label="Quiz or discussion questions" multiline value={d.quiz} onSave={(v) => save(arr.set(days, i, { quiz: v }))} />
                <Toggle label="Reminder sent" on={!!d.reminder} onChange={(v) => save(arr.set(days, i, { reminder: v }))} />
                <div class="btns">
                  {p && p.phone && <button class="btn sm wa" onClick={() => openWA(p.phone, `Hi ${firstName(p.name)}, a reminder that you are leading ${prog.name} on ${fmtDay(d.date)}${d.topic ? ' (' + d.topic + ')' : ''}. God bless you.`)}><Icon n="wa" />Remind {firstName(p.name)}</button>}
                  <Confirm className="btn sm dng" onYes={() => save(arr.del(days, i))}>Remove day</Confirm>
                </div>
              </div>
            )}
          </details>
        );
      })}
      {!readOnly && days.length > 0 && <div class="btns"><button class="btn sm" onClick={() => save([...days, { id: uid(), date: days.length ? addDays(days[days.length - 1].date, 1) : prog.start, topic: '', lead: '', reminder: false, quiz: '', headcount: '' }])}>+ Add a day</button><button class="btn sm" onClick={mk}>Fill missing dates</button></div>}
    </div>
  );
}

/** A small headcount-by-day line, so drop-off shows at a glance. */
function Trend({ days }) {
  const pts = days.map((d, i) => [i, num(d.headcount)]).filter(([, v]) => v > 0);
  const max = Math.max(...pts.map((p) => p[1]));
  const W = 320, Hh = 90, n = Math.max(days.length - 1, 1);
  const x = (i) => 8 + (i / n) * (W - 16), y = (v) => Hh - 10 - (v / max) * (Hh - 24);
  const first = pts[0][1], last = pts[pts.length - 1][1];
  const ch = Math.round(((last - first) / first) * 100);
  return (
    <div class="card">
      <div class="row"><b class="grow">Headcount by day</b><span class={'badge ' + (ch < -15 ? 'bad' : ch > 0 ? 'good' : '')}>{ch > 0 ? '+' : ''}{ch}% first to last</span></div>
      <svg viewBox={`0 0 ${W} ${Hh}`} width="100%" height={Hh} role="img" aria-label="Headcount trend">
        <polyline fill="none" stroke="var(--gold)" stroke-width="2.5" stroke-linejoin="round" points={pts.map(([i, v]) => x(i) + ',' + y(v)).join(' ')} />
        {pts.map(([i, v]) => <circle cx={x(i)} cy={y(v)} r="3.5" fill="var(--gold)" />)}
        <text x={x(pts[0][0])} y={y(first) - 7} font-size="10" fill="var(--mute)" text-anchor="start">{first}</text>
        <text x={x(pts[pts.length - 1][0])} y={y(last) - 7} font-size="10" fill="var(--mute)" text-anchor="end">{last}</text>
      </svg>
    </div>
  );
}

/* ---------------- day log ---------------- */
export function DayLog({ prog: progIn, priv, readOnly }) {
  const prog = useLinkedPrayer(progIn);
  /* the Day log follows the Plan: a special day, a new session or a new time shows here without any extra step */
  const days = (priv.days || []).reduce((acc, d) => (d.date ? followPlan(acc, d.date, planFor(prog, priv, d.date).items) : acc), priv.days || []);
  const save = (d) => savePriv(prog.id, { days: d });
  const sess = () => ({ id: uid(), own: true, title: '', who: '', ps: '', pe: '', as: '', ae: '', note: '' });
  const mk = () => {
    if (!prog.start) { toast('Set the dates first.', true); return; }
    const n = (daysBetween(prog.start, prog.end || prog.start) || 0) + 1;
    save(Array.from({ length: Math.min(n, 60) }, (_, i) => ({ id: uid(), label: 'Day ' + (i + 1), date: addDays(prog.start, i), sessions: [] })));
  };
  /* A finished session nobody started in Live is assumed to have run exactly as planned (marked "assumed"; typing a real time replaces it). */
  /* A session that started but never got an end (End was not tapped) gets its planned length, also marked assumed. Skipped sessions are left alone. */
  /* Nothing is filled in while the day is still going, so the log never says something ran before it did. */
  const runningDay = liveDate(prog, priv);
  const isOver = (date) => {
    if (date !== runningDay) return !!date && date < runningDay;
    const live = priv.live && priv.live.date === date ? priv.live : null;
    return finishState(todayItems(prog, priv, date).items, live, minutesOn(date)).done;
  };
  const isPlanned = (s) => !!s.pid && !s.own && s.pid !== s.id; // from the plan, not typed here
  const clock24 = (t) => (t === '24:00' ? '23:59' : t);
  const filled = (s) => {
    if (s.skip || !s.ps) return s;
    if (s.as && !s.ae && s.pe) {
      const end = toMin(s.as) + ((toMin(clock24(s.pe)) - toMin(s.ps) + 1440) % 1440);
      return { ...s, ae: fromMin(end), estEnd: true };
    }
    if (s.as || s.ae) return s;
    return { ...s, as: s.ps, ae: s.pe ? clock24(s.pe) : '', est: true };
  };
  const isOpen = (d, s) => isOver(d.date) && filled(s) !== s;
  const assumed = (quiet) => {
    const n = days.reduce((a, d) => a + d.sessions.filter((s) => isOpen(d, s)).length, 0);
    if (n) save(days.map((d) => (isOver(d.date) ? { ...d, sessions: d.sessions.map(filled) } : d)));
    if (!quiet) toast(n ? 'Filled ' + n + ' session' + (n > 1 ? 's' : '') + ' from the plan.' : 'Nothing to fill: no finished day is missing its actual times.');
    return n;
  };
  const pending = !readOnly && prog.linkedReady && days.some((d) => d.sessions.some((s) => isOpen(d, s)));
  useEffect(() => { if (pending) assumed(true); }, [pending, days.length]);
  const setS = (di, si, v, asIs) => save(days.map((d, i) => (i !== di ? d : { ...d, sessions: arr.set(d.sessions, si, !asIs && ('as' in v || 'ae' in v) ? { ...v, est: false, estEnd: false, skip: false } : v) })));
  return (
    <div>
      <p class="small mute">Planned against actual times for every session, so you can see where time slipped.</p>
      {!days.length && <Empty title="No day log yet">{!readOnly && <div class="btns" style="justify-content:center"><button class="btn pri" onClick={mk}>Create days from the dates</button><button class="btn" onClick={() => save([{ id: uid(), label: 'Day 1', date: prog.start, sessions: [sess()] }])}>Add one day</button></div>}</Empty>}
      {days.map((d, di) => (
        <div class="card">
          <div class="row">{readOnly ? <b class="grow">{d.label}{d.date ? ' · ' + fmtDay(d.date) : ''}</b> : <span class="grow"><Text value={d.label} placeholder="Day name, e.g. Day 11 Prayerthon" onSave={(v) => save(days.map((x, i) => (i !== di ? x : { ...x, label: v })))} /><span class="small mute">{d.date ? fmtDay(d.date) : ''}</span></span>}{!readOnly && <Confirm className="btn sm ghost dng" onYes={() => save(arr.del(days, di))}>Remove</Confirm>}</div>
          {d.sessions.map((s, si) => {
            const a = diffMin(s.ps, s.as), b = diffMin(s.pe, s.ae);
            return (
              <div style="border-top:1px solid var(--line);padding-top:10px;margin-top:10px">
                {readOnly ? (
                  <div><b>{s.title || 'Session'}</b> <span class="mute small">{s.who}</span>
                    <div class="small">Planned {span(s.ps, s.pe) || '-'} · Actual {span(s.as, s.ae) || '-'}</div></div>
                ) : (<>
                  <div class="g2">
                    <Text label="Session" value={s.title} onSave={(v) => setS(di, si, { title: v })} />
                    <PersonText label="Led by" value={s.who} onSave={(v) => setS(di, si, { who: v })} />
                  </div>
                  <div class="g2">
                    <Text label="Planned start" type="time" value={s.ps} onSave={(v) => setS(di, si, { ps: v })} />
                    <Text label="Actual start" type="time" value={s.as} onSave={(v) => setS(di, si, { as: v })} />
                    <Text label="Planned end" type="time" value={s.pe} onSave={(v) => setS(di, si, { pe: v })} />
                    <Text label="Actual end" type="time" value={s.ae} onSave={(v) => setS(di, si, { ae: v })} />
                  </div>
                </>)}
                {s.skip && <div class="chips"><span class="badge">Skipped (did not run)</span>{!readOnly && <button class="lnk" onClick={() => setS(di, si, { skip: false })}>It did run</button>}</div>}
                {(a != null || b != null) && (
                  <div class="chips">
                    {s.est && <span class="badge">assumed on time</span>}
                    {s.estEnd && !s.est && <span class="badge">end assumed from the plan</span>}
                    {a != null && <span class={'badge ' + (a > 0 ? 'bad' : 'good')}>Start {variance(a)}</span>}
                    {b != null && <span class={'badge ' + (b > 0 ? 'bad' : 'good')}>End {variance(b)}</span>}
                  </div>
                )}
                {!readOnly && <Text label="Note" value={s.note} onSave={(v) => setS(di, si, { note: v })} />}
                {!readOnly && !s.skip && <button class="lnk" style="color:var(--bad)" onClick={() => (isPlanned(s) ? setS(di, si, { skip: true, as: '', ae: '', est: false, estEnd: false }, true) : save(days.map((x, i) => (i !== di ? x : { ...x, sessions: arr.del(x.sessions, si) }))))}>{isPlanned(s) ? 'It did not run' : 'Remove session'}</button>}
              </div>
            );
          })}
          {!readOnly && <button class="lnk" onClick={() => save(days.map((x, i) => (i !== di ? x : { ...x, sessions: [...x.sessions, sess()] })))}>+ Add session</button>}
        </div>
      ))}
      {!readOnly && days.length > 0 && <div class="btns"><button class="btn sm" onClick={() => save([...days, { id: uid(), label: 'Day ' + (days.length + 1), date: days.length ? addDays(days[days.length - 1].date, 1) : prog.start, sessions: [sess()] }])}>+ Add day</button></div>}
      {!readOnly && days.length > 0 && <div class="card" style="margin-top:10px"><b>Sessions that ran without Live mode</b><p class="small mute" style="margin:4px 0 8px">Actual times are recorded when you tap Start in Live. A finished session nobody started is assumed to have run as planned, and it is marked \"assumed\". Type the real time to replace it. This button does the same on demand.</p><button class="btn sm" onClick={() => assumed(false)}>Fill missing actual times from the plan</button></div>}
    </div>
  );
}

/* ---------------- attendance ---------------- */
export function Attendance({ prog, priv, readOnly }) {
  const { settings } = useApp();
  const list = priv.attendance || [];
  const [imp, setImp] = useState(false);
  const save = (l) => savePriv(prog.id, { attendance: l });
  const vals = list.map((a) => num(a.total)).filter(Boolean);
  return (
    <div>
      <p class="small mute">Attendance is optional and never shows as overdue. Upload the Meet attendance file to clean it automatically, or type a number.</p>
      {vals.length > 0 && (
        <div class="stats">
          <div class="stat"><b>{Math.max(...vals)}</b><span>Highest</span></div>
          <div class="stat"><b>{Math.round(vals.reduce((a, b) => a + b, 0) / vals.length)}</b><span>Average</span></div>
          <div class="stat"><b>{prog.expected || '-'}</b><span>Expected</span></div>
          <div class="stat"><b>{list.length}</b><span>Records</span></div>
        </div>
      )}
      {!readOnly && <div class="btns"><button class="btn pri" onClick={() => setImp(true)}><Icon n="upload" />Import Meet file</button><button class="btn" onClick={() => save([...list, { id: uid(), label: 'Day ' + (list.length + 1), date: today(), total: '', peak: '', source: 'Headcount', minMinutes: '' }])}>+ Add a count</button></div>}
      {!list.length && <Empty title="No attendance recorded">That's fine. Record it only when someone took it.</Empty>}
      {list.map((a, i) => (
        <div class="card">
          {readOnly ? (
            <div class="row"><span class="grow"><b>{a.label}</b><div class="small mute">{fmtShort(a.date)} · {a.source}</div></span><span class="b6">{a.total || '-'}</span></div>
          ) : (<>
            <div class="g2">
              <Text label="Day or session" value={a.label} onSave={(v) => save(arr.set(list, i, { label: v }))} />
              <Text label="Date" type="date" value={a.date} onSave={(v) => save(arr.set(list, i, { date: v }))} />
              <Text label="People present" inputMode="numeric" value={a.total} onSave={(v) => save(arr.set(list, i, { total: v }))} />
              <Text label="Peak in the call" inputMode="numeric" value={a.peak} onSave={(v) => save(arr.set(list, i, { peak: v }))} />
            </div>
            <Select label="Source" value={a.source} onSave={(v) => save(arr.set(list, i, { source: v }))} options={['Taken by me (extension)', 'Meet report from Technical', 'Headcount', 'Registration list', 'Other']} />
            {a.minMinutes ? <p class="tiny mute">Cleaned from {a.entries} join records; counted people who stayed at least {a.minMinutes} minutes.{a.belowMin ? ` ${a.belowMin} dropped in briefly and weren't counted.` : ''}</p> : null}
            <Confirm className="btn sm ghost dng" onYes={() => save(arr.del(list, i))}>Remove</Confirm>
          </>)}
        </div>
      ))}
      {imp && <ImportAttendance prog={prog} min={settings.attendanceMin} onClose={() => setImp(false)} onSave={(rec) => { save([...list, rec]); setImp(false); toast('Attendance saved: ' + rec.total + ' people'); }} />}
    </div>
  );
}

function ImportAttendance({ prog, min, onClose, onSave }) {
  const [rows, setRows] = useState(null);
  const [map, setMap] = useState(null);
  const [cl, setCl] = useState(null);
  const [merge, setMerge] = useState({});
  const [minM, setMinM] = useState(min || 10);
  const [label, setLabel] = useState('Day 1');
  const [date, setDate] = useState(prog.start || today());
  const [source, setSource] = useState('Taken by me (extension)');
  const [paste, setPaste] = useState('');
  const [err, setErr] = useState('');
  const load = (r) => {
    const m = detect(r);
    if (!m) { setErr("Couldn't find a name column in that file. Check it's the attendance export."); return; }
    setErr(''); setRows(r); setMap(m);
    const c = cleanRows(r, m);
    setCl(c);
    setMerge(Object.fromEntries(c.dupes.map((d, i) => [i, d.merge])));
  };
  const onFile = async (f) => { if (!f) return; try { load(await readFile(f)); } catch (e) { setErr('Could not read that file: ' + e.message); } };
  const sum = cl ? summarise(cl, cl.dupes.filter((_, i) => merge[i]), +minM || 0) : null;
  const nm = (k) => (cl.list.find((p) => p.key === k) || {}).name;
  return (
    <Sheet title="Import Meet attendance" onClose={onClose}>
      {!cl ? (<>
        <p class="small mute">Upload the CSV or spreadsheet from the Meet attendance extension or the Meet report. People who joined more than once are merged, likely duplicates are flagged for you, and only the totals are saved.</p>
        <label class="btn pri block" style="cursor:pointer"><Icon n="upload" />Choose file<input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,.ods" hidden onChange={(e) => onFile(e.target.files[0])} /></label>
        <p class="small mute center" style="margin:12px 0 6px">or paste the rows</p>
        <textarea rows="4" value={paste} onInput={(e) => setPaste(e.target.value)} placeholder="Full Name, Join Time, Leave Time, Duration…" />
        {paste && <button class="btn block" style="margin-top:8px" onClick={() => load(parseCSV(paste))}>Clean pasted rows</button>}
        {err && <div class="warn err">{err}</div>}
      </>) : (<>
        <div class="note">Found columns: <b>{map.cols[map.name] || [map.cols[map.first], map.cols[map.last]].filter(Boolean).join(' + ')}</b>
          {map.dur >= 0 && <> · duration <b>{map.cols[map.dur]}</b></>}{map.join >= 0 && <> · join <b>{map.cols[map.join]}</b></>}{map.leave >= 0 && <> · leave <b>{map.cols[map.leave]}</b></>}</div>
        <div class="stats">
          <div class="stat"><b>{sum.total}</b><span>Counted present</span></div>
          <div class="stat"><b>{sum.peak || '-'}</b><span>Peak at one time</span></div>
          <div class="stat"><b>{sum.entries}</b><span>Join records</span></div>
          <div class="stat"><b>{sum.belowMin}</b><span>Under {minM} min</span></div>
        </div>
        <Text label="Count someone as present after (minutes)" inputMode="numeric" value={minM} onSave={setMinM} />
        {cl.dupes.length > 0 && (<>
          <h3>Possible duplicates ({cl.dupes.length})</h3>
          <p class="small mute">Ticked pairs are merged into one person.</p>
          <div class="card" style="padding:4px 14px;max-height:260px;overflow:auto">
            {cl.dupes.map((d, i) => (
              <label class="ck" style="cursor:pointer"><input type="checkbox" checked={!!merge[i]} onChange={() => setMerge({ ...merge, [i]: !merge[i] })} />
                <span class="txt">{nm(d.a)} <span class="mute">and</span> {nm(d.b)}<div class="tiny mute">{d.why}</div></span></label>
            ))}
          </div>
        </>)}
        <div class="g2" style="margin-top:12px">
          <Text label="Day or session" value={label} onSave={setLabel} />
          <Text label="Date" type="date" value={date} onSave={setDate} />
        </div>
        <Select label="Source" value={source} onSave={setSource} options={['Taken by me (extension)', 'Meet report from Technical', 'Other']} />
        <button class="btn pri block" onClick={() => onSave({ id: uid(), label, date, total: String(sum.total), peak: sum.peak ? String(sum.peak) : '', source, minMinutes: +minM || 0, entries: sum.entries, belowMin: sum.belowMin, medianMinutes: sum.medianMinutes })}>Save totals</button>
        <button class="btn block ghost" onClick={() => { setCl(null); setRows(null); }}>Choose a different file</button>
      </>)}
    </Sheet>
  );
}

/* ---------------- issues log ---------------- */
export function Issues({ prog, priv, readOnly, tasks = [] }) {
  const { settings, members, email } = useApp();
  const list = priv.issues || [];
  const save = (l) => savePriv(prog.id, { issues: l });
  const [adding, setAdding] = useState('');
  /* The fix becomes a real task for the fix owner, so they see it in their app and you can follow it. When they finish it, the fix is marked in place by itself. */
  const giveFix = (x, i) => {
    const want = lower(clean(x.owner));
    const ppl = people(settings, members);
    const exact = ppl.filter((p) => lower(p.name) === want);
    const loose = want ? ppl.filter((p) => isMeIn(x.owner, p.name)) : [];
    const who = exact.length === 1 ? exact[0] : loose.length === 1 ? loose[0] : null;
    const id = addTask({ title: clean(x.fix), programmeId: prog.id, programmeName: prog.name, programmeDate: prog.start, deadline: x.deadline || '', createdBy: email,
      assigneeName: who ? who.name : clean(x.owner), assigneeEmail: who ? who.email : '', teamId: who ? who.teamId : '' });
    save(arr.set(list, i, { taskId: id }));
    toast(who ? 'Task given to ' + firstName(who.name) : clean(x.owner) ? 'Task made. ' + clean(x.owner) + ' is not in Teams or People yet, so send it on WhatsApp.' : 'Task made. Pick who does it in All tasks.');
  };
  return (
    <div>
      <p class="small mute">Note problems as they happen. Anything with a fix that isn't done yet shows on your Today screen for future events.</p>
      {!readOnly && (
        <div class="row" style="margin:10px 0">
          <input value={adding} placeholder="What went wrong?" onInput={(e) => setAdding(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && clean(adding)) { save([{ id: uid(), issue: clean(adding), cause: '', fix: '', owner: '', deadline: '', repeat: false, done: false, at: Date.now() }, ...list]); setAdding(''); } }} />
          <button class="btn pri" onClick={() => { if (!clean(adding)) { toast('Type what went wrong first.', true); return; } save([{ id: uid(), issue: clean(adding), cause: '', fix: '', owner: '', deadline: '', repeat: false, done: false, at: Date.now() }, ...list]); setAdding(''); }}>Log</button>
        </div>
      )}
      {!list.length && <Empty title="No issues logged">Hopefully it stays that way.</Empty>}
      {list.map((x, i) => (
        <details class={'card' + (x.fix && !x.done ? ' gold' : '')}>
          <summary class="row" style="cursor:pointer;list-style:none">
            <span class="grow"><b>{x.issue || 'Issue'}</b><div class="small mute">{x.fix ? 'Fix: ' + x.fix : 'No fix agreed yet'}{x.owner ? ' · ' + x.owner : ''}</div></span>
            {x.done ? <span class="badge good">Fixed</span> : x.repeat ? <span class="badge bad">Repeat</span> : null}
          </summary>
          {!readOnly && (
            <div style="margin-top:12px">
              <Text label="What happened" multiline value={x.issue} onSave={(v) => save(arr.set(list, i, { issue: v }))} />
              <Text label="Why it happened" multiline value={x.cause} onSave={(v) => save(arr.set(list, i, { cause: v }))} />
              <Text label="Fix for next time" multiline value={x.fix} onSave={(v) => save(arr.set(list, i, { fix: v }))} />
              <div class="g2">
                <Text label="Fix owner" value={x.owner} onSave={(v) => save(arr.set(list, i, { owner: v }))} />
                <Text label="Fix by" type="date" value={x.deadline} onSave={(v) => save(arr.set(list, i, { deadline: v }))} />
              </div>
              {x.taskId ? (() => { const tk = tasks.find((y) => y.id === x.taskId); return <p class="small" style="margin:0 0 10px"><span class="badge">{tk ? (tk.status === 'done' ? 'Task done' : 'Task given') : 'Task given'}</span> {tk ? 'to ' + (tk.assigneeName || 'the team') + '. It shows in All tasks.' : 'It shows in All tasks.'}</p>; })()
                : clean(x.fix) && <button class="btn sm" style="margin-bottom:10px" onClick={() => giveFix(x, i)}><Icon n="user" />Give this fix as a task</button>}
              <Toggle label="This has happened before" on={!!x.repeat} onChange={(v) => save(arr.set(list, i, { repeat: v }))} />
              <Toggle label="Fix is in place" on={!!x.done} onChange={(v) => save(arr.set(list, i, { done: v }))} />
              <Confirm className="btn sm ghost dng" onYes={() => save(arr.del(list, i))}>Remove</Confirm>
            </div>
          )}
        </details>
      ))}
    </div>
  );
}
