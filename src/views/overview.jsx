import { useApp, Empty, Sec, Meter, YearBadge } from '../ui.jsx';
import { useCol, useGroup } from '../lib/hooks.js';
import { P, checkpoint } from '../lib/model.js';
import { today, range, rel, plural, num } from '../lib/util.js';

/** Read-only view for leadership (CEC, Setman): progress and finished reports. */
export function Overview() {
  const { name } = useApp();
  const [progs] = useCol('programmes');
  const [privs] = useGroup('private');
  const [tasks] = useCol('tasks');
  const t = today();
  const yr = new Date().getFullYear();
  const pub = progs.filter((p) => p.status !== 'idea');
  const upcoming = pub.filter((p) => p.start && (p.end || p.start) >= t).sort((a, b) => a.start.localeCompare(b.start));
  const past = pub.filter((p) => p.start && (p.end || p.start) < t).sort((a, b) => b.start.localeCompare(a.start));
  const privOf = (id) => privs.find((x) => x._path === P.priv(id));
  const thisYear = pub.filter((p) => p.year === yr);
  const reviewed = thisYear.filter((p) => p.status === 'reviewed').length;
  const peak = (p) => { const pv = privOf(p.id); const v = ((pv && pv.attendance) || []).map((a) => num(a.total)).filter(Boolean); return v.length ? Math.max(...v) : null; };
  return (
    <div>
      <h1>Overview</h1>
      <p class="mute" style="margin:0">Read-only progress for leadership. Welcome, {name.split(' ')[0]}.</p>
      <div class="stats">
        <div class="stat"><b>{thisYear.length}</b><span>Events in {yr}</span></div>
        <div class="stat"><b>{reviewed}</b><span>Reviewed</span></div>
        <div class="stat"><b>{upcoming.length}</b><span>Coming up</span></div>
        <div class="stat"><b>{tasks.filter((x) => x.status !== 'done').length}</b><span>Open tasks</span></div>
      </div>
      <Sec title="Coming up" />
      {!upcoming.length ? <Empty title="Nothing scheduled" /> : <div class="stack">{upcoming.slice(0, 6).map((p) => {
        const cp = checkpoint(p, privOf(p.id));
        const ts = tasks.filter((x) => x.programmeId === p.id);
        return (
          <a class="card tap" href={'#/programmes/' + p.id} style="text-decoration:none;color:inherit">
            <div class="row at"><span class="grow"><span class="n">{p.name}</span><span class="small mute">{range(p)} · {rel(p.start)}</span></span><YearBadge s={p.status} /></div>
            {cp && cp.all > 0 && <><Meter pc={cp.pc} /><div class="tiny mute">Preparation {cp.pc}% · {ts.filter((x) => x.status === 'done').length} of {plural(ts.length, 'task')} done</div></>}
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
