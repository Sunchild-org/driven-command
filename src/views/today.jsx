import { useState } from 'preact/hooks';
import { useApp, Icon, Empty, Sec, YearBadge, toast } from '../ui.jsx';
import { useCol, useRecentTasks, useDocs, go } from '../lib/hooks.js';
import { P, checkpoint, saveTask, taskContact, reminderMessage, isUnavailable } from '../lib/model.js';
import { todayItems } from '../lib/plan.js';
import { today, addDays, daysBetween, fmtDay, fmtShort, rel, range, span, clean, plural, openWA, toMin, hm } from '../lib/util.js';
import { TaskList, TaskSheet, taskSort } from './tasks.jsx';

export function Today() {
  const { name, settings, members, full } = useApp();
  const [tasks] = useRecentTasks(3);
  const [progs] = useCol('programmes', [['start', '>=', addDays(today(), -60)]]);
  const [prayers] = useCol('prayers', [['date', '>=', addDays(today(), -1)]]);
  const [unav] = useCol(full ? 'unavailable' : null, [['date', '>=', addDays(today(), -1)]]);
  const [open, setOpen] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const t = today(), wk = addDays(t, 7);
  const live = tasks.filter((x) => x.status !== 'done');
  const flagged = live.filter((x) => x.flag && x.flag.open).sort(taskSort);
  const overdue = live.filter((x) => x.deadline && x.deadline < t && !(x.flag && x.flag.open)).sort(taskSort);
  const blocked = live.filter((x) => x.status === 'blocked' && !(x.flag && x.flag.open) && !(x.deadline && x.deadline < t));
  const week = live.filter((x) => x.deadline && x.deadline >= t && x.deadline <= wk && x.status !== 'blocked' && !(x.flag && x.flag.open)).sort(taskSort);
  const doneRecent = tasks.filter((x) => x.status === 'done' && (x.updatedAt || 0) > Date.now() - 3 * 864e5).sort((a, b) => b.updatedAt - a.updatedAt);
  const privs = useDocs(progs.map((p) => P.priv(p.id)));
  const privOf = (id) => privs[P.priv(id)] || null;
  const upcoming = progs.filter((p) => p.start && (p.end || p.start) >= t && p.status !== 'idea').sort((a, b) => a.start.localeCompare(b.start));
  const happening = progs.filter((p) => p.start && p.start <= t && (p.end || p.start) >= t && p.status !== 'idea');
  /* An event that is on today has its own Live card, so "Next event" is the first one after it. */
  const later = upcoming.filter((p) => !happening.some((h) => h.id === p.id));
  const nextEv = later[0];
  const todayPrayer = prayers.filter((s) => s.date === t).sort((a, b) => a.start.localeCompare(b.start));
  const noHost = prayers.filter((s) => s.date >= t && s.date <= addDays(t, 3) && !clean(s.host));
  const noHostLater = noHost.filter((s) => s.date !== t);
  const needs = [...flagged, ...overdue];
  /* People on the rota who have marked themselves unavailable for that day (today and the next 3 days). */
  const clashes = [];
  prayers.filter((s) => s.date >= t && s.date <= addDays(t, 3)).forEach((s) => {
    const people = [...(s.leads || []), ...(clean(s.host) ? [{ name: s.host }] : [])];
    people.forEach((l) => { if (isUnavailable(l, s.date, unav) && !clashes.some((c) => c.name === l.name && c.date === s.date)) clashes.push({ name: l.name, date: s.date }); });
  });
  const fixes = [];
  progs.forEach((p) => { const pv = privOf(p.id); (pv && pv.issues || []).forEach((x) => { if (x.fix && !x.done) fixes.push({ ...x, prog: p }); }); });
  const hr = new Date().getHours();
  const hello = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <div>
      <h1 class="greet">{hello}, {clean(name).split(' ')[0]}<small>{fmtDay(t)} · {live.length ? plural(live.length, 'open task') : 'No open tasks'}</small></h1>

      <div class="strip">
        <div class={flagged.length ? 'bad' : ''}><b>{flagged.length}</b><span>Flagged</span></div>
        <div class={overdue.length ? 'bad' : ''}><b>{overdue.length}</b><span>Overdue</span></div>
        <div class="hot"><b>{week.length}</b><span>This week</span></div>
        <div><b>{doneRecent.length}</b><span>Done 3d</span></div>
      </div>

      {happening.map((p) => <LiveCard p={p} priv={privOf(p.id)} />)}

      <Sec title="Needs you" count={needs.length || null} />
      {!needs.length ? <Empty title="All clear">No flagged or overdue tasks right now.</Empty> : (
        <div class="list">{(showAll ? needs : needs.slice(0, 6)).map((x) => <NeedRow t={x} onOpen={setOpen} settings={settings} members={members} today={t} />)}</div>
      )}
      {needs.length > 6 && <button class="btn sm block ghost" style="margin-top:6px" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : 'Show all ' + needs.length}</button>}

      {nextEv && <NextEvent p={nextEv} priv={privOf(nextEv.id)} then={later[1]} />}

      <Sec title="Today's prayer"><a class="lnk" href="#/rhythms">Rota</a></Sec>
      {!todayPrayer.length ? <Empty title="No prayer session on the rota today">Set up the rota in Prayer.</Empty> : todayPrayer.map((s) => (
        <a class="card tap" href="#/rhythms" style="text-decoration:none;color:inherit">
          <div class="row"><b class="grow">{s.title} · {span(s.start, s.end)}</b>{!clean(s.host) && <span class="badge bad">No host</span>}</div>
          <div class="small mute">Host: {s.host || 'not set'}{s.moderator ? ' · Moderator: ' + s.moderator : ''}</div>
          <div class="small">{(s.leads || []).length ? s.leads.map((l) => l.name + (l.start ? ' (' + span(l.start, l.end) + ')' : '')).join(', ') : 'No leads yet'}</div>
        </a>
      ))}
      {clashes.length > 0 && <div class="warn">{clashes.map((c) => c.name + ' is unavailable ' + (c.date === t ? 'today' : fmtDay(c.date)) + ' but is on the prayer rota').join('. ')}. Find a cover.</div>}
      {noHostLater.length > 0 && <div class="warn">{plural(noHostLater.length, 'session')} in the next 3 days {noHostLater.length === 1 ? 'has' : 'have'} no host yet. Technical decides hosts.</div>}

      {blocked.length > 0 && (<><Sec title="Blocked" count={blocked.length} /><TaskList tasks={blocked} onOpen={setOpen} /></>)}
      <Sec title="This week" count={week.length} />
      <TaskList tasks={week} onOpen={setOpen} empty={<Empty title="Nothing due in the next 7 days" />} />

      {later.length > 2 && (<>
        <Sec title="Coming up"><a class="lnk" href="#/year">Year plan</a></Sec>
        <div class="list">{later.slice(2, 6).map((p) => {
          const cp = checkpoint(p, privOf(p.id));
          return (
            <a class="li" href={'#/programmes/' + p.id}>
              <span class="grow"><span class="t">{p.name}</span><div class="s">{range(p)} · {rel(p.start)}{cp && cp.late.length ? ' · ' + cp.late.reduce((a, x) => a + x.open, 0) + ' checklist items late' : ''}</div></span>
              <YearBadge s={p.status} />
            </a>
          );
        })}</div>
      </>)}

      {doneRecent.length > 0 && (<><Sec title="Recently done" count={doneRecent.length} /><TaskList tasks={doneRecent.slice(0, 8)} onOpen={setOpen} /></>)}

      {fixes.length > 0 && (<>
        <Sec title="Open fixes from past reviews" count={fixes.length} />
        <div class="list">{fixes.slice(0, 8).map((x) => (
          <a class="li" href={'#/programmes/' + x.prog.id + '?s=during&t=issues'}>
            <span class="grow"><span class="t">{x.fix}</span><div class="s">{x.prog.name}{x.owner ? ' · ' + x.owner : ''}{x.deadline ? ' · by ' + fmtShort(x.deadline) : ''}</div></span>
            {x.repeat && <span class="badge bad">Repeat</span>}
          </a>
        ))}</div>
      </>)}

      <button class="fab" aria-label="New task" onClick={() => setOpen('new')}><Icon n="plus" /></button>
      {open && <TaskSheet task={open === 'new' ? null : tasks.find((x) => x.id === open.id) || open} programmes={progs.filter((p) => !p.end || p.end >= addDays(t, -30)).sort((a, b) => (a.start || '').localeCompare(b.start || ''))} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** One row in "Needs you": the task, why it needs attention, and two quick actions. */
function NeedRow({ t, onOpen, settings, members, today: day }) {
  const flagged = t.flag && t.flag.open;
  const late = t.deadline && t.deadline < day ? daysBetween(t.deadline, day) : 0;
  const contact = taskContact(t, settings, members);
  const nudge = () => {
    if (!contact.phone) { toast('No WhatsApp number for ' + (contact.name || 'this person') + ' yet. Add one in Teams.', true); return; }
    openWA(contact.phone, reminderMessage(t, settings, contact));
  };
  const done = () => {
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

/** Shown on the day of an event: what is running now, and one tap into Live mode. */
function LiveCard({ p, priv }) {
  const t = today();
  const pl = todayItems(p, priv, t);
  const items = pl.items;
  const live = priv && priv.live && priv.live.date === t ? priv.live : { started: {} };
  const d = new Date();
  const nowMin = d.getHours() * 60 + d.getMinutes();
  const tapped = items.map((r, i) => (live.started[r.id] ? i : -1)).filter((i) => i >= 0);
  let cur = tapped.length ? Math.max(...tapped) : -1;
  if (!tapped.length) items.forEach((r, i) => { const m = toMin(r.time); if (m != null && m <= nowMin) cur = i; });
  const now = cur >= 0 ? items[cur] : null;
  const next = items[cur + 1];
  const nm = next && toMin(next.time);
  const until = nm != null ? ((nm - nowMin + 1440) % 1440) : null;
  const nowEnd = now && toMin(now.end);
  const behind = now && live.started[now.id] && toMin(now.time) != null ? ((toMin(live.started[now.id]) - toMin(now.time) + 1440 + 720) % 1440) - 720 : 0;
  const isLive = !live.ended;
  return (
    <a class={'evcard' + (isLive ? ' islive' : '')} href={'#/programmes/' + p.id + '?s=during&t=live'} style="display:block;text-decoration:none;margin-bottom:12px">
      <div class="top-row">
        <span class="grow"><span class="nm">{p.name}</span>
          <span class="meta">{live.ended ? 'Ended ' + hm(live.ended) : now ? 'Now: ' + now.item + (now.who ? ' · ' + now.who : '') : items.length ? 'First item ' + items[0].item + ' at ' + hm(items[0].time) : 'Happening today'}</span></span>
        {isLive ? <span class="livebadge"><i></i>LIVE{pl.title ? ' · ' + pl.title : ''}</span> : <span class="badge gold">{pl.title || 'Done'}</span>}
      </div>
      {isLive && now && <div class="nowbig">{now.item}{now.who ? <small> · {now.who}</small> : null}</div>}
      <div class="small meta" style="margin-top:8px">{next ? 'Next: ' + next.item + ' at ' + hm(next.time) + (until != null && until <= 90 ? ' (in ' + (until < 1 ? 'under a minute' : until + ' min') + ')' : '') : 'Open Live mode'} · tap to open</div>
      {isLive && behind >= 5 && <div class="behind">Running {behind} min behind</div>}
    </a>
  );
}
