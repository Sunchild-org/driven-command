import { useState } from 'preact/hooks';
import { useApp, Icon, Empty, Sec, YearBadge, toast } from '../ui.jsx';
import { useCol, usePrayers, useRecentTasks, useDocs, useNow, go, homeDays } from '../lib/hooks.js';
import { P, checkpoint, saveTask, taskContact, reminderMessage } from '../lib/model.js';
import { sessionsFrom, sessionsOn } from '../lib/sessions.js';
import { personFor } from '../lib/people.js';
import { sharedTimes } from '../lib/rota.js';
import { OnNow, isOnCard } from './livecard.jsx';
import { runningNow } from '../lib/plan.js';
import { firstName, today, addDays, daysBetween, fmtDay, fmtShort, rel, range, span, andList, clean, lower, plural, openWA, isMeIn } from '../lib/util.js';
import { TaskList, TaskSheet, taskSort } from './tasks.jsx';
import { OwnerReminders, useMySessions, MySessions } from './reminders.jsx';
import { AlertsCard, AlertHealth, RobotQuiet } from './alerts.jsx';
import { useMyTasks } from './director.jsx';

export function Today() {
  const { name, settings, members, everyone, full, email } = useApp();
  const mineTasks = useMyTasks().filter((x) => x.assigneeEmail === email && x.status !== 'done').sort(taskSort);
  const mySessions = useMySessions();
  const [tasks] = useRecentTasks(3);
  const [progs] = useCol('programmes', [['start', '>=', addDays(today(), -60)]]);
  const [prayers] = usePrayers(homeDays(full));
  const [unav] = useCol(full ? 'unavailable' : null, [['date', '>=', addDays(today(), -1)]]);
  const [open, setOpen] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const t = today(), wk = addDays(t, 7);
  const live = tasks.filter((x) => x.status !== 'done');
  const flagged = live.filter((x) => x.flag && x.flag.open).sort(taskSort);
  const overdue = live.filter((x) => x.deadline && x.deadline < t && !(x.flag && x.flag.open)).sort(taskSort);
  const late = live.filter((x) => x.deadline && x.deadline < t).length; // flagged ones too, as on the Tasks page
  const blocked = live.filter((x) => x.status === 'blocked' && !(x.flag && x.flag.open) && !(x.deadline && x.deadline < t));
  const week = live.filter((x) => x.deadline && x.deadline >= t && x.deadline <= wk && x.status !== 'blocked' && !(x.flag && x.flag.open)).sort(taskSort);
  const doneRecent = tasks.filter((x) => x.status === 'done' && (x.updatedAt || 0) > Date.now() - 3 * 864e5).sort((a, b) => b.updatedAt - a.updatedAt);
  const privs = useDocs(progs.map((p) => P.priv(p.id)));
  const privOf = (id) => privs[P.priv(id)] || null;
  const upcoming = progs.filter((p) => p.start && (p.end || p.start) >= t && p.status !== 'idea').sort((a, b) => a.start.localeCompare(b.start));
  const happening = progs.filter((p) => runningNow(p, privOf(p.id))); // includes last night's event until 4am
  /* An event that is on today has its own Live card, so "Next event" is the first one after it. */
  const later = upcoming.filter((p) => !happening.some((h) => h.id === p.id));
  const nextEv = later[0];
  const now = new Date(useNow());
  const isAtTop = (s) => isOnCard(s, now);
  const todayPrayer = sessionsOn(t, prayers).filter((s) => !isAtTop(s)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)); // last night's too, while it is still on
  const noHost = prayers.filter((s) => s.date >= t && s.date <= addDays(t, 3) && !clean(s.host));
  const noHostLater = noHost.filter((s) => s.date !== t);
  const noLeadsLater = prayers.filter((s) => s.date > t && s.date <= addDays(t, 3) && !(s.leads || []).some((l) => clean(l.name)));
  const needs = [...flagged, ...overdue];
  /* Anyone leading or hosting in the next 14 days, in an event or on the prayer rota, who has marked that date unavailable. */
  const clashes = [];
  sessionsFrom(progs, prayers, 14).filter((x) => x.at.getTime() > Date.now()).forEach((x) => { // only sessions still to come
    const pe = personFor(x.who, x.email, everyone);
    const hit = unav.some((u) => u.date === x.date && (pe && pe.email && u.email ? lower(u.email) === pe.email : clean(u.name) && (isMeIn(x.who, u.name) || isMeIn(u.name, x.who))));
    if (hit && !clashes.some((c) => c.who === x.who && c.date === x.date && c.item === x.item)) clashes.push(x);
  });
  const goTo = (x) => (x.kind === 'prayer' ? '#/rhythms?d=' + x.date : '#/programmes/' + x.progId + '?s=during&t=run');
  const fixes = [];
  progs.forEach((p) => { const pv = privOf(p.id); (pv && pv.issues || []).forEach((x) => { if (x.fix && !x.done) fixes.push({ ...x, prog: p }); }); });
  const hr = new Date().getHours();
  const hello = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <div>
      <h1 class="greet">{hello}, {firstName(name)}<small>{fmtDay(t)} · {live.length ? plural(live.length, 'open task') : 'No open tasks'}</small></h1>

      <OnNow events={progs} privOf={privOf} linkTo={(p) => '#/programmes/' + p.id + '?s=during&t=live'} />

      <div class="strip">
        <div class={flagged.length ? 'bad' : ''}><b>{flagged.length}</b><span>Flagged</span></div>
        <div class={late ? 'bad' : ''}><b>{late}</b><span>Overdue</span></div>
        <div class="hot"><b>{week.length}</b><span>This week</span></div>
        <div><b>{doneRecent.length}</b><span>Done, 3 days</span></div>
      </div>

      <AlertsCard />
      <AlertHealth />
      <RobotQuiet isPrayerDay={prayers.some((s) => s.date === t && (s.leads || []).some((l) => clean(l.name)))} />

      {/* ---- Act now: what needs you before anything else ---- */}
      <div class="month group">Act now</div>
      <OwnerReminders part="top" />
      <Sec title="Needs you" count={needs.length || null} />
      {!needs.length ? <Empty title="All clear">No flagged or overdue tasks right now.</Empty> : (
        <div class="list">{(showAll ? needs : needs.slice(0, 6)).map((x) => <NeedRow t={x} onOpen={setOpen} settings={settings} members={members} today={t} />)}</div>
      )}
      {needs.length > 6 && <button class="btn sm block ghost" style="margin-top:6px" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : 'Show all ' + needs.length}</button>}
      <OwnerReminders part="later" />
      {blocked.length > 0 && (<><Sec title="Blocked" count={blocked.length} /><TaskList tasks={blocked} onOpen={setOpen} /></>)}

      {/* ---- Today: prayer, your own sessions and tasks ---- */}
      <div class="month group">Today</div>
      <Sec title="Today's prayer"><a class="lnk" href="#/rhythms">Rota</a></Sec>
      {!todayPrayer.length ? (prayers.some(isAtTop) ? <p class="small mute">It is at the top of this page.</p> : <Empty title="No prayer session on the rota today">Set up the rota in Prayer.</Empty>) : todayPrayer.map((s) => (
        <a class="card tap" href={'#/rhythms?d=' + s.date} style="text-decoration:none;color:inherit">
          <div class="row"><b class="grow">{s.title} · {span(s.start, s.end)}{s.date < t ? ' · since last night' : ''}</b>{!clean(s.host) && <span class="badge bad">No host</span>}</div>
          <div class="small mute">Host: {s.host || 'not set'}{s.moderator ? ' · Moderator: ' + s.moderator : ''}</div>
          <div class="small">{sharedTimes(s.leads).map((x) => andList(x.leads.map((l) => l.name)) + (x.start ? ' (' + span(x.start, x.end) + ')' : '')).join(', ') || 'No leads yet'}</div>
        </a>
      ))}
      {(clashes.length > 0 || noHostLater.length > 0 || noLeadsLater.length > 0) && (
        <div class="warn"><b>Rota needs attention</b> (tap one to fix it)
          {noHostLater.map((x) => <a href={'#/rhythms?d=' + x.date} style="display:block;margin-top:6px;color:inherit">No host yet · {x.title || 'Prayer'} · {x.date === t ? 'today' : fmtDay(x.date)} →</a>)}
          {noLeadsLater.map((x) => <a href={'#/rhythms?d=' + x.date} style="display:block;margin-top:6px;color:inherit">Nobody leads yet · {x.title || 'Prayer'} · {fmtDay(x.date)} →</a>)}
          {clashes.map((c) => <a href={goTo(c)} style="display:block;margin-top:6px;color:inherit">{c.who} is {c.isHost ? 'hosting' : 'leading'} but unavailable · {c.kind === 'prayer' ? c.event : c.item + ', ' + c.event} · {c.date === t ? 'today' : fmtDay(c.date)} →</a>)}
        </div>
      )}
      <MySessions list={mySessions} max={3} />
      {mineTasks.length > 0 && (
        <div>
          <Sec title="Your own tasks" count={mineTasks.length} />
          <div class="list">{mineTasks.map((x) => <NeedRow t={x} onOpen={setOpen} settings={settings} members={members} today={t} />)}</div>
        </div>
      )}

      {/* ---- This week: tasks due and the events ahead ---- */}
      <div class="month group">This week</div>
      <Sec title="Tasks due" count={week.length} />
      <TaskList tasks={week} onOpen={setOpen} empty={<Empty title="Nothing due in the next 7 days" />} />
      <a class="btn sm block ghost" href="#/tasks" style="margin-top:8px">All {plural(live.length, 'open task')}, by person, team or event</a>
      {nextEv && <NextEvent p={nextEv} priv={privOf(nextEv.id)} then={later[1]} />}
      {later.length > 2 && (<>
        <Sec title="Coming up"><a class="lnk" href="#/year">Year plan</a></Sec>
        <div class="list">{later.slice(2, 6).map((p) => {
          const cp = checkpoint(p, privOf(p.id));
          return (
            <a class="li" href={'#/programmes/' + p.id}>
              <span class="grow"><span class="t">{p.name}</span><div class="s">{range(p)} · {rel(p.start)}{cp && cp.late.length ? ' · ' + plural(cp.late.reduce((a, x) => a + x.open, 0), 'checklist item') + ' late' : ''}</div></span>
              <YearBadge s={p.status} />
            </a>
          );
        })}</div>
      </>)}

      {/* ---- folded away: worth a look now and then, not every morning ---- */}
      {doneRecent.length > 0 && (
        <details class="fold">
          <summary>Recently done ({doneRecent.length})</summary>
          <TaskList tasks={doneRecent.slice(0, 8)} onOpen={setOpen} />
        </details>
      )}
      {fixes.length > 0 && (
        <details class="fold">
          <summary>Open fixes from past reviews ({fixes.length})</summary>
          <div class="list">{fixes.slice(0, 8).map((x) => (
            <a class="li" href={'#/programmes/' + x.prog.id + '?s=during&t=issues'}>
              <span class="grow"><span class="t">{x.fix}</span><div class="s">{x.prog.name}{x.owner ? ' · ' + x.owner : ''}{x.deadline ? ' · by ' + fmtShort(x.deadline) : ''}</div></span>
              {x.repeat && <span class="badge bad">Repeat</span>}
            </a>
          ))}</div>
          <a class="lnk" href="#/library">All fixes</a>
        </details>
      )}

      <button class="fab" aria-label="New task" onClick={() => setOpen('new')}><Icon n="plus" /></button>
      {open && <TaskSheet task={open === 'new' ? null : tasks.find((x) => x.id === open.id) || open} programmes={progs.filter((p) => !p.end || p.end >= addDays(t, -30)).sort((a, b) => (a.start || '').localeCompare(b.start || ''))} onClose={() => setOpen(null)} />}
    </div>
  );
}

let lastDone = -1e6;
/** One row in "Needs you": the task, why it needs attention, and two quick actions. */
function NeedRow({ t, onOpen, settings, members, today: day }) {
  const flagged = t.flag && t.flag.open;
  const late = t.deadline && t.deadline < day ? daysBetween(t.deadline, day) : 0;
  const contact = taskContact(t, settings, members);
  const nudge = () => {
    if (!contact.phone) { toast('No WhatsApp number for ' + (contact.name || 'this person') + ' yet.', true); return; }
    openWA(contact.phone, reminderMessage(t, settings, contact));
  };
  const done = () => {
    /* the list moves up when a row goes: a second quick tap must not finish the next task */
    if (performance.now() - lastDone < 700) return;
    lastDone = performance.now();
    saveTask(t.id, { status: 'done', flag: t.flag ? { ...t.flag, open: false } : null });
    toast('Marked done');
  };
  const who = [t.assigneeName || (settings.teams.find((x) => x.id === t.teamId) || {}).name, t.programmeName].filter(Boolean).join(' · ');
  return (
    <div class={'need' + (flagged ? ' hot' : '')}>
      <span class="bar" />
      <button class="body" onClick={() => onOpen(t)}>
        <span class="t">{t.title || 'Untitled task'}</span>
        <span class="s">{who || 'No owner yet'}</span>
        {flagged ? <span class="why">⚑ {t.flag.text}</span> : late > 0 && <span class="why">Overdue by {plural(late, 'day')}</span>}
      </button>
      <span class="acts">
        <button class="ib wa" aria-label={'WhatsApp ' + (contact.name || '')} onClick={nudge}><Icon n="wa" /></button>
        <button class="ib ok" aria-label="Mark done" onClick={done}><Icon n="check" /></button>
      </span>
    </div>
  );
}

function NextEvent({ p, priv, then }) {
  const [tasks] = useCol('tasks', [['programmeId', '==', p.id]]); // its own tasks, so finished ones still count
  const cp = checkpoint(p, priv);
  const open = tasks.filter((x) => x.status !== 'done').length;
  const days = rel(p.start);
  return (<>
    <Sec title="Next event" />
    <button class="evcard" onClick={() => go('programmes/' + p.id + '?s=before&t=checklist')}>
      <div class="top-row">
        <span class="ring" style={{ '--p': cp && cp.all ? cp.pc : 0 }}><span>{cp && cp.all ? cp.pc + '%' : '-'}</span></span>
        <span class="grow"><span class="nm">{p.name}</span><span class="meta">{range(p)} · {days}</span></span>
        <YearBadge s={p.status} />
      </div>
      {cp && cp.all > 0 && (
        <div class={'cp' + (cp.late.length ? ' late' : '')}>
          {cp.late.length ? cp.late.map((x) => `${x.name}: ${x.open} open`).join(' · ')
            : cp.next ? <>Checkpoint <b>{cp.next.name}</b> is due {rel(cp.next.due)} with {cp.next.open} item{cp.next.open > 1 ? 's' : ''} open.</> : 'Checklist complete.'}
        </div>
      )}
      <div class="small meta" style="margin-top:8px">{plural(tasks.length, 'task')}, {open} open</div>
    </button>
    {then && <p class="small mute" style="margin:8px 4px 0">Then: <a href={'#/programmes/' + then.id}>{then.name}</a> · {range(then)} · {rel(then.start)}</p>}
  </>);
}

