import { useState } from 'preact/hooks';
import { useApp, Icon, Text, Select, Sheet, Empty, Sec, Confirm, Seg, toast, arr, RowTools } from '../ui.jsx';
import { useCol, go } from '../lib/hooks.js';
import { newSession, saveSession, delSession, addSessions, parseLeads, splitEvenly, leadMessage, P } from '../lib/model.js';
import { setDoc } from '../lib/db.js';
import { today, addDays, fmtDay, fmtShort, span, hm, uid, clean, lower, openWA, plural, range, daysBetween, parseDate, rel } from '../lib/util.js';
import { people } from './tasks.jsx';

export function Rhythms({ q }) {
  const { full, techLead, director, email, name, settings } = useApp();
  const [view, setView] = useState(q.v || 'rota');
  const [days, setDays] = useState(14);
  const from = view === 'past' ? addDays(today(), -30) : today();
  const [sessions, ok] = useCol('prayers', [['date', '>=', from]]);
  const [progs] = useCol('programmes', director ? [['published', '==', true]] : []);
  const [open, setOpen] = useState(null);
  const [plan, setPlan] = useState(false);
  const t = today();
  const end = view === 'past' ? t : addDays(t, days);
  const list = sessions.filter((s) => (view === 'past' ? s.date < t : s.date <= end)).sort((a, b) => (view === 'past' ? (b.date + b.start).localeCompare(a.date + a.start) : (a.date + a.start).localeCompare(b.date + b.start)));
  const dates = [...new Set(list.map((s) => s.date))];
  const me = lower(name);
  const isMine = (l) => (l.email && lower(l.email) === email) || (me && lower(l.name) === me);
  const series = progs.filter((p) => { const ty = settings.types.find((x) => x.id === p.typeId); return ty && ty.series && (p.end || p.start) >= addDays(t, -7); }).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  const gaps = list.filter((s) => view !== 'past' && (!clean(s.host) || !(s.leads || []).length));
  return (
    <div>
      <h1>Prayer</h1>
      <p class="mute small" style="margin:0 0 12px">{full ? 'The daily rota: one host from Technical, an optional moderator, and as many leads as the session needs.' : techLead ? 'You can set the host for each session.' : 'Who hosts and leads each prayer session.'}</p>
      <Seg value={view} onChange={setView} options={[['rota', 'Rota'], ['series', 'Series'], ...(full ? [['past', 'Past']] : [])]} />
      {view !== 'series' && (<>
        {full && <div class="btns"><button class="btn pri" onClick={() => setPlan(true)}><Icon n="plus" />Plan sessions</button><button class="btn" onClick={() => setOpen({ new: true })}>One session</button></div>}
        {full && gaps.length > 0 && <div class="warn">{plural(gaps.length, 'session')} in the next {days} days {gaps.length === 1 ? 'is' : 'are'} missing a host or leads.</div>}
        {!ok ? <p class="mute">Loading…</p> : !list.length ? <Empty title={view === 'past' ? 'No past sessions in the last 30 days' : 'Nothing on the rota yet'}>{full && view !== 'past' ? 'Plan a run of sessions at once: pick the dates and times, and paste the prayer team\'s lead schedule.' : ''}</Empty> : dates.map((d) => (
          <div>
            <div class="month">{d === t ? 'Today · ' : ''}{fmtDay(d)}</div>
            {list.filter((s) => s.date === d).map((s) => {
              const mine = (s.leads || []).some(isMine);
              return (
                <button class={'card tap' + (mine ? ' gold' : '')} style="margin-top:8px" onClick={() => (full || techLead) && setOpen(s)}>
                  <div class="row"><b class="grow">{s.title || 'Prayer'} · {span(s.start, s.end)}</b>
                    {!clean(s.host) ? <span class="badge bad">No host</span> : null}{s.headcount ? <span class="badge">{s.headcount} present</span> : null}</div>
                  <div class="small mute">Host: {s.host || 'not set'}{s.moderator ? ' · Moderator: ' + s.moderator : ''}</div>
                  {(s.leads || []).length ? (
                    <div style="margin-top:6px">{s.leads.map((l) => (
                      <div class="small" style={isMine(l) ? 'font-weight:700' : ''}><span class="mute nowrap" style="display:inline-block;min-width:120px">{l.start ? span(l.start, l.end) : ''}</span> {l.name}{isMine(l) ? ' (you)' : ''}</div>
                    ))}</div>
                  ) : <div class="small" style="color:var(--bad)">No leads yet</div>}
                </button>
              );
            })}
          </div>
        ))}
        {view === 'rota' && list.length > 0 && <div class="btns"><button class="btn sm" onClick={() => setDays(days + 14)}>Show 2 more weeks</button></div>}
      </>)}
      {view === 'series' && (<>
        <p class="small mute" style="margin-top:12px">Multi-day series such as Sola Scriptura, Barracks and 21-day prayer. Each day's lead, reminder and headcount live in the event's Series days tab.</p>
        {!series.length ? <Empty title="No current or upcoming series">Create an event with an "Online series" type.</Empty> : series.map((p) => {
          const n = (daysBetween(p.start, p.end || p.start) || 0) + 1;
          const dayN = p.start && p.start <= t ? Math.min(n, (daysBetween(p.start, t) || 0) + 1) : 0;
          return (
            <button class="card tap" onClick={() => go('programmes/' + p.id + (full ? '?s=during&t=series' : ''))}>
              <div class="row"><span class="grow"><span class="n">{p.name}</span><span class="small mute">{range(p)} · {n} days</span></span>
                <span class="badge gold">{dayN ? 'Day ' + dayN + ' of ' + n : rel(p.start)}</span></div>
            </button>
          );
        })}
      </>)}
      {open && <SessionSheet s={open.new ? null : sessions.find((x) => x.id === open.id) || open} all={sessions} progs={progs} onClose={() => setOpen(null)} />}
      {plan && <PlanSessions existing={sessions} progs={progs} onClose={() => setPlan(false)} />}
    </div>
  );
}

/** Edit one session. Owners edit everything; the Technical lead only host and headcount. */
function SessionSheet({ s, all, progs, onClose }) {
  const app = useApp();
  const { full, settings, members, email } = app;
  const isNew = !s;
  const [d, setD] = useState(s || newSession(settings));
  const [paste, setPaste] = useState(false);
  const [swap, setSwap] = useState(null);
  const up = (v) => { const n = { ...d, ...v }; setD(n); if (!isNew) saveSession(d.id, full ? v : { ...v, updatedBy: email }); };
  const leads = d.leads || [];
  const setLeads = (l) => up({ leads: l });
  const ppl = people(settings, members);
  const phoneOf = (l) => { const p = ppl.find((x) => (l.email && x.email === lower(l.email)) || lower(x.name) === lower(l.name)); return p && p.phone; };
  const create = async () => { const id = uid(); await setDoc(P.prayer(id), { ...d, createdAt: Date.now() }); toast('Session added'); onClose(); };
  if (!full) {
    return (
      <Sheet title={fmtDay(d.date) + ' · ' + span(d.start, d.end)} onClose={onClose}>
        <Text label="Host (Technical)" value={d.host} onSave={(v) => up({ host: clean(v) })} />
        <Text label="Headcount (optional)" inputMode="numeric" value={d.headcount} onSave={(v) => up({ headcount: v })} hint="One number, if you glanced at the participant count. Never required." />
        <p class="small mute">Leads: {leads.map((l) => l.name).join(', ') || 'none yet'}</p>
      </Sheet>
    );
  }
  return (
    <Sheet title={isNew ? 'New prayer session' : 'Prayer session'} onClose={onClose}>
      <Text label="Title" value={d.title} onSave={(v) => up({ title: v })} />
      <div class="g3">
        <Text label="Date" type="date" value={d.date} onSave={(v) => up({ date: v })} />
        <Text label="Starts" type="time" value={d.start} onSave={(v) => up({ start: v })} />
        <Text label="Ends" type="time" value={d.end} onSave={(v) => up({ end: v })} />
      </div>
      <div class="g2">
        <Text label="Host (Technical)" value={d.host} onSave={(v) => up({ host: clean(v) })} />
        <Text label="Moderator (optional)" value={d.moderator} onSave={(v) => up({ moderator: v })} />
      </div>
      <div class="row" style="margin-top:4px"><b class="grow">Leads ({leads.length})</b>
        <button class="btn sm" onClick={() => setPaste(true)}>Paste</button>
        {leads.length > 1 && <button class="btn sm" onClick={() => setLeads(splitEvenly(d))} title="Share the time equally">Split time</button>}
      </div>
      <div class="card" style="padding:2px 12px;margin-top:8px">
        {!leads.length && <p class="small mute">No leads yet. Add them one by one, or paste the prayer team's schedule.</p>}
        {leads.map((l, i) => (
          <div class="lead-row">
            <span class="num">{i + 1}</span>
            <div class="grow">
              <input class="nm" value={l.name} placeholder="Lead's name" list="people-list" onChange={(e) => { const p = ppl.find((x) => x.name === e.target.value); setLeads(arr.set(leads, i, { name: e.target.value, email: p ? p.email : '' })); }} />
              <div class="times" style="margin-top:6px">
                <input type="time" value={l.start} aria-label="From" onChange={(e) => setLeads(arr.set(leads, i, { start: e.target.value }))} />
                <input type="time" value={l.end} aria-label="To" onChange={(e) => setLeads(arr.set(leads, i, { end: e.target.value }))} />
              </div>
            </div>
            <div class="acts row" style="gap:0">
              {phoneOf(l) && <button class="icon" aria-label={'WhatsApp ' + l.name} onClick={() => openWA(phoneOf(l), leadMessage(settings, l, d))}><Icon n="wa" /></button>}
              {!isNew && <button class="icon" aria-label="Swap with another lead" onClick={() => setSwap(i)}><Icon n="swap" /></button>}
              <RowTools i={i} n={leads.length} onMove={(i, dd) => setLeads(arr.move(leads, i, dd))} onDel={(i) => setLeads(arr.del(leads, i))} />
            </div>
          </div>
        ))}
        <datalist id="people-list">{ppl.map((p) => <option value={p.name} />)}</datalist>
        <button class="lnk" onClick={() => { const last = leads[leads.length - 1]; setLeads([...leads, { id: uid(), name: '', email: '', start: last ? last.end : d.start, end: last ? '' : d.end }]); }}>+ Add lead</button>
      </div>
      <Select label="Part of an event (optional)" value={d.programmeId} onSave={(v) => up({ programmeId: v })} options={[['', 'No, regular prayer'], ...progs.map((p) => [p.id, p.name])]} />
      <div class="g2">
        <Text label="Headcount (optional)" inputMode="numeric" value={d.headcount} onSave={(v) => up({ headcount: v })} />
        <Text label="Note" value={d.note} onSave={(v) => up({ note: v })} />
      </div>
      {isNew ? <button class="btn pri block" onClick={create}>Add session</button> : (
        <div class="btns">
          <button class="btn" onClick={async () => { const id = uid(); await setDoc(P.prayer(id), { ...d, id: undefined, date: addDays(d.date, 1), headcount: '', note: '', createdAt: Date.now() }); toast('Copied to ' + fmtDay(addDays(d.date, 1))); }}><Icon n="copy" />Copy to next day</button>
          <Confirm onYes={() => { delSession(d.id); onClose(); }}>Delete</Confirm>
        </div>
      )}
      {paste && <PasteLeads onClose={() => setPaste(false)} onAdd={(l) => { setLeads([...leads, ...l]); setPaste(false); }} ppl={ppl} />}
      {swap != null && <SwapSheet s={d} i={swap} all={all} onClose={() => setSwap(null)} onSwapped={(nl) => setD({ ...d, leads: nl })} />}
    </Sheet>
  );
}

function PasteLeads({ onClose, onAdd, ppl }) {
  const [t, setT] = useState('');
  const parsed = parseLeads(t).map((l) => { const p = ppl.find((x) => lower(x.name) === lower(l.name)); return p ? { ...l, email: p.email } : l; });
  return (
    <Sheet title="Paste leads" onClose={onClose}>
      <p class="small mute">One lead per line, with times if you have them: <b>05:00-05:20 Sis. Joy</b>. Without times, use Split time afterwards.</p>
      <textarea rows="10" value={t} onInput={(e) => setT(e.target.value)} placeholder={'05:00-05:20 Sis. Joy\n05:20-05:40 Bro. Femi\n05:40-06:00 Pastor Ade'} />
      <button class="btn pri block" style="margin-top:10px" disabled={!parsed.length} onClick={() => onAdd(parsed)}>Add {parsed.length || ''} leads</button>
    </Sheet>
  );
}

/** Swap one lead with a lead in another session; both sessions update at once. */
function SwapSheet({ s, i, all, onClose, onSwapped }) {
  const a = s.leads[i];
  const others = all.filter((x) => x.id !== s.id && x.date >= today()).sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start)).slice(0, 40);
  const doSwap = (o, j) => {
    const b = o.leads[j];
    const nl = arr.set(s.leads, i, { name: b.name, email: b.email || '' });
    const ol = arr.set(o.leads, j, { name: a.name, email: a.email || '' });
    saveSession(s.id, { leads: nl });
    saveSession(o.id, { leads: ol });
    onSwapped(nl);
    toast(`${a.name} and ${b.name} swapped`);
    onClose();
  };
  return (
    <Sheet title={'Swap ' + (a.name || 'this lead')} onClose={onClose}>
      <p class="small mute">Pick who {a.name || 'they'} swaps with. Each takes the other's slot.</p>
      {!others.some((o) => (o.leads || []).length) && <Empty title="No other leads in upcoming sessions" />}
      {others.filter((o) => (o.leads || []).length).map((o) => (
        <div><div class="month">{fmtDay(o.date)} · {hm(o.start)}</div>
          <div class="list">{o.leads.map((l, j) => <button class="li" onClick={() => doSwap(o, j)}><span class="grow"><span class="t">{l.name}</span><div class="s">{span(l.start || o.start, l.end || o.end)}</div></span><Icon n="swap" /></button>)}</div>
        </div>
      ))}
    </Sheet>
  );
}

/** Create a run of sessions at once (repeating schedule). */
function PlanSessions({ existing, progs, onClose }) {
  const { settings } = useApp();
  const t = today();
  const [f, setF] = useState({ from: t, to: addDays(t, 6), days: [0, 1, 2, 3, 4, 5, 6], start: settings.prayer.start, end: settings.prayer.end, title: 'Daily prayer', host: '', moderator: '', leads: '', programmeId: '', split: true, rotate: false });
  const up = (v) => setF({ ...f, ...v });
  const dates = [];
  for (let d = f.from; d && f.to && d <= f.to && dates.length < 370; d = addDays(d, 1)) if (f.days.includes(parseDate(d).getDay())) dates.push(d);
  const clash = new Set(existing.filter((s) => s.start === f.start && s.title === f.title).map((s) => s.date));
  const fresh = dates.filter((d) => !clash.has(d));
  const leadsT = parseLeads(f.leads);
  const make = async () => {
    const list = fresh.map((date, k) => {
      let leads;
      if (f.rotate && leadsT.length) { const l = leadsT[k % leadsT.length]; leads = [{ ...l, id: uid(), start: f.start, end: f.end }]; }
      else leads = leadsT.map((l) => ({ ...l, id: uid() }));
      const s = newSession(settings, { date, start: f.start, end: f.end, title: f.title, host: f.host, moderator: f.moderator, programmeId: f.programmeId, leads });
      if (f.split && !f.rotate && leads.length && leads.every((l) => !l.start)) s.leads = splitEvenly(s);
      return s;
    });
    await addSessions(list);
    toast(plural(list.length, 'session') + ' added to the rota');
    onClose();
  };
  const W = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return (
    <Sheet title="Plan sessions" onClose={onClose}>
      <Text label="Title" value={f.title} onSave={(v) => up({ title: v })} />
      <div class="g2">
        <Text label="From" type="date" value={f.from} onSave={(v) => up({ from: v })} />
        <Text label="To" type="date" value={f.to} onSave={(v) => up({ to: v })} />
        <Text label="Starts" type="time" value={f.start} onSave={(v) => up({ start: v })} />
        <Text label="Ends" type="time" value={f.end} onSave={(v) => up({ end: v })} />
      </div>
      <label class="f">On these days</label>
      <div class="chips" style="margin-top:-6px">{W.map((w, i) => <button class={'chip' + (f.days.includes(i) ? ' on' : '')} onClick={() => up({ days: f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i] })}>{w}</button>)}</div>
      <div class="g2">
        <Text label="Host (optional)" value={f.host} onSave={(v) => up({ host: v })} hint="Technical can fill this in later." />
        <Text label="Moderator (optional)" value={f.moderator} onSave={(v) => up({ moderator: v })} />
      </div>
      <Text label="Leads (one per line, optional)" multiline rows={5} value={f.leads} onSave={(v) => up({ leads: v })} hint="Paste the prayer team's schedule. Times like 05:00-05:20 are read automatically." />
      {leadsT.length > 1 && (
        <div class="chips">
          <button class={'chip' + (!f.rotate ? ' on' : '')} onClick={() => up({ rotate: false })}>All {leadsT.length} lead every session</button>
          <button class={'chip' + (f.rotate ? ' on' : '')} onClick={() => up({ rotate: true })}>Take turns, one per day</button>
        </div>
      )}
      <Select label="Part of an event (optional)" value={f.programmeId} onSave={(v) => up({ programmeId: v })} options={[['', 'No, regular prayer'], ...progs.map((p) => [p.id, p.name])]} />
      <div class="note">{plural(fresh.length, 'session')} will be created{dates.length - fresh.length ? `; ${dates.length - fresh.length} already exist and will be skipped` : ''}.</div>
      <button class="btn pri block" disabled={!fresh.length} onClick={make}>Create {fresh.length} sessions</button>
    </Sheet>
  );
}
