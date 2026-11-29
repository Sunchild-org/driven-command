import { useEffect, useState } from 'preact/hooks';
import { useApp, Icon, Sheet, Empty, toast } from '../ui.jsx';
import { savePriv } from '../lib/model.js';
import { uid, today, pad, toMin, hm, diffMin, clean, num } from '../lib/util.js';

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

export function Live({ prog, priv, readOnly }) {
  const { name } = useApp();
  const items = (prog.runOrder || []).filter((r) => clean(r.item));
  const t = today();
  const live = priv.live && priv.live.date === t ? priv.live : { date: t, started: {}, counts: [] };
  const [tick, setTick] = useState(Date.now());
  const [sheet, setSheet] = useState(null);

  useEffect(() => {
    const h = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(h);
  }, []);

  const save = (patch) => savePriv(prog.id, { live: { ...live, ...patch } });
  const now = new Date(tick);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const nowSec = nowMin * 60 + now.getSeconds();

  if (!items.length) {
    return (
      <Empty title="No run order yet">
        Add the run order first, then Live mode can follow it on the day.
        <div class="btns" style="justify-content:center"><a class="btn pri" href={'#/programmes/' + prog.id + '?s=during&t=run'}>Open the run sheet</a></div>
      </Empty>
    );
  }

  /* Which item is running? If someone has been tapping, trust the taps. Otherwise follow the clock. */
  const startedIdx = items.map((r, i) => (live.started[r.id] ? i : -1)).filter((i) => i >= 0);
  let cur;
  if (startedIdx.length) cur = Math.max(...startedIdx);
  else {
    cur = -1;
    items.forEach((r, i) => { const m = toMin(r.time); if (m != null && m <= nowMin) cur = i; });
  }
  const now_ = cur >= 0 ? items[cur] : null;
  const next = items[cur + 1] || null;
  const nextMin = next ? toMin(next.time) : null;

  /* Behind: the next item should have started by now, but nobody has started it. */
  const behind = next && nextMin != null && !live.started[next.id] && nowMin > nextMin ? nowMin - nextMin : 0;
  const curDiff = now_ && live.started[now_.id] ? diffMin(now_.time, live.started[now_.id]) : null;
  const toNext = next && nextMin != null ? nextMin * 60 - nowSec : null;
  const peak = Math.max(0, ...(live.counts || []).map((c) => num(c.n)));
  const finished = cur === items.length - 1 && !!live.started[items[cur].id] && !next;

  const startNext = () => {
    if (readOnly) return;
    const target = next || (cur < 0 ? items[0] : null);
    if (!target) { toast('That was the last item.'); return; }
    save({ started: { ...live.started, [target.id]: nowHM() } });
  };
  const back = () => {
    if (readOnly || !now_) return;
    save({ started: { ...live.started, [now_.id]: '' } });
  };

  return (
    <div class="live">
      {prog.start !== t && (prog.end || prog.start) !== t && !(prog.start < t && (prog.end || prog.start) > t) && (
        <div class="note">This event isn't today. Live mode works any time, so you can rehearse the run order here before the day.</div>
      )}

      <div class="now">
        <span class="lbl">{finished ? 'All done' : now_ ? 'Now' : 'Not started'}</span>
        <div class="what">{now_ ? now_.item : 'Waiting for the first item'}</div>
        <div class="who">
          {now_ ? [now_.who, 'planned ' + hm(now_.time), live.started[now_.id] && 'started ' + hm(live.started[now_.id])].filter(Boolean).join(' · ') : items[0] ? 'First item: ' + items[0].item + ' at ' + hm(items[0].time) : ''}
        </div>
        {curDiff != null && curDiff !== 0 && <div class="slipnote">{curDiff > 0 ? 'Started ' + curDiff + ' min late' : 'Started ' + -curDiff + ' min early'}</div>}
      </div>

      {behind > 0 && (
        <div class="slip" role="alert">
          <b>Running {behind} min behind.</b> "{next.item}" was due at {hm(next.time)}. Start it, or tell the team to trim time.
        </div>
      )}

      <div class="countdown">
        <div class="bignum">{next && toNext != null ? (toNext > 0 ? clock(toNext) : '0:00') : '--:--'}</div>
        <div class="small mute">{next ? 'until ' + next.item + ' (' + hm(next.time) + ')' : 'no more items'}</div>
      </div>

      {next && (
        <div class="upnext">
          <span class="lbl">Up next</span>
          <b>{next.item}</b>
          <span class="mute small">{[next.who, hm(next.time)].filter(Boolean).join(' · ')}</span>
        </div>
      )}

      {!readOnly && (
        <div class="liveacts">
          <button class="main" onClick={startNext} disabled={finished}><Icon n="check" />{next ? 'Start next item' : cur < 0 ? 'Start first item' : 'Finish'}</button>
          <button onClick={() => setSheet('issue')}><Icon n="flag" />Log issue</button>
          <button onClick={() => setSheet('count')}><Icon n="user" />Headcount{peak ? ' (' + peak + ')' : ''}</button>
        </div>
      )}
      {!readOnly && now_ && live.started[now_.id] && (
        <button class="lnk" style="margin-top:6px" onClick={back}>Undo "{now_.item}" start</button>
      )}

      <h2>Run order</h2>
      <div class="list">
        {items.map((r, i) => {
          const st = live.started[r.id];
          const d = st ? diffMin(r.time, st) : null;
          const state = i === cur ? 'on' : i < cur ? 'past' : '';
          return (
            <div class={'li static runrow ' + state}>
              <span class="rt">{hm(r.time) || '-'}</span>
              <span class="grow"><span class="t">{r.item}</span><div class="s">{r.who}</div></span>
              {st ? <span class={'badge ' + (d > 5 ? 'bad' : d > 0 ? 'warn' : 'good')}>{d === 0 ? 'On time' : d > 0 ? '+' + d + ' min' : d + ' min'}</span> : i === cur ? <span class="badge gold">Now</span> : null}
            </div>
          );
        })}
      </div>

      {sheet === 'issue' && <IssueSheet prog={prog} priv={priv} by={name} onClose={() => setSheet(null)} />}
      {sheet === 'count' && <CountSheet live={live} onSave={(c) => save({ counts: c })} onClose={() => setSheet(null)} />}
    </div>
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
      {counts.length > 0 && <p class="small mute" style="margin-top:10px">Earlier today: {counts.map((c) => c.n + ' at ' + hm(c.at)).join(', ')}</p>}
      <button class="btn pri block" style="margin-top:12px" onClick={add}>Save</button>
    </Sheet>
  );
}
