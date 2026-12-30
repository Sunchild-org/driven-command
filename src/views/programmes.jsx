import { useEffect, useState } from 'preact/hooks';
import { useApp, Icon, Text, Select, Sheet, Seg, Tabs, Empty, YearBadge, Meter, Confirm, toast, arr, RowTools } from '../ui.jsx';
import { useDoc, useCol, useGroup, go } from '../lib/hooks.js';
import { P, createProgramme, saveProg, savePriv, deleteProgramme, duplicateProgramme, checkpoint, phaseDue, addTask, moveProgramme, updateEventTasks } from '../lib/model.js';
import { YEAR_STATUS } from '../lib/defaults.js';
import { addDays, range, today, fmtShort, rel, uid, clean, lower, download, slug, daysBetween, plural, teamLead } from '../lib/util.js';
import { TaskList, TaskSheet, taskSort, teamName, sendBundle } from './tasks.jsx';
import { RunSheet, SeriesTracker, DayLog, Attendance, Issues } from './during.jsx';
import { Review, Finance, Report } from './after.jsx';
import { DirectorEvent } from './director.jsx';
import { Live } from './live.jsx';
import { ChecklistUpgrade } from './settings.jsx';
import { switchChecklist, sameItems } from '../lib/checklists.js';

export const typeName = (settings, id) => (settings.types.find((t) => t.id === id) || {}).name || '';

/* ---------------- list ---------------- */
/* Events has four views in one row: the lists here, and the Year plan (its own page, #/year). */
export const EVENT_VIEWS = [['upcoming', 'Upcoming'], ['year', 'Year plan'], ['past', 'Past'], ['all', 'All']];
export const openEventView = (v) => { location.hash = v === 'year' ? '#/year' : v === 'upcoming' ? '#/programmes' : '#/programmes?f=' + v; };

export function ProgrammeList({ q: query = {} }) {
  const { full, director, leader, settings } = useApp();
  const [progs, ok] = useCol('programmes', director ? [['published', '==', true]] : []);
  const [privs] = useGroup(full || leader ? 'private' : null);
  const filter = ['past', 'all'].includes(query.f) ? query.f : 'upcoming';
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const t = today();
  const privOf = (id) => privs.find((x) => x._path === P.priv(id) || x._path === 'programmes/' + id + '/private/main');
  let list = progs.filter((p) => !q || lower(p.name + ' ' + p.theme).includes(lower(q)));
  if (filter === 'upcoming') list = list.filter((p) => !p.start || (p.end || p.start) >= t).sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999'));
  else if (filter === 'past') list = list.filter((p) => p.start && (p.end || p.start) < t).sort((a, b) => b.start.localeCompare(a.start));
  else list = [...list].sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  return (
    <div>
      <div class="row"><h1 class="grow">Events</h1></div>
      <p class="mute small" style="margin:0 0 12px">{director ? 'Approved events you may be serving in.' : 'Every programme, from first idea to final report.'}</p>
      {full && <ChecklistUpgrade />}
      <Seg value={filter} onChange={openEventView} options={EVENT_VIEWS} />
      <div style="margin:10px 0"><input placeholder="Search events" value={q} onInput={(e) => setQ(e.target.value)} /></div>
      {!ok ? <p class="mute">Loading…</p> : !list.length ? (
        <Empty title={filter === 'upcoming' ? 'No upcoming events' : 'Nothing here'}>{full ? 'Tap + to add one, or plan the whole year in Year plan.' : ''}</Empty>
      ) : (
        <div class="stack">
          {list.map((p) => {
            const cp = full || leader ? checkpoint(p, privOf(p.id)) : null;
            return (
              <button class="card tap" onClick={() => go('programmes/' + p.id)}>
                <div class="row at">
                  <span class="grow"><span class="n">{p.name || 'Untitled event'}</span>
                    <span class="small mute">{range(p)} · {typeName(settings, p.typeId) || p.format}</span></span>
                  <YearBadge s={p.status} />
                </div>
                {cp && cp.all > 0 && !full && (<>
                  <Meter pc={cp.pc} />
                  <div class="tiny mute">Preparation {cp.pc}%</div>
                </>)}
                {cp && cp.all > 0 && full && (<>
                  <Meter pc={cp.pc} />
                  <div class="tiny mute">{cp.done} of {cp.all} checklist items{cp.late.length ? <span style="color:var(--bad);font-weight:600"> · {cp.late.reduce((a, x) => a + x.open, 0)} overdue</span> : cp.next ? ' · next: ' + cp.next.name + ' (' + rel(cp.next.due) + ')' : ''}</div>
                </>)}
              </button>
            );
          })}
        </div>
      )}
      {full && <button class="fab" aria-label="New event" onClick={() => setAdding(true)}><Icon n="plus" /></button>}
      {adding && <NewProgramme onClose={() => setAdding(false)} />}
    </div>
  );
}

export function NewProgramme({ onClose, start }) {
  const { settings } = useApp();
  const [f, setF] = useState({ name: '', typeId: settings.types[0] ? settings.types[0].id : '', format: settings.types[0] ? settings.types[0].format : 'Online', start: start || '', end: '', status: 'idea', theme: '' });
  const up = (v) => setF({ ...f, ...v });
  const create = () => {
    if (!clean(f.name)) { toast('Give the event a name.', true); return; }
    if (f.start && f.end && f.end < f.start) { toast('The event ends before it starts. Check the dates.', true); return; }
    const id = createProgramme(settings, { ...f, end: f.end || f.start });
    onClose();
    go('programmes/' + id);
  };
  return (
    <Sheet title="New event" onClose={onClose}>
      <Text label="Name" value={f.name} autoFocus onSave={(v) => up({ name: v })} placeholder="e.g. Barracks 2027" />
      <Select label="Type" value={f.typeId} onSave={(v) => { const t = settings.types.find((x) => x.id === v); up({ typeId: v, format: t ? t.format : f.format }); }} options={settings.types.map((t) => [t.id, t.name])} />
      <div class="g2">
        <Select label="Format" value={f.format} onSave={(v) => up({ format: v })} options={settings.formats} />
        <Select label="Status" value={f.status} onSave={(v) => up({ status: v })} options={YEAR_STATUS} />
      </div>
      <div class="g2">
        <Text label="Starts" type="date" value={f.start} onSave={(v) => up({ start: v, end: f.end && f.end >= v ? f.end : v })} />
        <Text label="Ends" type="date" value={f.end || f.start} onSave={(v) => up({ end: v })} />
      </div>
      <Text label="Theme (optional)" value={f.theme} onSave={(v) => up({ theme: v })} />
      <p class="small mute">The checklist is built from the type's template. Venue items are left out for online events.</p>
      <button class="btn pri block" onClick={create}>Create event</button>
    </Sheet>
  );
}

/* ---------------- detail ---------------- */
/* Setman follows an event through these pages only: the checklist, tasks, day log, attendance and review stay with Operations. */
const SETMAN_TABS = ['details', 'live', 'run', 'report'];

const STAGES = {
  before: [['details', 'Details'], ['checklist', 'Checklist'], ['tasks', 'Tasks'], ['briefings', 'Briefings']],
  during: [['live', 'Live'], ['run', 'Plan'], ['series', 'Series days'], ['days', 'Day log'], ['attendance', 'Attendance'], ['issues', 'Issues']],
  after: [['review', 'Review'], ['finance', 'Finance'], ['report', 'Report']]
};

/** True until the newest copy has arrived once for this record, for 8 seconds at most. */
function useFirstWait(id, isLatest) {
  const [done, setDone] = useState('');
  useEffect(() => {
    if (isLatest || !navigator.onLine) { setDone(id); return; } // once shown, it stays: someone may be typing
    const h = setTimeout(() => setDone(id), 8000);
    return () => clearTimeout(h);
  }, [id, isLatest]);
  return !isLatest && done !== id;
}

export function ProgrammeDetail({ id, q }) {
  const app = useApp();
  const { full, leader, settings } = app;
  const [prog, ok] = useDoc(P.prog(id));
  const [priv, , privSure, isLatest] = useDoc(full || leader ? P.priv(id) : null);
  const isWaiting = useFirstWait(id, isLatest);
  const [tasks] = useCol(full || leader ? 'tasks' : null, [['programmeId', '==', id]]);
  const [notes] = useCol(full || leader ? P.notes(id) : null);
  if (!ok) return <p class="mute">Loading…</p>;
  if (!prog) return <Empty title="Event not found">It may have been deleted, or it isn't shared with you yet.<div class="btns"><a class="btn" href="#/programmes">Back to events</a></div></Empty>;
  if (!full && !leader) return <DirectorEvent prog={{ id, ...prog }} />;

  /* The checklist, Day log and issues are not on this phone yet. Showing them as empty would let a tap overwrite the real ones. */
  if (!priv && !privSure) return <Empty title="Getting this event…">Its checklist and records are not on this phone yet. This needs a connection the first time.<div class="btns" style="justify-content:center"><a class="btn" href="#/programmes">Back to events</a></div></Empty>;

  /* A tap on an old copy would undo what the other owner has done since, so on weak data the newest one is waited for. */
  const isJustMade = Date.now() - (prog.createdAt || 0) < 60e3;
  if (full && isWaiting && navigator.onLine && !isJustMade) return <p class="mute">Getting the latest…</p>;

  const type = settings.types.find((t) => t.id === prog.typeId);
  /* Series days now live in the Plan. The old tab only appears while an older series list has not been moved over yet. */
  const oldSeries = full && !!(priv && priv.series && priv.series.length > 0) && !prog.seriesMerged;
  const t0 = today();
  const onDay = !!prog.start && t0 >= prog.start && t0 <= (prog.end || prog.start);
  const stage = q.s || (onDay ? 'during' : 'before');
  const tabs = STAGES[stage].filter(([k]) => k !== 'series' || oldSeries).filter(([k]) => full || SETMAN_TABS.includes(k));
  const tab = tabs.some(([k]) => k === q.t) ? q.t : tabs[0][0];
  const nav = (s, t) => go(`programmes/${id}?s=${s}&t=${t || STAGES[s][0][0]}`);
  const p = { id, ...prog };
  const pv = priv || { checklist: [], briefings: {}, days: [], attendance: [], issues: [], review: {}, venue: {}, series: [] };
  const props = { prog: p, priv: pv, tasks, notes, readOnly: !full };
  return (
    <div>
      <div class="row noprint" style="margin-bottom:10px">
        <a class="lnk" href="#/programmes">← Events</a><span class="sp" />
        <YearBadge s={prog.status} />
      </div>
      <Hero prog={p} priv={pv} onLive={full && !(stage === 'during' && tab === 'live') ? () => nav('during', 'live') : null} />
      <div class="stickyhead noprint">
        <Seg className="stage" value={stage} onChange={(s) => nav(s)} options={[['before', 'Before'], ['during', 'During'], ['after', 'After']]} />
        <Tabs value={tab} onChange={(t) => nav(stage, t)} options={tabs} />
      </div>
      {full && !isLatest && !isJustMade && <div class="note noprint">This may not be the latest. If someone else is working on this event too, wait for a connection before you change anything.</div>}
      {tab === 'details' && <Details {...props} />}
      {tab === 'checklist' && <Checklist {...props} />}
      {tab === 'tasks' && <ProgTasks {...props} />}
      {tab === 'briefings' && <Briefings {...props} />}
      {tab === 'live' && <Live {...props} />}
      {tab === 'run' && <RunSheet {...props} />}
      {tab === 'series' && <SeriesTracker {...props} />}
      {tab === 'days' && <DayLog {...props} />}
      {tab === 'attendance' && <Attendance {...props} />}
      {tab === 'issues' && <Issues {...props} />}
      {tab === 'review' && <Review {...props} />}
      {tab === 'finance' && <Finance {...props} />}
      {tab === 'report' && <Report {...props} />}
    </div>
  );
}

/* ---------------- header with countdown ---------------- */
function Hero({ prog, priv, onLive }) {
  const { settings, full } = useApp();
  const t = today();
  const toStart = prog.start ? daysBetween(t, prog.start) : null;
  const toEnd = prog.end || prog.start ? daysBetween(t, prog.end || prog.start) : null;
  const length = prog.start ? (daysBetween(prog.start, prog.end || prog.start) || 0) + 1 : 1;
  let big = '-', unit = 'no date yet', on = false;
  if (toStart != null) {
    if (toStart > 0) { big = String(toStart); unit = toStart === 1 ? 'day to go' : 'days to go'; }
    else if (toEnd >= 0) { on = true; big = length > 1 ? 'Day ' + (1 - toStart) : 'Today'; unit = length > 1 ? 'of ' + length : 'happening now'; }
    else { big = String(-toEnd); unit = -toEnd === 1 ? 'day since it ended' : 'days since it ended'; }
  }
  const cp = full ? checkpoint(prog, priv) : null;
  return (
    <div class={'hero' + (on ? ' on' : '')}>
      <div class="kick">{[typeName(settings, prog.typeId) || 'Event', prog.format].filter(Boolean).join(' · ')}</div>
      <h1>{prog.name || 'Untitled event'}</h1>
      <div class="dates">{range(prog) || 'Dates not set'}{prog.theme ? ' · ' + prog.theme : ''}</div>
      <div class="hero-row">
        <div class="cd"><b>{big}</b><span>{unit}</span></div>
        {cp && cp.all > 0 && (
          <div class="ring" style={{ '--p': cp.pc }}><span>{cp.pc}%</span></div>
        )}
      </div>
      {cp && cp.all > 0 && <div class="hero-note">{cp.done} of {cp.all} checklist items done{cp.late.length ? ' · ' + plural(cp.late.reduce((a, x) => a + x.open, 0), 'item') + ' late' : ''}</div>}
      {on && onLive && <button class="btn gold block" style="margin-top:12px" onClick={onLive}>Open Live mode</button>}
    </div>
  );
}

/* ---------------- Before: details ---------------- */
function Details({ prog, priv, tasks, readOnly }) {
  const { settings, isOwner } = useApp();
  const [dup, setDup] = useState(false);
  const [swap, setSwap] = useState(null);
  const [formatKey, setFormatKey] = useState(0);
  const s = (v) => saveProg(prog.id, v);
  const physical = prog.format !== 'Online';
  const [endKey, setEndKey] = useState(0);
  const [startKey, setStartKey] = useState(0);
  const [newStart, setNewStart] = useState('');
  const own = tasks.filter((t) => t.programmeId === prog.id);
  const move = (v) => { moveProgramme(prog, own, v); toast('Event moved to ' + fmtShort(v) + '.'); };
  /* one day: it simply moves. Several days: a new first day can mean moving it all, or only a longer or shorter event. */
  const setStart = (v) => {
    if (!v || v === prog.start) return;
    if (!prog.start) { s({ start: v, ...(!prog.end || prog.end < v ? { end: v } : {}) }); return; }
    if (!prog.end || prog.end <= prog.start) { move(v); return; }
    setNewStart(v);
  };
  const setEnd = (v) => {
    if (!v || !prog.start || v >= prog.start) { s({ end: v }); return; }
    toast('The end cannot be before the start.', true);
    setEndKey(endKey + 1); // shows the saved date again
  };

  /* A new format can mean a different checklist: ask before changing it. */
  const changeFormat = (format) => {
    const type = settings.types.find((t) => t.id === prog.typeId);
    const current = priv.checklist || [];
    if (!type || !current.length) return s({ format });
    const next = switchChecklist(current, type, format);
    if (sameItems(next.checklist, current)) return s({ format });
    setSwap({ format, ...next });
  };
  if (readOnly) {
    return (
      <div class="card">
        <dl class="kv">
          <dt>Theme</dt><dd>{prog.theme || '-'}</dd>
          <dt>Lead</dt><dd>{prog.lead || '-'}</dd>
          <dt>Objective</dt><dd>{prog.objective || '-'}</dd>
          {physical && <><dt>Venue</dt><dd>{[prog.venueName, prog.venueLoc].filter(Boolean).join(', ') || '-'}</dd></>}
          {physical && prog.callTime && <><dt>Team call time</dt><dd>{prog.callTime}</dd></>}
          <dt>Expected</dt><dd>{prog.expected || '-'}</dd>
        </dl>
      </div>
    );
  }
  return (
    <div>
      <div class="month" style="margin-top:4px">Basics</div>
      <Text label="Event name" className="title-in" value={prog.name} onSave={(v) => { s({ name: v }); if (clean(v)) updateEventTasks(own, { programmeName: v }); }} />
      <div class="g2">
        <Text key={startKey} label="Starts" type="date" value={prog.start} onSave={setStart} />
        <Text key={endKey} label="Ends" type="date" value={prog.end || prog.start} onSave={setEnd} />
      </div>
      <div class="g2">
        <Select label="Status" value={prog.status} onSave={(v) => s({ status: v })} options={YEAR_STATUS} />
        <Select key={formatKey} label="Format" value={prog.format} onSave={changeFormat} options={settings.formats} />
      </div>
      <p class="tiny mute" style="margin:-4px 0 10px">Approved or later: directors see this event, and everyone gets its phone alerts (the evening before, and before it starts).</p>
      <Select label="Type" value={prog.typeId} onSave={(v) => s({ typeId: v })} options={[['', 'No type'], ...settings.types.map((t) => [t.id, t.name])]} />
      <Text label="Theme" value={prog.theme} onSave={(v) => s({ theme: v })} />
      <div class="month">People and goals</div>
      <Text label="Programme lead" value={prog.lead} onSave={(v) => s({ lead: v })} placeholder="Usually from Programmes" />
      <Text label="Objective: what success looks like" multiline value={prog.objective} onSave={(v) => s({ objective: v })} />
      <Text label="Expected attendance" inputMode="numeric" value={prog.expected} onSave={(v) => s({ expected: v })} />
      {physical && <div class="month">Venue and timing</div>}
      {physical && (
        <div class="g2">
          <Text label="Venue" value={prog.venueName} onSave={(v) => s({ venueName: v })} />
          <Text label="Location" value={prog.venueLoc} onSave={(v) => s({ venueLoc: v })} />
        </div>
      )}
      {physical && (
        <Text label="Team call time (when the team should arrive)" type="time" value={prog.callTime} onSave={(v) => s({ callTime: v })} />
      )}
      {physical && <VenueDetails prog={prog} priv={priv} />}
      <div class="month">Private</div>
      <Text label="Private notes (only owners see these)" multiline value={priv.notes} onSave={(v) => savePriv(prog.id, { notes: v })} />
      <div class="note">Directors see this event's name, dates, venue, theme and run order once its status is Approved or later. They never see notes, finance or the review.</div>
      <div class="btns">
        <button class="btn" onClick={() => setDup(true)}><Icon n="copy" />Duplicate</button>
        <button class="btn" onClick={() => download(slug(prog.name) + '.json', 'application/json', JSON.stringify({ kind: 'driven-command-programme', prog, priv, tasks }, null, 1))}><Icon n="download" />Export</button>
        {isOwner && <Confirm onYes={() => deleteProgramme(prog.id, tasks).then(() => { go('programmes'); toast('Event deleted'); }).catch(() => toast('Connect to the internet first, then delete.', true))} confirmText="Tap again: delete event and its tasks (its prayer sessions stay on the rota)">Delete</Confirm>}
      </div>
      {newStart && (
        <StartSheet prog={prog} start={newStart} onMove={() => move(newStart)}
          onKeep={() => { s({ start: newStart }); updateEventTasks(own, { programmeDate: newStart }); }}
          onClose={() => { setNewStart(''); setStartKey(startKey + 1); }} />
      )}
      {dup && <DuplicateSheet prog={prog} priv={priv} onClose={() => setDup(false)} />}
      {swap && (
        <FormatSwitchSheet
          prog={prog}
          priv={priv}
          swap={swap}
          onClose={() => { setSwap(null); setFormatKey(formatKey + 1); }}
        />
      )}
    </div>
  );
}

const countItems = (checklist) => (checklist || []).reduce((n, ph) => n + ph.items.length, 0);

/** Asked when an event's format changes: switch to that format's checklist, or keep the current one. */
function FormatSwitchSheet({ prog, priv, swap, onClose }) {
  const { format, checklist, lost } = swap;
  const ticked = checklist.reduce((n, ph) => n + ph.items.filter((i) => i.d).length, 0);
  const keep = () => { saveProg(prog.id, { format }); toast('Format changed; checklist kept'); onClose(); };
  const change = () => {
    saveProg(prog.id, { format });
    savePriv(prog.id, { checklist });
    toast('Format and checklist changed');
    onClose();
  };
  return (
    <Sheet title={'Switch to the ' + format + ' checklist?'} onClose={onClose}>
      <p class="small">
        This event becomes <b>{format}</b>. Its checklist would go from {plural(countItems(priv.checklist), 'item')} to {plural(countItems(checklist), 'item')}.
      </p>
      <ul class="small mute" style="margin:8px 0 12px;padding-left:18px">
        <li>{ticked ? plural(ticked, 'ticked item') + ' in both lists stay ticked.' : 'Items in both lists keep their ticks.'}</li>
        <li>Items your team added by hand stay.</li>
      </ul>
      {lost.length > 0 && (
        <div class="note warn" style="margin-bottom:12px">
          These ticked items are not part of the {format} list and would be removed:
          <ul style="margin:6px 0 0;padding-left:18px">{lost.map((t) => <li>{t}</li>)}</ul>
        </div>
      )}
      <button class="btn pri block" onClick={change}>Switch checklist</button>
      <button class="btn block" style="margin-top:8px" onClick={keep}>Change format, keep this checklist</button>
      <button class="lnk" style="margin-top:10px" onClick={onClose}>Cancel</button>
    </Sheet>
  );
}

/** Asked when an event of several days gets a new first day. */
function StartSheet({ prog, start, onMove, onKeep, onClose }) {
  const days = daysBetween(prog.start, start);
  const choose = (action) => { action(); onClose(); };
  return (
    <Sheet title={'Start on ' + fmtShort(start) + '?'} onClose={onClose}>
      <button class="btn pri block" onClick={() => choose(onMove)}>Move the whole event</button>
      <p class="small mute" style="margin:6px 0 16px">It would run {range({ start, end: addDays(prog.end, days) })}. Leaders, day titles and special days move with it. Prayer sessions on the rota keep their own dates.</p>
      {start <= prog.end && (<>
        <button class="btn block" onClick={() => choose(onKeep)}>Only change the first day</button>
        <p class="small mute" style="margin:6px 0 0">It would run {range({ start, end: prog.end })}. Nothing else moves.</p>
      </>)}
    </Sheet>
  );
}

function DuplicateSheet({ prog, priv, onClose }) {
  const { settings } = useApp();
  const [start, setStart] = useState('');
  const [name, setName] = useState(prog.name + ' (copy)');
  return (
    <Sheet title="Duplicate event" onClose={onClose}>
      <p class="small mute">Copies the details, run order and checklist (all unticked). Tasks, logs, attendance, review and finance are not copied.</p>
      <Text label="New name" value={name} onSave={setName} />
      <Text label="New start date" type="date" value={start} onSave={setStart} />
      <button class="btn pri block" onClick={() => {
        const shift = start && prog.start ? Math.round((new Date(start) - new Date(prog.start)) / 864e5) : 0;
        const id = duplicateProgramme(settings, prog, priv, shift, { name });
        onClose(); go('programmes/' + id);
      }}>Duplicate</button>
    </Sheet>
  );
}

function VenueDetails({ prog, priv }) {
  const v = priv.venue || {};
  const s = (k) => (x) => savePriv(prog.id, { ['venue.' + k]: x });
  return (
    <details class="card flat" style="margin:4px 0 14px">
      <summary class="b6" style="cursor:pointer">Venue details</summary>
      <div style="margin-top:12px">
        <Text label="Venue contact (name and phone)" value={v.contact} onSave={s('contact')} />
        <Text label="Confirmed in writing on" type="date" value={v.confirmed} onSave={s('confirmed')} />
        <Text label="Accommodation" multiline value={v.acc} onSave={s('acc')} />
        <Text label="Backup venue and plan" multiline value={v.backup} onSave={s('backup')} />
        <div class="g2">
          <Text label="Setup finished at" type="time" value={v.setupDone} onSave={s('setupDone')} />
          <Text label="First session planned" type="time" value={v.firstSession} onSave={s('firstSession')} />
        </div>
        <Text label="Setup and cleaning notes" multiline value={v.setup} onSave={s('setup')} />
        <Text label="What we would do differently" multiline value={v.lessons} onSave={s('lessons')} />
      </div>
    </details>
  );
}

/* ---------------- Before: checklist ---------------- */
function Checklist({ prog, priv, readOnly, tasks = [] }) {
  const { settings } = useApp();
  const [edit, setEdit] = useState(false);
  const [toTask, setToTask] = useState(null);
  const cl = priv.checklist || [];
  const save = (c) => savePriv(prog.id, { checklist: c });
  const tick = (pi, ii) => save(cl.map((ph, i) => (i !== pi ? ph : { ...ph, items: ph.items.map((it, j) => (j === ii ? { ...it, d: !it.d } : it)) })));
  const t = today();
  const cp = checkpoint(prog, priv);
  if (!cl.length && readOnly) return <Empty title="No checklist" />;
  return (
    <div>
      {cp && cp.all > 0 && (
        <div class="card gold">
          <div class="row"><b class="grow">{cp.done} of {cp.all} done</b><span class="b6">{cp.pc}%</span></div>
          <Meter pc={cp.pc} />
          <div class="small mute">{!prog.start ? 'Set a start date to see due dates.' : cp.late.length ? `${cp.late.length} phase${cp.late.length > 1 ? 's' : ''} past due with open items.` : cp.next ? `Next checkpoint: ${cp.next.name}, ${rel(cp.next.due)}.` : 'All checkpoints complete.'}</div>
        </div>
      )}
      {!readOnly && <div class="btns"><button class="btn sm" onClick={() => setEdit(!edit)}><Icon n="edit" />{edit ? 'Done editing' : 'Edit checklist'}</button></div>}
      {cl.map((ph, pi) => {
        const due = phaseDue(prog, ph);
        const open = ph.items.filter((i) => !i.d).length;
        const late = due && due < t && open > 0;
        return (
          <div>
            <div class="sec">
              {edit ? <Text value={ph.name} style="font-weight:600" onSave={(v) => save(arr.set(cl, pi, { name: v }))} /> : <h2 style="font-size:1.05rem">{ph.name}</h2>}
              <span class="sp" />
              {!edit && due && <span class={'badge ' + (late ? 'bad' : open ? '' : 'good')}>{open ? (late ? 'Late · ' : '') + fmtShort(due) : 'Done'}</span>}
              {edit && <RowTools i={pi} n={cl.length} onMove={(i, d) => save(arr.move(cl, i, d))} onDel={(i) => save(arr.del(cl, i))} />}
            </div>
            {edit && (
              <div class="g2">
                <label class="f">Days from {ph.anchor === 'end' ? 'end' : 'start'} (minus = before)<Text type="number" value={ph.offset} onSave={(v) => save(arr.set(cl, pi, { offset: +v || 0 }))} /></label>
                <label class="f">Counted from<select value={ph.anchor} onChange={(e) => save(arr.set(cl, pi, { anchor: e.target.value }))}><option value="start">Start date</option><option value="end">End date</option></select></label>
              </div>
            )}
            <div class="card" style="padding:4px 14px">
              {ph.items.map((it, ii) => (
                <div class={'ck' + (it.d ? ' done' : '')}>
                  <input type="checkbox" checked={it.d} disabled={readOnly} onChange={() => tick(pi, ii)} aria-label={it.t} />
                  {edit ? <Text className="txt" value={it.t} style="min-height:38px;padding:6px 8px" onSave={(v) => save(cl.map((p2, i) => (i !== pi ? p2 : { ...p2, items: arr.set(p2.items, ii, { t: v }) })))} />
                    : <span class="txt">{it.t}{it.taskId && (() => { const tk = tasks.find((y) => y.id === it.taskId); const bad = tk && tk.flag && tk.flag.open && tk.status !== 'done'; return <span class={'badge' + (bad ? ' bad' : tk && tk.status === 'done' ? ' good' : '')} style="margin-left:6px">{!tk ? 'Task' : tk.status === 'done' ? 'Task done' : bad ? 'Task: problem' : 'Task · ' + (tk.assigneeName || teamName(settings, tk.teamId) || 'open')}</span>; })()}</span>}
                  {edit ? <button class="icon" aria-label="Remove item" onClick={() => save(cl.map((p2, i) => (i !== pi ? p2 : { ...p2, items: arr.del(p2.items, ii) })))}><Icon n="trash" /></button>
                    : !readOnly && !it.d && !it.taskId && <button class="icon" aria-label="Turn into a task" title="Turn into a task" onClick={() => setToTask({ pi, ii, it, due })}><Icon n="user" /></button>}
                </div>
              ))}
              {edit && <button class="lnk" onClick={() => save(cl.map((p2, i) => (i !== pi ? p2 : { ...p2, items: [...p2.items, { id: uid(), t: 'New item', d: false }] })))}>+ Add item</button>}
            </div>
          </div>
        );
      })}
      {edit && <div class="btns"><button class="btn" onClick={() => save([...cl, { id: uid(), name: 'New phase', offset: 0, anchor: 'start', items: [] }])}>+ Add phase</button></div>}
      {!readOnly && !edit && <p class="tiny mute">Tap the person icon on any item to turn it into a task with an owner and deadline.</p>}
      {toTask && (
        <ChecklistToTask prog={prog} item={toTask} onClose={() => setToTask(null)} onDone={(taskId) => {
          save(cl.map((p2, i) => (i !== toTask.pi ? p2 : { ...p2, items: arr.set(p2.items, toTask.ii, { taskId }) })));
          setToTask(null);
        }} />
      )}
    </div>
  );
}

function ChecklistToTask({ prog, item, onClose, onDone }) {
  const { settings, email } = useApp();
  const [teamId, setTeam] = useState('');
  const [deadline, setDeadline] = useState(item.due || '');
  return (
    <Sheet title="Make this a task" onClose={onClose}>
      <p><b>{item.it.t}</b></p>
      <Select label="Team" value={teamId} onSave={setTeam} options={[['', 'Choose a team'], ...settings.teams.map((t) => [t.id, t.name])]} />
      <Text label="Deadline" type="date" value={deadline} onSave={setDeadline} />
      <p class="small mute">The task goes to the team's director. You can pick a specific person and send the WhatsApp message from the Tasks tab.</p>
      <button class="btn pri block" onClick={() => {
        const team = settings.teams.find((t) => t.id === teamId);
        const id = addTask({ title: item.it.t, programmeId: prog.id, programmeName: prog.name, programmeDate: prog.start, teamId, deadline, source: item.it.id, createdBy: email,
          assigneeEmail: (teamLead(team) || {}).email || '', assigneeName: (teamLead(team) || {}).name || '' });
        toast('Task created'); onDone(id);
      }}>Create task</button>
    </Sheet>
  );
}

/* ---------------- Before: tasks ---------------- */
function ProgTasks({ prog, tasks, readOnly }) {
  const { settings, members } = useApp();
  const [open, setOpen] = useState(null);
  const [by, setBy] = useState('team');
  const list = [...tasks].sort(taskSort);
  const groups = {};
  list.forEach((t) => {
    const k = by === 'team' ? teamName(settings, t.teamId) || 'No team' : t.assigneeName || teamName(settings, t.teamId) || 'Unassigned';
    (groups[k] = groups[k] || []).push(t);
  });
  const done = tasks.filter((t) => t.status === 'done').length;
  return (
    <div>
      <div class="stats">
        <div class="stat"><b>{tasks.length}</b><span>Tasks</span></div>
        <div class="stat"><b>{done}</b><span>Done</span></div>
        <div class={'stat' + (tasks.some((t) => t.flag && t.flag.open) ? ' bad' : '')}><b>{tasks.filter((t) => t.flag && t.flag.open).length}</b><span>Problems flagged</span></div>
        <div class="stat"><b>{tasks.filter((t) => t.deadline && t.deadline < today() && t.status !== 'done').length}</b><span>Overdue</span></div>
      </div>
      <Seg value={by} onChange={setBy} options={[['team', 'By team'], ['person', 'By person']]} />
      {!list.length && <div style="margin-top:12px"><Empty title="No tasks yet">{readOnly ? '' : 'Add tasks here, or turn checklist items into tasks.'}</Empty></div>}
      {Object.entries(groups).map(([k, ts]) => {
        const first = ts[0];
        const person = by === 'person' ? { name: k, phone: (members.find((m) => m.email === first.assigneeEmail) || {}).phone || (teamLead(settings.teams.find((t) => t.id === first.teamId)) || {}).phone } : null;
        return (
          <div>
            <div class="sec"><h2 style="font-size:1.02rem">{k}</h2><span class="count">{ts.filter((t) => t.status !== 'done').length} open</span><span class="sp" />
              {person && !readOnly && ts.some((t) => t.status !== 'done') && <button class="btn sm wa" onClick={() => sendBundle(person, ts.filter((t) => t.status !== 'done'))}><Icon n="wa" />Send all</button>}
            </div>
            <TaskList tasks={ts} showEvent={false} onOpen={readOnly ? () => {} : setOpen} />
          </div>
        );
      })}
      {!readOnly && <button class="fab" aria-label="New task" onClick={() => setOpen('new')}><Icon n="plus" /></button>}
      {open && <TaskSheet task={open === 'new' ? null : tasks.find((t) => t.id === open.id) || open} programmes={[prog]} defaults={{ programmeId: prog.id, programmeName: prog.name, programmeDate: prog.start }} onClose={() => setOpen(null)} />}
    </div>
  );
}

/* ---------------- Before: briefings ---------------- */
function Briefings({ prog, priv, tasks }) {
  const { settings } = useApp();
  const br = priv.briefings || {};
  const involved = new Set(tasks.map((t) => t.teamId).filter(Boolean));
  const [all, setAll] = useState(false);
  const teams = settings.teams.filter((t) => all || involved.has(t.id) || br[t.id]);
  const s = (id, v) => savePriv(prog.id, { ['briefings.' + id]: { ...(br[id] || {}), ...v } });
  const doneN = teams.filter((t) => br[t.id] && br[t.id].done).length;
  return (
    <div>
      <p class="small mute">Brief every team early: what's expected, by when, and what they need from you. {teams.length ? `${doneN} of ${teams.length} briefed.` : ''}</p>
      <div class="chips"><button class={'chip' + (!all ? ' on' : '')} onClick={() => setAll(false)}>Teams with tasks</button><button class={'chip' + (all ? ' on' : '')} onClick={() => setAll(true)}>All teams</button></div>
      {!teams.length && <Empty title="No teams involved yet">Give teams tasks first, or show all teams.</Empty>}
      {teams.map((t) => {
        const b = br[t.id] || {};
        return (
          <details class="card" open={false}>
            <summary class="row" style="cursor:pointer;list-style:none">
              <input type="checkbox" checked={!!b.done} onClick={(e) => e.stopPropagation()} onChange={() => s(t.id, { done: !b.done, date: b.date || today() })} aria-label={'Briefed ' + t.name} />
              <span class="grow"><b>{t.name}</b><div class="small mute">{b.done ? 'Briefed' + (b.date ? ' ' + fmtShort(b.date) : '') : 'Not briefed yet'}{b.needs ? ' · needs noted' : ''}</div></span>
              <Icon n="chev" />
            </summary>
            <div style="margin-top:12px">
              <div class="g2">
                <Text label="Briefed on" type="date" value={b.date} onSave={(v) => s(t.id, { date: v })} />
                <Text label="Briefed by" value={b.by} onSave={(v) => s(t.id, { by: v })} />
              </div>
              <Text label="What they need from operations" multiline value={b.needs} onSave={(v) => s(t.id, { needs: v })} />
            </div>
          </details>
        );
      })}
    </div>
  );
}
