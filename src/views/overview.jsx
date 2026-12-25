import { useApp, Empty, Sec, Meter, YearBadge } from '../ui.jsx';
import { roleName } from '../lib/defaults.js';
import { useCol, useDocs, useOpenTasks } from '../lib/hooks.js';
import { P, checkpoint } from '../lib/model.js';
import { LiveCard } from './livecard.jsx';
import { runningNow } from '../lib/plan.js';
import { today, addDays, range, rel, plural, num } from '../lib/util.js';

/** Read-only view for leadership (CEC, Setman): progress and finished reports. Setman also has My tasks. */
export function Overview() {
  const { name, full, settings } = useApp();
  const t = today();
  const [progs] = useCol('programmes', [['start', '>=', addDays(t, -365)]]); // the last year onward, not every event ever
  const [tasks] = useOpenTasks(full); // the open count is for the owner and co-owner
  const yr = new Date().getFullYear();
  const pub = progs.filter((p) => p.status !== 'idea');
  const upcoming = pub.filter((p) => p.start && (p.end || p.start) >= t).sort((a, b) => a.start.localeCompare(b.start));
  const past = pub.filter((p) => p.start && (p.end || p.start) < t).sort((a, b) => b.start.localeCompare(a.start));
  const shown = [...upcoming.slice(0, 6), ...past.slice(0, 10)];
  const privs = useDocs(shown.map((p) => P.priv(p.id))); // details only for the events listed on screen
  const privOf = (id) => privs[P.priv(id)] || null;
  const thisYear = pub.filter((p) => p.year === yr);
  const reviewed = thisYear.filter((p) => p.status === 'reviewed').length;
  const peak = (p) => { const pv = privOf(p.id); const v = ((pv && pv.attendance) || []).map((a) => num(a.total)).filter(Boolean); return v.length ? Math.max(...v) : null; };
  return (
    <div>
      <h1>Overview</h1>
      <p class="mute" style="margin:0">{full ? 'Progress and reports, the way ' + roleName('leadership', settings) + ' sees them.' : 'Read-only progress. Welcome, ' + name.split(' ')[0] + '.'}</p>
      <div class="stats">
        <div class="stat"><b>{thisYear.length}</b><span>Events in {yr}</span></div>
        <div class="stat"><b>{reviewed}</b><span>Reviewed</span></div>
        <div class="stat"><b>{upcoming.length}</b><span>Coming up</span></div>
        {full && <a class="stat" href="#/tasks" style="text-decoration:none;color:inherit"><b>{tasks.filter((x) => x.status !== 'done').length}</b><span>Open tasks</span></a>}
      </div>
      {pub.filter((p) => runningNow(p, privOf(p.id))).map((p) => <LiveCard p={p} priv={privOf(p.id)} />)}
      <Sec title="Coming up" />
      {!upcoming.filter((p) => p.start > t).length ? <Empty title="Nothing else scheduled" /> : <div class="stack">{upcoming.filter((p) => p.start > t).slice(0, 6).map((p) => {
        const cp = checkpoint(p, privOf(p.id));
        return (
          <a class="card tap" href={'#/programmes/' + p.id} style="text-decoration:none;color:inherit">
            <div class="row at"><span class="grow"><span class="n">{p.name}</span><span class="small mute">{range(p)} · {rel(p.start)}</span></span><YearBadge s={p.status} /></div>
            {cp && cp.all > 0 && <><Meter pc={cp.pc} />{full ? <TaskCount pc={cp.pc} id={p.id} /> : <div class="tiny mute">Preparation {cp.pc}%</div>}</>}
          </a>
        );
      })}</div>}
      <Sec title="Recent events" />
      {!past.length ? <Empty title="No past events yet" /> : <div class="list">{past.slice(0, 10).map((p) => (
        <a class="li" href={'#/programmes/' + p.id + '?s=after&t=report'}>
          <span class="grow"><span class="t">{p.name}</span><div class="s">{range(p)}{peak(p) ? ' · up to ' + peak(p) + ' attended' : ''}</div></span>
          <YearBadge s={p.status} />
        </a>
      ))}</div>}
    </div>
  );
}

/** Preparation line with the event's own task count (its tasks are read here, so finished ones still count). */
function TaskCount({ pc, id }) {
  const [ts] = useCol('tasks', [['programmeId', '==', id]]);
  return <div class="tiny mute">Preparation {pc}% · {ts.filter((x) => x.status === 'done').length} of {plural(ts.length, 'task')} done</div>;
}
