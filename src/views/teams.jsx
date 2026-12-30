import { useState } from 'preact/hooks';
import { useApp, Icon, Empty, Sec, Seg } from '../ui.jsx';
import { roleName } from '../lib/defaults.js';
import { useCol, useOpenTasks, go } from '../lib/hooks.js';
import { firstName, today, lower, waLink, plural, teamPeople, teamLead } from '../lib/util.js';
import { TaskList, TaskSheet, taskSort, sendBundle } from './tasks.jsx';

export function Teams() {
  const { settings, full, isOwner, leader } = useApp();
  const [tasks] = useOpenTasks(full); // the directory only counts open tasks
  const [q, setQ] = useState('');
  const [tab, setTab] = useState('teams');
  const t = today();
  const list = settings.teams.filter((x) => !q || lower(x.name + ' ' + teamPeople(x).map((p) => p.name).join(' ')).includes(lower(q)));
  return (
    <div>
      <div class="row"><h1 class="grow">Teams</h1>{isOwner && <a class="btn sm" href="#/settings/teams">Edit</a>}</div>
      <Seg value={tab} onChange={setTab} options={[['teams', 'Directory'], ['structure', 'Structure'], ...(full || leader ? [['rights', 'Decisions']] : [])]} />
      {tab === 'teams' && (<>
        <div style="margin:10px 0"><input placeholder="Search teams or people" value={q} onInput={(e) => setQ(e.target.value)} /></div>
        <div class="list">
          {list.map((tm) => {
            const ts = tasks.filter((x) => x.teamId === tm.id && x.status !== 'done');
            const late = ts.filter((x) => x.deadline && x.deadline < t).length;
            return (
              <button class="li" onClick={() => go('teams/' + tm.id)}>
                <span class="grow"><span class="t">{tm.name}</span><div class="s">{teamPeople(tm).map((p) => p.name).filter(Boolean).join(' · ') || 'No people added yet'}</div></span>
                {full && ts.length > 0 && <span class={'badge ' + (late ? 'bad' : '')}>{ts.length} open{late ? ', ' + late + ' late' : ''}</span>}
                <span class="chev"><Icon n="chev" /></span>
              </button>
            );
          })}
        </div>
      </>)}
      {tab === 'structure' && <Structure />}
      {tab === 'rights' && <Decisions />}
    </div>
  );
}

function Structure() {
  const { settings, full, isOwner } = useApp();
  const st = settings.structure || [];
  const roots = st.filter((x) => !x.reportsTo || !st.some((y) => y.name === x.reportsTo));
  const kids = (n) => st.filter((x) => x.reportsTo === n);
  /* parts are linked by name, so two with the same name could point at each other for ever */
  const Node = ({ x, depth, above = [] }) => (
    <div style={{ marginLeft: depth ? 18 : 0, borderLeft: depth ? '2px solid var(--gold)' : 'none', paddingLeft: depth ? 12 : 0, marginTop: 8 }}>
      <div class="card" style="padding:10px 14px"><b>{x.name}</b>{x.note && <div class="small mute">{x.note}</div>}</div>
      {kids(x.name).filter((k) => k !== x && !above.includes(k)).map((k) => <Node x={k} depth={depth + 1} above={[...above, x]} />)}
    </div>
  );
  return (
    <div style="margin-top:12px">
      <p class="small mute">The reporting structure is being restructured, so it's editable{full ? ' in Settings' : ''}.</p>
      {!st.length ? <Empty title="No structure set" /> : roots.map((r) => <Node x={r} depth={0} />)}
      {isOwner && <div class="btns"><a class="btn sm" href="#/settings/structure">Edit structure</a></div>}
    </div>
  );
}

function Decisions() {
  const { settings, full, isOwner } = useApp();
  const d = settings.decisions || {};
  const L = ({ title, text }) => (
    <div class="card"><b>{title}</b><ul style="margin:8px 0 0;padding-left:20px">{String(text || '').split('\n').filter((x) => x.trim()).map((x) => <li class="small">{x}</li>)}</ul>
      {!String(text || '').trim() && <p class="small mute">Not set yet.</p>}</div>
  );
  return (
    <div style="margin-top:12px">
      <p class="small mute">What Operations can decide alone, and what needs approval. Agree this with the {roleName('leadership', settings)} while the restructuring settles.</p>
      <L title="Operations decides alone" text={d.alone} />
      <L title="Needs the CEC" text={d.cec} />
      <L title={'Needs the ' + roleName('leadership', settings)} text={d.setman} />
      {isOwner && <div class="btns"><a class="btn sm" href="#/settings/structure">Edit</a></div>}
    </div>
  );
}

export function TeamDetail({ id }) {
  const { settings, full, isOwner, members } = useApp();
  const tm = settings.teams.find((x) => x.id === id);
  const [tasks] = useCol(full ? 'tasks' : null, [['teamId', '==', id]]);
  const [progs] = useCol(full ? 'programmes' : null);
  const [open, setOpen] = useState(null);
  const [show, setShow] = useState('open');
  if (!tm) return <Empty title="Team not found"><div class="btns"><a class="btn" href="#/teams">Back to teams</a></div></Empty>;
  const inTeam = members.filter((m) => (m.teamIds || []).includes(id));
  const live = tasks.filter((x) => x.status !== 'done').sort(taskSort);
  const shown = show === 'open' ? live : tasks.filter((x) => x.status === 'done');
  const Person = ({ p, role }) => (p.name || p.phone ? (
    <div class="li static">
      <span class="grow"><span class="t">{p.name || 'No name'}</span><div class="s">{role}{p.phone ? ' · ' + p.phone : ''}</div></span>
      {p.phone && <a class="icon" href={'tel:' + p.phone} aria-label={'Call ' + p.name}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z" /></svg></a>}
      {p.phone && <a class="icon" style="color:#1f9d55" href={waLink(p.phone, 'Hi ' + firstName(p.name) + ', ')} target="_blank" rel="noopener" aria-label={'WhatsApp ' + p.name}><Icon n="wa" /></a>}
    </div>
  ) : null);
  return (
    <div>
      <a class="lnk" href="#/teams">← Teams</a>
      <h1 style="margin-top:6px">{tm.name}</h1>
      {tm.group && <div class="mute small">{tm.group}</div>}
      <Sec title="People" />
      <div class="list">
        {teamPeople(tm).map((p) => <Person p={p} role={p.title || 'Member'} />)}
        {!teamPeople(tm).some((p) => p.name || p.phone) && <div class="li static mute">No contacts yet.{full ? ' ' + (isOwner ? 'Add them in Settings → Teams.' : 'The owner can add them in Settings.') : ''}</div>}
      </div>
      {full && inTeam.length > 0 && <p class="small mute">Has access: {inTeam.map((m) => m.name || m.email).join(', ')}</p>}
      {full && (<>
        <Sec title="Tasks across all events" count={plural(live.length, 'open')}>
          {full && live.length > 0 && teamLead(tm) && teamLead(tm).phone && <button class="btn sm wa" onClick={() => sendBundle(teamLead(tm), live)}><Icon n="wa" />Send list</button>}
        </Sec>
        <Seg value={show} onChange={setShow} options={[['open', 'Open'], ['done', 'Done']]} />
        <div style="margin-top:10px"><TaskList tasks={shown} onOpen={full ? setOpen : () => {}} empty={<Empty title={show === 'open' ? 'Nothing open for this team' : 'Nothing done yet'} />} /></div>
      </>)}
      {full && <button class="fab" aria-label="New task for this team" onClick={() => setOpen('new')}><Icon n="plus" /></button>}
      {open && <TaskSheet task={open === 'new' ? null : tasks.find((x) => x.id === open.id) || open} programmes={progs.filter((p) => !p.end || p.end >= today()).sort((a, b) => (a.start || '').localeCompare(b.start || ''))} defaults={{ teamId: id, assigneeEmail: (teamLead(tm) || {}).email || '', assigneeName: (teamLead(tm) || {}).name || '' }} onClose={() => setOpen(null)} />}
    </div>
  );
}
