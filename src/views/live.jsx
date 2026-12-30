import { useEffect, useRef, useState } from 'preact/hooks';
import { useApp, Icon, Sheet, Empty, toast, Text, Confirm } from '../ui.jsx';
import { savePriv, saveBoard, saveLiveParts, saveBoardParts } from '../lib/model.js';
import { useLinkedPrayer } from '../lib/hooks.js';
import { uid, pad, toMin, hm, span, diffMin, clean, num } from '../lib/util.js';
import { isMeIn } from './during.jsx';
import { PersonText } from './person.jsx';
import { settleNames } from '../lib/people.js';
import { followPlan, todayItems, planFor, clockMins, clockIndex, liveDate, minutesOn, ensureDay, patchSession, swapNext, shiftFrom, finishState, inOrder } from '../lib/plan.js';

/*
  Live mode: the run order as a clock, for use on the day.

  - "Now" is the item that is running. "Up next" is the one after it.
  - Tapping "Start next item" stamps the real start time, so the app knows
    when the programme is running behind and by how much.
  - Quick buttons log a problem or a headcount without leaving the screen.

  Everything is saved in the event's private record under `live`, for today only.
*/

const nowHM = () => {
  const d = new Date();
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
};
const clock = (secs) => {
  const s = Math.max(0, secs);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + pad(m) : m) + ':' + pad(x);
};

/** Minutes from one clock time to another, the short way round: 23:50 to 00:10 is 20, 11:40 to 10:30 is -70. */
const signedDiff = (from, to) => ((toMin(to) - toMin(from) + 720 + 1440) % 1440) - 720;

/** Only what is different, as { 'live.started.i1': '17:02' }. Start times and leaders go one by one; everything else as a whole. */
const partsOf = (name, next, old) => {
  const parts = {};
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  Object.keys(next).forEach((k) => {
    if (same(next[k], old[k])) return;
    const byItem = (k === 'started' || k === 'who') && old[k];
    if (byItem) Object.keys(next[k]).forEach((id) => { if (next[k][id] !== old[k][id]) parts[name + '.' + k + '.' + id] = next[k][id]; });
    else parts[name + '.' + k] = next[k];
  });
  return parts;
};

export function Live({ prog: progIn, priv, readOnly, me }) {
  const prog = useLinkedPrayer(progIn);
  const { name } = useApp();
  const t = liveDate(prog, priv); // still yesterday in the small hours of a night programme
  const plan = todayItems(prog, priv, t);
  const items = plan.items;
  const live = priv.live && priv.live.date === t ? priv.live : { date: t, started: {}, counts: [], who: {} };
  const whoOf = (r) => (live.who && live.who[r.id]) || r.who;
  /* outside the event's own dates this is a rehearsal: only the clock is kept, never the records or what directors see */
  const rehearsal = !prog.start || t < prog.start || t > (prog.end || prog.start);
  const [tick, setTick] = useState(Date.now());
  const [sheet, setSheet] = useState(null);
  const lastTap = useRef(-1e6); // a quick second tap must not start the item after it
  const lastBack = useRef(-1e6); // nor undo the item before it

  useEffect(() => {
    const h = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(h);
  }, []);

  /* Saving can also write into the Day log, so the log fills itself while the day runs. */
  const save = (patch, days, extra) => {
    const next = { ...live, ...patch };
    const isRunning = !!priv.live && priv.live.date === t;
    const parts = isRunning ? partsOf('live', patch, live) : { live: next };
    if (rehearsal) return saveLiveParts(prog.id, parts);
    const p = saveLiveParts(prog.id, { ...parts, ...(days ? { days } : {}), ...(extra || {}) });
    /* share the running order with directors: only when something differs from the plan or has started */
    const base = planFor(prog, priv, t).items;
    const cur = Array.isArray(next.items) ? inOrder(next.items) : base;
    const withWho = cur.map((r) => ({ ...r, who: (next.who && next.who[r.id]) || r.who }));
    /* the robot reminds whoever is named here, so an item skipped by ending early is shared without its leader */
    const mins = clockMins(cur), left = next.skipped || {};
    const isCalledOff = (r, i) => left[r.id] && mins[i] != null && mins[i] > minutesOn(t, new Date());
    const shared = withWho.map((r, i) => (isCalledOff(r, i) ? { ...r, who: '' } : r));
    /* "Led by someone else" alone does not freeze the order, or later changes to the plan would not reach the robot */
    const isShared = (Array.isArray(next.items) && JSON.stringify(withWho) !== JSON.stringify(base)) || cur.some(isCalledOff);
    const board = { date: t, started: next.started || {}, ended: next.ended || '', skipped: next.skipped || {}, keepUntil: next.keepUntil != null ? next.keepUntil : null, who: next.who || {}, adjusted: Array.isArray(next.items), items: isShared ? shared.filter((r) => !r.prayer) : null }; // prayer comes from the rota, on every phone
    if (isRunning && prog.board && prog.board.date === t) saveBoardParts(prog.id, partsOf('board', board, prog.board));
    else saveBoard(prog.id, board);
    return p;
  };
  const dayLabel = () => {
    const d = (priv.days || []).find((x) => x.date === t);
    return d ? d.label : 'Day ' + (Math.round((new Date(t) - new Date(prog.start || t)) / 864e5) + 1);
  };
  /* a headcount taken in Live also becomes that day's attendance record (the highest number of the day), so the Report sees it */
  const saveCounts = (c) => {
    const peakN = Math.max(0, ...c.map((x) => num(x.n)));
    const rec = { id: 'live-' + t, label: dayLabel(), date: t, total: String(peakN), peak: String(peakN), source: 'Headcount', from: 'live' };
    const rest = (priv.attendance || []).filter((a) => a.id !== rec.id);
    save({ counts: c }, null, { attendance: peakN > 0 ? [...rest, rec].sort((a, b) => (a.date || '').localeCompare(b.date || '')) : rest });
  };
  /* the log holds every planned item (even ones removed today) plus anything added today */
  const logItems = () => { const base = planFor(prog, priv, t).items; const cur = new Map(items.map((r) => [r.id, r])); return [...base.map((r) => cur.get(r.id) || r), ...items.filter((r) => !base.some((x) => x.id === r.id))]; };
  const withLog = (fn) => {
    const base = planFor(prog, priv, t).items;
    return fn(ensureDay(followPlan(ensureDay(priv.days || [], t, base, dayLabel(), base), t, base), t, logItems(), dayLabel(), base));
  };
  /* Starting an item ends the one before it, unless that one was planned to run alongside (a prayer slot beside the programme). */
  const endBefore = (days, i, at) => {
    const prev = items[i - 1];
    if (!prev || !live.started[prev.id]) return days;
    if (signedDiff(live.started[prev.id], at) < 0) return days; // "started on time" tapped late: the one before cannot end before it began
    /* as planned, not as pushed by "Adjust today": an item moved to 7:10 still ends when the 7:00 prayer starts */
    const base = planFor(prog, priv, t).items;
    const planned = (r) => base.find((x) => x.id === r.id) || r;
    const pe = toMin(planned(prev).end), ps = toMin(planned(prev).time), ns = toMin(planned(items[i]).time);
    const alongside = pe != null && ps != null && ns != null && (pe - ps + 1440) % 1440 > (ns - ps + 1440) % 1440;
    return alongside ? days : patchSession(days, t, prev.id, { ae: at, estEnd: false });
  };
  const now = new Date(tick);
  const nowMin = minutesOn(t, now);
  const nowSec = nowMin * 60 + now.getSeconds();

  if (!items.length) {
    return (
      <Empty title="Nothing planned for today">
        Add the usual day (or a special day for today) in the Plan, then Live mode can follow it.
        <div class="btns" style="justify-content:center"><a class="btn pri" href={'#/programmes/' + prog.id + '?s=during&t=run'}>Open the plan</a></div>
      </Empty>
    );
  }

  /* Which item is running? If someone has been tapping, trust the taps. Otherwise follow the clock. */
  const startedIdx = items.map((r, i) => (live.started[r.id] ? i : -1)).filter((i) => i >= 0);
  let cur;
  if (startedIdx.length) cur = Math.max(...startedIdx);
  else {
    cur = clockIndex(items, nowMin);
  }
  const now_ = cur >= 0 ? items[cur] : null;
  const next = items[cur + 1] || null;
  const nextMin = next ? clockMins(items)[cur + 1] : null;

  /* Behind: the next item should have started by now, but nobody has started it. */
  const behind = next && nextMin != null && !live.started[next.id] && nowMin > nextMin ? nowMin - nextMin : 0;
  const curDiff = now_ && live.started[now_.id] ? diffMin(now_.time, live.started[now_.id]) : null;
  const toNext = next && nextMin != null ? nextMin * 60 - nowSec : null;
  const peak = Math.max(0, ...(live.counts || []).map((c) => num(c.n)));
  /* over when End was tapped, or by the clock 30 minutes after the expected end (see finishState) */
  const fin = finishState(items, live, nowMin);
  const finished = fin.done;
  const skipped = live.skipped || {};
  /* for a director: the next item they lead (or the one running now if it is theirs) */
  const cm = clockMins(items);
  const mineAt = me ? items.findIndex((r, i) => i >= Math.max(cur, 0) && isMeIn(whoOf(r), me)) : -1;
  const s_mine = mineAt >= 0 && !finished ? { i: mineAt, r: items[mineAt], in: cm[mineAt] != null ? cm[mineAt] - nowMin : null } : null;

  /* The item the big button starts: the one running now if nobody has tapped it yet, else the next one (-1 when everything has started). */
  const ti = now_ && !live.started[now_.id] ? cur : next ? cur + 1 : -1;
  const startNext = () => startAt(nowHM());
  const startOnTime = () => {
    if (!items[ti] || toMin(items[ti].time) == null) { toast('This item has no planned time.', true); return; }
    startAt(items[ti].time);
  };
  const startAt = (at) => {
    if (readOnly || ti < 0 || performance.now() - lastTap.current < 2000) return;
    lastTap.current = performance.now();
    const target = items[ti];
    save({ started: { ...live.started, [target.id]: at } }, withLog((d) => endBefore(patchSession(d, t, target.id, { as: at, ae: '', who: whoOf(target), est: false, estEnd: false, skip: false }), ti, at)));
  };
  /*
    End the day now. Items planned for after this moment did not run: they are marked skipped, with no made-up times.
    Items whose time has passed but nobody tapped are taken to have run as planned, and marked assumed. When the last tapped
    item began after their planned time, they cannot have: those are marked skipped too.
    The item that was on gets this moment as its end.
  */
  const endNow = (at) => {
    if (readOnly || live.ended) return;
    const endAt = at || nowHM();
    const endMin = at ? Math.max(...[toMin(at), toMin(at) + 1440].filter((m) => m <= nowMin)) : nowMin;
    const mins = clockMins(items);
    const lastOn = Math.max(cur, clockIndex(items, endMin));
    const rest = items.filter((r, i) => i > lastOn && !live.started[r.id]);
    const tappedAt = now_ && live.started[now_.id] ? toMin(live.started[now_.id]) : null;
    const began = tappedAt == null ? null : Math.max(...[tappedAt, tappedAt + 1440].filter((m) => m <= nowMin), tappedAt); // when the item on now really began
    const couldRun = (i) => i === cur || mins[i] == null || began == null || mins[i] > began || mins[i] === mins[cur];
    const missed = items.filter((r, i) => i > cur && i <= lastOn && !couldRun(i));
    const ran = items.map((r, i) => i).filter((i) => i >= cur && i <= lastOn && i >= 0 && couldRun(i));
    const lastRan = ran[ran.length - 1];
    save({ ended: endAt, skipped: Object.fromEntries([...missed, ...rest].map((r) => [r.id, true])), keepUntil: null }, withLog((d) => {
      let out = d;
      items.forEach((r, i) => {
        if (i < cur || i > lastOn) return;
        if (!couldRun(i)) return;
        const tapped = !!live.started[r.id];
        const after = items[ran[ran.indexOf(i) + 1]];
        const isLate = i === cur && tapped && r.end && signedDiff(live.started[r.id], r.end) <= 0; // it began after its planned end
        const end = i === lastRan ? endAt : (!isLate && r.end) || (after && after.time) || '';
        const begin = tapped ? {} : { as: mins[i] == null ? '' : r.time, est: mins[i] != null };
        out = patchSession(out, t, r.id, { ...begin, ae: end, estEnd: i !== lastRan, skip: false });
      });
      [...missed, ...rest].forEach((r) => { out = patchSession(out, t, r.id, { skip: true, as: '', ae: '', est: false, estEnd: false }); });
      return out;
    }));
    const left = missed.length + rest.length;
    toast('Programme ended at ' + hm(endAt) + (left ? '. ' + left + ' item' + (left > 1 ? 's' : '') + ' marked skipped.' : '.'));
  };
  /* Reopen an ended day: tapped start times stay, skipped items come back, and what End filled in is cleared. */
  const undoEnd = () => {
    if (readOnly || !live.ended) return;
    save({ ended: '', skipped: {}, keepUntil: null }, withLog((d) => {
      let out = d;
      items.forEach((r, i) => {
        if (skipped[r.id]) out = patchSession(out, t, r.id, { skip: false });
        else if (i >= cur) out = patchSession(out, t, r.id, { ae: '', estEnd: false, ...(live.started[r.id] ? {} : { as: '', est: false }) });
      });
      return out;
    }));
  };
  /* Finished by the clock but still going: keep it live for another hour. */
  const keepLive = () => { if (!readOnly) save({ keepUntil: nowMin + 60 }); };
  const back = () => {
    if (readOnly || !now_ || live.ended || performance.now() - lastBack.current < 1000) return;
    lastBack.current = performance.now();
    const prev = items[cur - 1];
    save({ started: { ...live.started, [now_.id]: '' }, ended: '' }, withLog((d) => {
      let out = patchSession(d, t, now_.id, { as: '', ae: '', estEnd: false });
      if (prev) out = patchSession(out, t, prev.id, { ae: '' });
      return out;
    }));
  };
  /* Set the real start (and end) of any item, for example when you were late tapping. */
  const saveTimes = (r, start, end) => {
    const i = items.findIndex((x) => x.id === r.id);
    const { [r.id]: was, ...others } = skipped;
    save({ started: { ...live.started, [r.id]: start || '' }, ...(was ? { skipped: others } : {}) }, withLog((d) => {
      const out = patchSession(d, t, r.id, { as: start || '', ae: end || '', who: whoOf(r), est: false, estEnd: false, skip: false });
      return start ? endBefore(out, i, start) : out;
    }));
  };
  /* An item taken out for today did not run; one that comes back can. */
  const adjust = (next) => {
    const all = [...planFor(prog, priv, t).items, ...items];
    const kept = new Set((next || planFor(prog, priv, t).items).map((r) => r.id));
    const gone = new Set(all.filter((r) => !kept.has(r.id)).map((r) => r.id));
    const day = (priv.days || []).find((x) => x.date === t);
    const back = day ? day.sessions.filter((x) => x.skip && x.pid && kept.has(x.pid) && !skipped[x.pid]).map((x) => x.pid) : [];
    if (!gone.size && !back.length) { save({ items: next }); return; }
    save({ items: next }, withLog((d) => {
      let out = d;
      gone.forEach((id) => { if (!live.started[id]) out = patchSession(out, t, id, { skip: true }); }); // one that was started did run
      back.forEach((id) => { out = patchSession(out, t, id, { skip: false }); });
      return out;
    }));
  };
  const actualEnd = (r) => {
    const d = (priv.days || []).find((x) => x.date === t);
    const s = d && d.sessions.find((x) => x.pid === r.id);
    return (s && s.ae) || '';
  };
  const setWho = (name) => {
    if (!now_) return;
    save({ who: { ...(live.who || {}), [now_.id]: name } }, withLog((d) => patchSession(d, t, now_.id, { who: name })));
  };

  return (
    <div class="live">
      {rehearsal && (
        <div class="note"><b>Practice.</b> This event isn't today, so you can try Live mode freely. Taps and headcounts here do not go into the Day log, the attendance or what directors see. An issue you log is kept.</div>
      )}

      {plan.title && <div class="small" style="margin:0 0 8px"><span class="badge gold">{plan.title}</span></div>}
      <div class="now">
        <span class="lbl">{finished ? (fin.by === 'tap' ? 'Ended ' + hm(fin.at) : 'Finished (by the clock)') : now_ ? 'Now' : 'Not started'}</span>
        <div class="what">{now_ ? now_.item : 'Waiting for the first item'}</div>
        <div class="who">
          {now_ ? [whoOf(now_), now_.time && 'planned ' + span(now_.time, now_.end), live.started[now_.id] && 'started ' + hm(live.started[now_.id])].filter(Boolean).join(' · ') : items[0] ? 'First item: ' + items[0].item + ' at ' + hm(items[0].time) : ''}
        </div>
        {curDiff != null && curDiff !== 0 && <div class="slipnote">{curDiff > 0 ? 'Started ' + curDiff + ' min late' : 'Started ' + -curDiff + ' min early'}</div>}
      </div>

      {behind > 0 && !finished && (
        <div class="slip" role="alert">
          <b>Running {behind} min behind.</b> "{next.item}" was due at {hm(next.time)}. Start it, or tell the team to trim time.
        </div>
      )}

      {!finished && <div class="countdown">
        <div class="bignum">{next && toNext != null ? (toNext > 0 ? clock(toNext) : '0:00') : '--:--'}</div>
        <div class="small mute">{next ? 'until ' + next.item + (next.time ? ' (' + hm(next.time) + ')' : '') : 'no more items'}</div>
      </div>}

      {next && !finished && (
        <div class="upnext">
          <span class="lbl">Up next</span>
          <b>{next.item}</b>
          <span class="mute small">{[whoOf(next), span(next.time, next.end)].filter(Boolean).join(' · ')}</span>
        </div>
      )}

      {me && s_mine && (
        <div class="upnext mineup">
          <span class="lbl">{s_mine.i === cur ? 'You are on now' : 'You lead next'}</span>
          <b>{s_mine.r.item}</b>
          <span class="mute small">{[span(s_mine.r.time, s_mine.r.end), s_mine.i === cur ? '' : s_mine.in != null && s_mine.in >= 0 ? 'in ' + s_mine.in + ' min' : ''].filter(Boolean).join(' · ')}</span>
        </div>
      )}

      {!readOnly && (
        <div class="liveacts">
          {ti < 0 && !finished
            ? <Confirm className="main" confirmText="Tap again: end the programme" onYes={() => endNow()}><Icon n="check" />End programme</Confirm>
            : <button class="main" onClick={startNext} disabled={finished}><Icon n="check" />{finished ? (fin.by === 'tap' ? 'Ended ' + hm(fin.at) : 'Finished') : cur < 0 ? 'Start first item' : ti === cur ? 'Start this item' : 'Start next item'}</button>}
          <button onClick={() => setSheet('issue')}><Icon n="flag" />Log issue</button>
          <button onClick={() => setSheet('count')}><Icon n="user" />Headcount{peak ? ' (' + peak + ')' : ''}</button>
        </div>
      )}
      {!readOnly && (
        <div class="row" style="margin-top:8px;gap:16px">
          <button class="lnk" onClick={() => setSheet('adjust')}>Adjust today{plan.adjusted ? ' (changed)' : ''}</button>
          {!finished && cur >= 0 && ti >= 0 && <Confirm className="lnk" confirmText="Tap again: end now" onYes={() => endNow()}>End programme now</Confirm>}
          {live.ended && <button class="lnk" onClick={undoEnd}>Undo end (reopen)</button>}
          {finished && fin.by === 'clock' && <button class="lnk" onClick={keepLive}>Still going? Keep it live</button>}
          {finished && fin.by === 'clock' && <Confirm className="lnk" confirmText={'Tap again: ended ' + hm(fin.at)} onYes={() => endNow(fin.at)}>Mark ended at {hm(fin.at)}</Confirm>}
        </div>
      )}
      {!readOnly && !finished && ti >= 0 && items[ti] && (
        <div class="row" style="margin-top:8px;gap:16px">
          {cm[ti] != null && cm[ti] <= nowMin && <button class="lnk" onClick={startOnTime}>Started on time ({hm(items[ti].time)})</button>}
          <button class="lnk" onClick={() => setSheet({ times: items[ti] })}>Set start time</button>
        </div>
      )}
      {!readOnly && now_ && !finished && (
        <div class="row" style="margin-top:6px;gap:16px">
          {live.started[now_.id] && <button class="lnk" onClick={back}>Undo "{now_.item}" start</button>}
          <button class="lnk" onClick={() => setSheet('who')}>Led by someone else</button>
        </div>
      )}

      <h2>Run order</h2>
      <div class="list">
        {items.map((r, i) => {
          const st = live.started[r.id];
          const d = st ? diffMin(r.time, st) : null;
          const state = skipped[r.id] ? 'past skip' : i === cur && !finished ? 'on' : i <= cur ? 'past' : finished ? 'past' : '';
          const you = me && isMeIn(whoOf(r), me);
          return (
            <div class={'li static runrow ' + state + (you ? ' mine' : '')} style={readOnly ? '' : 'cursor:pointer'} onClick={() => !readOnly && setSheet({ times: r })}>
              <span class="rt">{hm(r.time) || '-'}</span>
              <span class="grow"><span class="t">{r.item}</span><div class="s">{[whoOf(r), r.end ? 'to ' + hm(r.end) : ''].filter(Boolean).join(' · ')}</div></span>
              {st ? <span class={'badge ' + (d > 5 ? 'bad' : d > 0 ? 'warn' : 'good')}>{d == null ? hm(st) : d === 0 ? 'On time' : d > 0 ? '+' + d + ' min' : d + ' min'}</span> : skipped[r.id] ? <span class="badge">Skipped</span> : i === cur && !finished ? <span class="badge gold">Now</span> : you ? <span class="badge gold">You</span> : null}
            </div>
          );
        })}
      </div>

      {sheet && sheet.times && <TimesSheet r={sheet.times} started={live.started[sheet.times.id] || ''} ended={actualEnd(sheet.times)} onSave={(a, b) => { saveTimes(sheet.times, a, b); setSheet(null); }} onClose={() => setSheet(null)} />}
      {sheet === 'adjust' && <AdjustSheet items={items} started={live.started} cur={cur} adjusted={plan.adjusted} onChange={adjust} onReset={() => { adjust(null); setSheet(null); }} onClose={() => setSheet(null)} />}
      {sheet === 'who' && <WhoSheet item={now_} current={whoOf(now_)} onSave={(n) => { setWho(n); setSheet(null); }} onClose={() => setSheet(null)} />}
      {sheet === 'issue' && <IssueSheet prog={prog} priv={priv} by={name} onClose={() => setSheet(null)} />}
      {sheet === 'count' && <CountSheet live={live} onSave={saveCounts} onClose={() => setSheet(null)} />}
    </div>
  );
}

/** Change today's order: move, shift the times, edit, remove or add. Items that have started are locked. */
function AdjustSheet({ items, started, cur, adjusted, onChange, onReset, onClose }) {
  const [edit, setEdit] = useState(-1);
  /* the running item and everything before it are locked, whether it was tapped or just followed the clock */
  const locked = (i) => i <= cur || !!started[items[i].id] || !!items[i].prayer;
  const firstOpen = items.findIndex((_, i) => !locked(i));
  const move = (i) => onChange(swapNext(items, i));
  const shift = (m) => { if (firstOpen < 0) return; onChange(shiftFrom(items, firstOpen, m)); toast(m > 0 ? 'Pushed everything later by ' + m + ' min.' : 'Brought everything forward by ' + -m + ' min.'); };
  const patch = (i, v) => onChange(items.map((r, j) => (j === i ? { ...r, ...v } : r)));
  const add = () => {
    const last = items[items.length - 1];
    onChange([...items, { id: uid(), time: last ? last.end || last.time || '' : '', end: '', item: 'New item', who: '' }]);
    setEdit(items.length);
  };
  return (
    <Sheet title="Adjust today" onClose={onClose}>
      <p class="small mute">This changes today only, and directors see the new order at once. The usual plan is not touched. Items that have already started are locked, and prayer from the rota keeps its own times.</p>
      <b class="small">Push everything not started yet</b>
      <div class="btns" style="margin:6px 0 12px">{[-5, 5, 10, 15].map((m) => <button class="btn sm" onClick={() => shift(m)}>{m > 0 ? '+' + m : m} min</button>)}</div>
      {items.map((r, i) => (
        <div style="border-top:1px solid var(--line);padding:8px 0" key={r.id}>
          <div class="row">
            <span class="grow"><b>{r.item}</b><div class="small mute">{[hm(r.time) && span(r.time, r.end), r.who].filter(Boolean).join(' · ')}{r.prayer ? ' · change it on the Prayer rota' : locked(i) ? ' · started' : ''}</div></span>
            {!locked(i) && (<>
              <button class="icon" aria-label={'Move ' + r.item + ' down'} disabled={i === items.length - 1 || locked(i + 1)} onClick={() => move(i)}><Icon n="down" /></button>
              <button class="icon" aria-label={'Move ' + r.item + ' up'} disabled={i === 0 || locked(i - 1)} onClick={() => move(i - 1)}><Icon n="up" /></button>
              <button class="icon" aria-label={'Edit ' + r.item} onClick={() => setEdit(edit === i ? -1 : i)}><Icon n="edit" /></button>
              <button class="icon" aria-label={'Remove ' + r.item} onClick={() => { onChange(items.filter((_, j) => j !== i)); setEdit(-1); }}><Icon n="trash" /></button>
            </>)}
          </div>
          {edit === i && !locked(i) && (
            <div style="margin-top:8px">
              <div class="row"><div class="timebox"><Text type="time" value={r.time} onSave={(v) => patch(i, { time: v })} /></div><span class="small mute">to</span><div class="timebox"><Text type="time" value={r.end} onSave={(v) => patch(i, { end: v })} /></div></div>
              <div style="margin-top:6px"><Text value={r.item} onSave={(v) => patch(i, { item: v })} /></div>
              <div style="margin-top:6px"><PersonText value={r.who} placeholder="Who leads it" onSave={(v) => patch(i, { who: v })} /></div>
            </div>
          )}
        </div>
      ))}
      <div class="btns"><button class="btn sm" onClick={add}>+ Add an item</button>{adjusted && <button class="btn sm ghost dng" onClick={onReset}>Back to the plan</button>}</div>
      <button class="btn pri block" style="margin-top:12px" onClick={onClose}>Done</button>
    </Sheet>
  );
}

/** Set when an item really started and ended. Use the planned time with one tap. */
function TimesSheet({ r, started, ended, onSave, onClose }) {
  const [a, setA] = useState(started || '');
  const [b, setB] = useState(ended || '');
  return (
    <Sheet title={r.item} onClose={onClose}>
      <p class="small mute">Planned {span(r.time, r.end) || 'no time set'}. Fix the real times here if you were late tapping.</p>
      <label class="f">Started at<input type="time" value={a} onInput={(e) => setA(e.target.value)} /></label>
      {r.time && <button class="lnk" onClick={() => setA(r.time)}>Use the planned start ({hm(r.time)})</button>}
      <label class="f" style="margin-top:10px">Ended at (optional)<input type="time" value={b} onInput={(e) => setB(e.target.value)} /></label>
      {r.end && <button class="lnk" onClick={() => setB(r.end)}>Use the planned end ({hm(r.end)})</button>}
      <button class="btn pri block" style="margin-top:14px" onClick={() => onSave(a, b)}>Save times</button>
    </Sheet>
  );
}

function WhoSheet({ item, current, onSave, onClose }) {
  const { everyone } = useApp();
  const [v, setV] = useState(current || '');
  return (
    <Sheet title={'Who is leading "' + item.item + '"?'} onClose={onClose}>
      <p class="small mute">This changes the leader for today only. It is saved in the Day log.</p>
      <input autoFocus list="people-list" value={v} onInput={(e) => setV(e.target.value)} placeholder="Name" />
      <button class="btn pri block" style="margin-top:12px" onClick={() => onSave(settleNames(v, everyone).text)}>Save</button>
    </Sheet>
  );
}

function IssueSheet({ prog, priv, by, onClose }) {
  const [v, setV] = useState('');
  const add = () => {
    if (!clean(v)) { toast('Say what went wrong first.', true); return; }
    savePriv(prog.id, { issues: [{ id: uid(), issue: clean(v), cause: '', fix: '', owner: '', deadline: '', repeat: false, done: false, at: Date.now(), by }, ...(priv.issues || [])] });
    toast('Issue logged. Add the fix later in During → Issues.');
    onClose();
  };
  return (
    <Sheet title="Log an issue" onClose={onClose}>
      <textarea rows="3" autoFocus placeholder="What went wrong? (e.g. Mic cut out during worship)" value={v} onInput={(e) => setV(e.target.value)} />
      <button class="btn pri block" style="margin-top:12px" onClick={add}>Log it</button>
    </Sheet>
  );
}

function CountSheet({ live, onSave, onClose }) {
  const [v, setV] = useState('');
  const counts = live.counts || [];
  const add = () => {
    const n = num(v);
    if (!(n > 0)) { toast('Type the number of people.', true); return; }
    onSave([...counts, { id: uid(), at: nowHM(), n }]);
    onClose();
  };
  return (
    <Sheet title="Headcount" onClose={onClose}>
      <p class="small mute">Only the total is kept. Take it from Meet's people list or the extension.</p>
      <input type="number" inputMode="numeric" autoFocus placeholder="How many are here?" value={v} onInput={(e) => setV(e.target.value)} />
      {counts.length > 0 && (
        <div class="list" style="margin-top:10px">{counts.map((c) => (
          <div class="li static"><span class="grow">{c.n} at {hm(c.at)}</span><button class="lnk" style="color:var(--bad)" onClick={() => onSave(counts.filter((x) => x.id !== c.id))}>Remove</button></div>
        ))}</div>
      )}
      <button class="btn pri block" style="margin-top:12px" onClick={add}>Save</button>
    </Sheet>
  );
}
