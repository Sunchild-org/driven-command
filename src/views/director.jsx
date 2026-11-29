import { useEffect, useState } from 'preact/hooks';
import { useApp, Icon, Text, Sheet, Empty, Sec, StatusBadge, Select, toast } from '../ui.jsx';
import { useCol } from '../lib/hooks.js';
import { markTask, flagTask, noteTask, seeTask, saveSession } from '../lib/model.js';
import { range, today, fmtShort, fmtDay, rel, span, hm, lower, clean, addDays, toMin as toMinutes } from '../lib/util.js';
import { taskSort, teamName } from './tasks.jsx';
import { TeamNoteForm } from './after.jsx';
import { typeName } from './programmes.jsx';
import { DayPlans, ReadItems, isMeIn } from './during.jsx';
import { isMulti, planFor, eventDates as eventDatesOf } from '../lib/plan.js';

/** Tasks for this director: assigned to them, or to one of their teams. */
export function useMyTasks() {
  const { email, myTeams } = useApp();
  const [mine] = useCol('tasks', [['assigneeEmail', '==', email]]);
  const [team] = useCol(myTeams.length ? 'tasks' : null, [['teamId', 'in', myTeams.slice(0, 10)]]);
  const map = new Map();
  [...mine, ...team].forEach((t) => map.set(t.id, t));
  return [...map.values()];
}

/** Prayer sessions where this person is a lead. */
export function useMyPrayer() {
  const { email, name } = useApp();
  const [sessions] = useCol('prayers', [['date', '>=', today()]]);
  const n = lower(name);
  const first = n.split(' ')[0];
  return sessions.filter((s) => (s.leads || []).some((l) => (l.email && lower(l.email) === email) || (n && lower(l.name) === n)))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    .map((s) => ({ ...s, mine: (s.leads || []).filter((l) => (l.email && lower(l.email) === email) || (n && lower(l.name) === n)) }));
}

export function MyTasks() {
  const app = useApp();
  const { name, settings, techLead, email: myEmail } = app;
  const tasks = useMyTasks();
  const [myUnav] = useCol('unavailable', [['email', '==', myEmail]]);
  const prayers = useMyPrayer();
  const [events] = useCol('programmes', [['published', '==', true]]);
  const [open, setOpen] = useState(null);
  const [showDone, setShowDone] = useState(false);
  const t = today();
  // mark new tasks as seen shortly after they're shown
  useEffect(() => {
    const fresh = tasks.filter((x) => x.status !== 'done' && (x.createdAt || 0) > (x.seenAt || 0));
    if (!fresh.length) return;
    const h = setTimeout(() => fresh.forEach((x) => seeTask(x.id, app.email)), 2500);
    return () => clearTimeout(h);
  }, [tasks.map((x) => x.id + (x.seenAt || 0)).join()]);
  const live = tasks.filter((x) => x.status !== 'done').sort(taskSort);
  const done = tasks.filter((x) => x.status === 'done');
  const doneRecent = done.filter((x) => (x.updatedAt || 0) > Date.now() - 3 * 864e5);
  const happening = events.filter((e) => e.start && e.start <= t && (e.end || e.start) >= t);
  const overdue = live.filter((x) => x.deadline && x.deadline < t);
  const next = events.filter((e) => (e.end || e.start) >= t).sort((a, b) => (a.start || '').localeCompare(b.start || '')).slice(0, 3);
  return (
    <div>
      <h1 class="greet">Hello, {clean(name).split(' ')[0]}<small>{live.length ? `You have ${live.length} open task${live.length > 1 ? 's' : ''}${overdue.length ? `, ${overdue.length} overdue` : ''}.` : "You're all caught up."}</small></h1>

      <div class="strip" style="grid-template-columns:repeat(3,1fr)">
        <div class="hot"><b>{live.length}</b><span>Open</span></div>
        <div class={overdue.length ? 'bad' : ''}><b>{overdue.length}</b><span>Overdue</span></div>
        <div><b>{doneRecent.length}</b><span>Done 3d</span></div>
      </div>

      {happening.map((e) => <HappeningCard e={e} me={name} />)}

      {prayers.length > 0 && (<>
        <Sec title="Your prayer slots"><a class="lnk" href="#/rhythms">Can't make a date?</a></Sec>
        <div class="list">
          {prayers.slice(0, 5).map((s) => (
            <div class="li static">
              <span class="datebox"><b>{+s.date.slice(8)}</b><span>{fmtShort(s.date).split(' ')[1]}</span></span>
              <span class="grow"><span class="t">{s.title}</span>
                <div class="s">{s.mine.map((l) => span(l.start || s.start, l.end || s.end)).join(', ')} · {rel(s.date)}{s.host ? ' · host: ' + s.host : ''}</div></span>
              {myUnav.some((u) => u.date === s.date) && <span class="badge bad">You're unavailable</span>}
            </div>
          ))}
        </div>
      </>)}

      {techLead && <HostDuty />}

      <Sec title="Open tasks" count={live.length} />
      {!live.length ? <Empty title="Nothing open">New tasks from Operations will appear here, and you'll get a WhatsApp message too.</Empty> : (
        <div class="stack">{live.map((x) => <MyTaskCard t={x} settings={settings} onOpen={(mode) => setOpen({ id: x.id, mode })} />)}</div>
      )}
      {done.length > 0 && (
        <div style="margin-top:12px">
          <button class="lnk" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'} {done.length} done</button>
          {showDone && <div class="stack" style="margin-top:8px">{done.map((x) => <MyTaskCard t={x} settings={settings} onOpen={(mode) => setOpen({ id: x.id, mode })} />)}</div>}
        </div>
      )}

      {next.length > 0 && (<>
        <Sec title="Coming up" />
        <div class="list">{next.map((e) => (
          <a class="li" href={'#/programmes/' + e.id}><span class="grow"><span class="t">{e.name}</span><div class="s">{range(e)} · {rel(e.start)}</div></span><span class="chev"><Icon n="chev" /></span></a>
        ))}</div>
      </>)}
      {open && <MyTaskSheet t={tasks.find((x) => x.id === open.id) || open} mode={open.mode} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** A task as a director sees it: what, when, and two big buttons to finish it or flag a problem. */
function MyTaskCard({ t, settings, onOpen }) {
  const { email } = useApp();
  const over = t.deadline && t.deadline < today() && t.status !== 'done';
  const fresh = t.status !== 'done' && (t.createdAt || 0) > (t.seenAt || 0);
  const flagged = t.flag && t.flag.open;
  const done = () => {
    markTask(t.id, 'done', email);
    if (flagged) flagTask(t.id, '', email);
    toast('Marked done. Thank you!');
  };
  return (
    <div class={'dcard' + (flagged ? ' alert' : over ? ' late' : '') + (t.status === 'done' ? ' fin' : '')}>
      <button class="dbody" onClick={() => onOpen('')}>
        <span class="row at">
          <span class="grow">
            <span class="dt">{t.title}</span>
            {fresh && <span class="badge gold" style="margin-left:6px">New</span>}
            <span class="small mute" style="display:block;margin-top:2px">{[t.programmeName, teamName(settings, t.teamId)].filter(Boolean).join(' · ')}</span>
          </span>
          <StatusBadge s={t.status} />
        </span>
        {t.deadline && <span class="small" style={'display:block;margin-top:8px;' + (over ? 'color:var(--bad);font-weight:600' : 'color:var(--mute)')}>Due {fmtDay(t.deadline)} ({rel(t.deadline)})</span>}
        {flagged && <span class="small" style="display:block;color:var(--bad);margin-top:4px">⚑ {t.flag.text}</span>}
      </button>
      {t.status !== 'done' && (
        <div class="dacts">
          <button class="big ok" onClick={done}><Icon n="check" />Mark done</button>
          <button class="big" onClick={() => onOpen('flag')}><Icon n="flag" />{flagged ? 'Update' : 'Flag a problem'}</button>
        </div>
      )}
    </div>
  );
}

function MyTaskSheet({ t, mode: startMode, onClose }) {
  const { email, settings } = useApp();
  const [flag, setFlag] = useState('');
  const [note, setNote] = useState('');
  const [mode, setMode] = useState(startMode || '');
  const set = (s) => { markTask(t.id, s, email); if (s === 'done' && t.flag && t.flag.open) flagTask(t.id, '', email); toast(s === 'done' ? 'Marked done. Thank you!' : 'Updated'); if (s === 'done') onClose(); };
  return (
    <Sheet title={t.title} onClose={onClose}>
      <dl class="kv">
        {t.programmeName && <><dt>Event</dt><dd>{t.programmeName}{t.programmeDate ? ' · ' + fmtShort(t.programmeDate) : ''}</dd></>}
        {t.teamId && <><dt>Team</dt><dd>{teamName(settings, t.teamId)}</dd></>}
        <dt>Due</dt><dd>{t.deadline ? fmtDay(t.deadline) + ' (' + rel(t.deadline) + ')' : 'No deadline'}</dd>
        <dt>Status</dt><dd><StatusBadge s={t.status} /></dd>
      </dl>
      {t.flag && t.flag.open && <div class="warn err"><b>Problem flagged:</b> {t.flag.text}<div class="tiny mute">Operations can see this.</div></div>}
      {(t.notes || []).length > 0 && <div class="note">{t.notes.map((n) => <div><b>{n.by}</b>: {n.text}</div>)}</div>}
      <div class="btns">
        {t.status !== 'done' && <button class="btn pri" onClick={() => set('done')}><Icon n="check" />Mark done</button>}
        {t.status === 'todo' && <button class="btn" onClick={() => set('doing')}>I've started</button>}
        {t.status === 'done' && <button class="btn" onClick={() => set('doing')}>Reopen</button>}
      </div>
      <div class="btns">
        <button class="btn" onClick={() => setMode(mode === 'flag' ? '' : 'flag')}><Icon n="flag" />{t.flag && t.flag.open ? 'Update problem' : 'Flag a problem'}</button>
        <button class="btn" onClick={() => setMode(mode === 'note' ? '' : 'note')}><Icon n="note" />Add a note</button>
      </div>
      {mode === 'flag' && (
        <div>
          <textarea rows="3" placeholder="What's in the way? What do you need?" value={flag} onInput={(e) => setFlag(e.target.value)} />
          <div class="btns">
            <button class="btn pri" onClick={() => { if (!clean(flag)) return; flagTask(t.id, clean(flag), email); markTask(t.id, 'blocked', email); toast('Problem sent to Operations'); setMode(''); setFlag(''); }}>Send to Operations</button>
            {t.flag && t.flag.open && <button class="btn" onClick={() => { flagTask(t.id, '', email); toast('Problem cleared'); setMode(''); }}>It's sorted now</button>}
          </div>
        </div>
      )}
      {mode === 'note' && (
        <div>
          <textarea rows="3" placeholder="An update for Operations" value={note} onInput={(e) => setNote(e.target.value)} />
          <button class="btn pri" style="margin-top:8px" onClick={() => { if (!clean(note)) return; noteTask(t, clean(note), email); toast('Note added'); setMode(''); setNote(''); }}>Add note</button>
        </div>
      )}
    </Sheet>
  );
}

/** Technical lead: set the host for upcoming sessions. */
function HostDuty() {
  const { email } = useApp();
  const [sessions] = useCol('prayers', [['date', '>=', today()]]);
  const [all, setAll] = useState(false);
  const week = sessions.filter((s) => s.date <= addDays(today(), 7)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  if (!week.length) return null;
  const need = week.filter((s) => !clean(s.host)).length;
  const soon = all ? week : week.slice(0, 3);
  return (<>
    <Sec title="Hosting this week" count={need ? need + ' need a host' : 'all covered'} />
    <div class="card" style="padding:4px 14px">
      {soon.map((s) => (
        <div class="row" style="padding:8px 0;border-top:1px solid var(--line)">
          <span style="width:92px;flex:none" class="small"><b>{fmtDay(s.date)}</b><div class="mute">{hm(s.start)}</div></span>
          <span class="grow"><Text value={s.host} placeholder="Host's name" onSave={(v) => saveSession(s.id, { host: clean(v), updatedBy: email })} /></span>
        </div>
      ))}
    </div>
    {week.length > 3 && <button class="btn sm block ghost" style="margin-top:6px" onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show all ' + week.length + ' days'}</button>}
    <p class="tiny mute">As Technical lead you can set hosts. Everything else on the rota is set by Operations.</p>
  </>);
}

/** What a director sees for an event: basics, run order, their tasks, their team note. */
export function DirectorEvent({ prog }) {
  const { settings, myTeams, name } = useApp();
  const tasks = useMyTasks().filter((t) => t.programmeId === prog.id);
  const [open, setOpen] = useState(null);
  const meet = prog.meet || {};
  const mineCount = (isMulti(prog) ? eventDatesOf(prog) : [prog.start]).reduce((n, d) => n + planFor(prog, null, d).items.filter((r) => isMeIn(r.who, name)).length, 0);
  const started = !!prog.start && (prog.end || prog.start) <= today(); // the team note opens on the last day
  return (
    <div>
      <a class="lnk" href="#/programmes">← Events</a>
      <h1 style="margin-top:6px">{prog.name}</h1>
      <div class="mute small">{range(prog)} · {typeName(settings, prog.typeId)} · {prog.format}</div>
      <div class="card" style="margin-top:14px">
        <dl class="kv">
          {prog.theme && <><dt>Theme</dt><dd>{prog.theme}</dd></>}
          {prog.format !== 'Online' && <><dt>Venue</dt><dd>{[prog.venueName, prog.venueLoc].filter(Boolean).join(', ') || 'To be confirmed'}</dd></>}
          {prog.format !== 'Physical' && <><dt>Platform</dt><dd>Google Meet (link shared in the group)</dd></>}
          {meet.host && <><dt>Host</dt><dd>{meet.host}</dd></>}
          {meet.moderator && <><dt>Moderator</dt><dd>{meet.moderator}</dd></>}
          {meet.leads && <><dt>Leads</dt><dd style="white-space:pre-line">{meet.leads}</dd></>}
        </dl>
      </div>
      <Sec title="Your tasks for this event" count={tasks.length} />
      {!tasks.length ? <Empty title="No tasks for you here">If you think that's wrong, message Operations.</Empty> : (
        <div class="stack">{tasks.sort(taskSort).map((x) => <MyTaskCard t={x} settings={settings} onOpen={(mode) => setOpen({ id: x.id, mode })} />)}</div>
      )}
      <Sec title="Run order" />
      {mineCount > 0 && <p class="small" style="margin:-4px 0 8px">You lead {mineCount === 1 ? '1 item' : mineCount + ' items'} in the run order. They are marked <b>You</b>.</p>}
      {isMulti(prog) && ((prog.runOrder || []).length || (prog.specialDays || []).length) ? <DayPlans prog={prog} me={name} /> : (prog.runOrder || []).length ? (
        <ReadItems items={prog.runOrder} me={name} now={prog.start === today()} />
      ) : <Empty title="Not shared yet">The run order will appear here once Programmes and Operations finish it.</Empty>}
      {myTeams.length > 0 && (<>
        <Sec title="After the event" />
        {!started && <p class="small mute">Once the event has happened, add your team's note here.</p>}
        {started && myTeams.map((id) => <TeamNoteForm prog={prog} teamId={id} />)}
      </>)}
      {open && <MyTaskSheet t={tasks.find((x) => x.id === open.id) || open} mode={open.mode} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** For a director on the day of an event: what is running now, and one tap to the run order. */
function HappeningCard({ e, me }) {
  const pl = planFor(e, null, today());
  const items = pl.items;
  const d = new Date();
  const m = d.getHours() * 60 + d.getMinutes();
  let cur = -1;
  items.forEach((r, i) => { const t = toMinutes(r.time); if (t != null && t <= m) cur = i; });
  const now = cur >= 0 ? items[cur] : null;
  const next = items[cur + 1];
  const nm = next && toMinutes(next.time);
  const until = nm != null ? ((nm - m + 1440) % 1440) : null;
  const mine = items.filter((r) => isMeIn(r.who, me));
  return (
    <a class="evcard islive" href={'#/programmes/' + e.id} style="display:block;text-decoration:none;margin-top:14px">
      <div class="top-row">
        <span class="grow"><span class="nm">{e.name}</span>
          <span class="meta">{now ? 'Happening now' : items.length ? 'First item ' + items[0].item + ' at ' + hm(items[0].time) : 'Happening today'}</span></span>
        <span class="livebadge"><i></i>{pl.title ? 'LIVE · ' + pl.title : 'LIVE'}</span>
      </div>
      {now && <div class="nowbig">{now.item}{now.who ? <small> · {now.who}</small> : null}</div>}
      {next && <div class="small meta" style="margin-top:8px">Next: {next.item} at {hm(next.time)}{until != null && until <= 90 ? ' (in ' + until + ' min)' : ''}</div>}
      {mine.length > 0 && <div class="small meta" style="margin-top:8px">You lead: {mine.map((r) => r.item + ' (' + hm(r.time) + ')').join(', ')}</div>}
    </a>
  );
}
