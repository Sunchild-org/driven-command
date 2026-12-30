import { useState } from 'preact/hooks';
import { useApp, Icon, Text, Select, Toggle, Sheet, Sec, Confirm, toast, arr, RowTools } from '../ui.jsx';
import { go } from '../lib/hooks.js';
import { P, saveMember, removeMember, inviteMessage, detachTeam } from '../lib/model.js';
import { patchDoc } from '../lib/db.js';
import { ROLES, roleLabel, roleName, defaultTypes, upgradeTypes, upgradableTypes, CHECKLIST_VERSION } from '../lib/defaults.js';
import { FOR, itemFor } from '../lib/checklists.js';
import { DEMO } from '../config.js';
import { cleanEmail, clean, uid, lower, download, today, openWA, plural, teamPeople } from '../lib/util.js';
import { exportAll, importBackup, checkBackup, convertOldHub, runOps } from '../lib/backup.js';
import { getEngine } from '../lib/db.js';
import { AlertStatus } from './alerts.jsx';

const SECTIONS = [
  ['general', 'General', 'Name, currency, prayer time, attendance rule'],
  ['people', 'People and access', 'Who can sign in, and what they can see'],
  ['teams', 'Teams', 'Teams, directors, assistants and WhatsApp numbers'],
  ['structure', 'Structure and decisions', 'Reporting lines and decision rights'],
  ['types', 'Event types and checklists', 'Checklist templates, phases and timings'],
  ['lists', 'Formats and review areas', 'Online, physical, hybrid; what reviews rate'],
  ['data', 'Backup and import', 'Export, restore, and import from the old Operations Hub']
];

export function Settings({ section }) {
  const sec = SECTIONS.find((s) => s[0] === section);
  if (!sec) {
    return (
      <div>
        <h1>Settings</h1>
        <p class="mute small" style="margin:0 0 12px">Nothing in Driven Command is fixed: every list, name, count and time is set here.</p>
        <div class="list">{SECTIONS.map(([k, l, d]) => (
          <a class="li" href={'#/settings/' + k}><span class="grow"><span class="t">{l}</span><div class="s">{d}</div></span><span class="chev"><Icon n="chev" /></span></a>
        ))}</div>
      </div>
    );
  }
  const V = { general: General, people: People, teams: TeamsEdit, structure: StructureEdit, types: TypesEdit, lists: Lists, data: Data }[sec[0]];
  return (
    <div>
      <a class="lnk" href="#/settings">← Settings</a>
      <h1 style="margin-top:6px">{sec[1]}</h1>
      <p class="mute small" style="margin:0 0 14px">{sec[2]}</p>
      <V />
    </div>
  );
}

const ss = (v) => patchDoc(P.settings, v);

function General() {
  const { settings } = useApp();
  const pr = settings.prayer || {};
  return (
    <div>
      <Text label="Community name" value={settings.org} onSave={(v) => ss({ org: v })} />
      <Text label="Currency symbol" value={settings.currency} onSave={(v) => ss({ currency: v })} />
      <Sec title="Daily prayer default" />
      <div class="g2">
        <Text label="Starts" type="time" value={pr.start} onSave={(v) => ss({ 'prayer.start': v })} />
        <Text label="Ends" type="time" value={pr.end} onSave={(v) => ss({ 'prayer.end': v })} />
      </div>
      <Text label="Note" value={pr.note} onSave={(v) => ss({ 'prayer.note': v })} hint="New rota sessions start with this time. Change it whenever the length changes (for example 30 minutes in December)." />
      <Sec title="Role names" />
      <p class="small mute" style="margin-top:-6px">Call each role what your community calls it. The new name shows everywhere. Leave empty to keep the standard name.</p>
      {ROLES.map(([k, std]) => <Text label={std + ' role'} value={(settings.roleNames || {})[k] || ''} placeholder={std} onSave={(v) => ss({ ['roleNames.' + k]: v.trim() })} />)}
      <Sec title="Event reviews" />
      <Select label="Rating scale" value={String(settings.ratingMax || 5)} onSave={(v) => ss({ ratingMax: +v })} options={[['3', '1 to 3'], ['5', '1 to 5'], ['10', '1 to 10']]} hint="Used for the areas rated after each event. Past reviews keep the numbers they were given." />
      <Sec title="Attendance" />
      <Text label="Count someone as present after this many minutes" inputMode="numeric" value={settings.attendanceMin} onSave={(v) => ss({ attendanceMin: +v || 0 })} hint="Used when cleaning Meet attendance files. You can change it per import." />
    </div>
  );
}

/* ---------------- people and access ---------------- */
function People() {
  const { members, settings, email: me, role: myRole } = useApp();
  const [edit, setEdit] = useState(null);
  const [bulk, setBulk] = useState(false);
  const sorted = [...members].sort((a, b) => ROLES.findIndex((r) => r[0] === a.role) - ROLES.findIndex((r) => r[0] === b.role) || (a.name || '').localeCompare(b.name || ''));
  /* team people with an email who cannot sign in yet, or who are not yet linked to this team */
  const contacts = settings.teams.flatMap((t) => teamPeople(t).map((p) => ({ ...p, teamId: t.id, team: t.name, k: p.title }))).filter((c) => { if (!cleanEmail(c.email)) return false; const m = members.find((x) => x.email === lower(c.email)); return !m || !(m.teamIds || []).includes(c.teamId); });
  return (
    <div>
      <div class="note">Everyone signs in with their Google (Gmail) account. Add their exact Gmail address here first, or they'll see "no access". Directors only ever see their own tasks, approved events, the year plan and the prayer rota.</div>
      <div class="btns"><button class="btn pri" onClick={() => setEdit({})}><Icon n="plus" />Add a person</button>
        {contacts.length > 0 && <button class="btn" onClick={() => setBulk(true)}>Give access to {plural(contacts.length, 'team contact')}</button>}</div>
      <div class="list">{sorted.map((m) => (
        <button class="li" onClick={() => setEdit(m)}>
          <span class="grow"><span class="t">{m.name || m.email}{m.email === me ? ' (you)' : ''}</span>
            <div class="s">{roleName(m.role, settings)}{m.techLead ? ' · Technical lead' : ''}{(m.teamIds || []).length ? ' · ' + m.teamIds.map((id) => (settings.teams.find((t) => t.id === id) || {}).name).filter(Boolean).join(', ') : ''}</div>
            <div class="s">{m.email}</div></span>
          {m.active === false && <span class="badge">Paused</span>}
          <span class="chev"><Icon n="chev" /></span>
        </button>
      ))}</div>
      {(!DEMO || import.meta.env.VITE_SHOW_ALERTS) && <AlertStatus />}
      {edit && <MemberSheet m={edit} myRole={myRole} me={me} onClose={() => setEdit(null)} />}
      {bulk && (
        <Sheet title="Give access to team contacts" onClose={() => setBulk(false)}>
          <p class="small">These team people have an email in Teams but cannot yet see their team's tasks. New people get the Director role. People who already have access are added to the extra team.</p>
          <div class="list">{contacts.map((c) => <div class="li static"><span class="grow"><span class="t">{c.name || c.email}</span><div class="s">{c.team} {c.k} · {c.email}</div></span></div>)}</div>
          <button class="btn pri block" style="margin-top:12px" onClick={() => {
            const by = {};
            contacts.forEach((c) => { const e = lower(c.email); by[e] = by[e] || { name: c.name, phone: c.phone, teamIds: [] }; by[e].teamIds.push(c.teamId); });
            for (const [e, v] of Object.entries(by)) {
              const m = members.find((x) => x.email === e);
              if (m) saveMember(e, { teamIds: [...new Set([...(m.teamIds || []), ...v.teamIds])] });
              else saveMember(e, { name: v.name || e, phone: v.phone || '', role: 'director', teamIds: [...new Set(v.teamIds)], techLead: false, active: true, addedAt: Date.now() });
            }
            toast(plural(Object.keys(by).length, 'person', 'people') + ' can now sign in'); setBulk(false);
          }}>Give access</button>
        </Sheet>
      )}
    </div>
  );
}

function MemberSheet({ m, myRole, me, onClose }) {
  const { settings, members } = useApp();
  const isNew = !m.email;
  const [f, setF] = useState({ email: '', name: '', phone: '', role: 'director', teamIds: [], techLead: false, active: true, ...m });
  const up = (v) => { const n = { ...f, ...v }; setF(n); if (!isNew) saveMember(f.email, v); };
  const self = f.email === me;
  const ownerRec = f.role === 'owner';
  const canEdit = !ownerRec || myRole === 'owner';
  const roles = ROLES.filter(([k]) => k !== 'owner' || ownerRec).map(([k]) => [k, roleLabel(k, settings)]);
  const tech = settings.teams.find((t) => lower(t.name) === 'technical');
  const invite = () => openWA(f.phone, inviteMessage(settings, { name: f.name, email: f.email }));
  /* their Gmail leaves Teams too, or "Give access to team contacts" would let them back in */
  const remove = () => {
    const isTheirs = (p) => lower(p.email) === lower(f.email);
    if (settings.teams.some((t) => teamPeople(t).some(isTheirs))) {
      ss({ teams: settings.teams.map((t) => (teamPeople(t).some(isTheirs) ? { ...t, people: teamPeople(t).map((p) => (isTheirs(p) ? { ...p, email: '' } : p)) } : t)) });
    }
    removeMember(f.email);
    onClose();
  };
  return (
    <Sheet title={isNew ? 'Add a person' : f.name || f.email} onClose={onClose}>
      {isNew ? <Text label="Gmail address" type="email" value={f.email} autoFocus onSave={(v) => setF({ ...f, email: v })} /> : <p class="small mute">{f.email}</p>}
      <Text label="Name" value={f.name} onSave={(v) => up({ name: v })} />
      <Text label="WhatsApp number" type="tel" value={f.phone} onSave={(v) => up({ phone: v })} hint="Used for one-tap task messages. 080… numbers are fine." />
      <Select label="Role" value={f.role} disabled={!canEdit || self} onSave={(v) => up({ role: v })} options={roles} />
      {(f.role === 'director' || f.role === 'leadership') && (<>
        <label class="f">Their teams (they see these teams' tasks)</label>
        <div class="chips" style="margin-top:-6px">{settings.teams.map((t) => (
          <button class={'chip' + ((f.teamIds || []).includes(t.id) ? ' on' : '')} onClick={() => up({ teamIds: (f.teamIds || []).includes(t.id) ? f.teamIds.filter((x) => x !== t.id) : [...(f.teamIds || []), t.id] })}>{t.name}</button>
        ))}</div>
        {!(f.teamIds || []).length && <p class="tiny mute">No team chosen yet. They will only see tasks given to them by name.</p>}
        <Toggle label="Technical lead" hint="Can also set the host on the prayer rota." on={!!f.techLead} onChange={(v) => up({ techLead: v, ...(v && tech && !(f.teamIds || []).includes(tech.id) ? { teamIds: [...(f.teamIds || []), tech.id] } : {}) })} />
      </>)}
      {!isNew && !self && canEdit && <Toggle label="Access paused" hint="Keeps their record but stops them signing in." on={f.active === false} onChange={(v) => up({ active: !v })} />}
      {isNew ? (
        <button class="btn pri block" onClick={() => {
          const e = cleanEmail(f.email);
          if (!e) { toast('Enter a valid email address.', true); return; }
          if (!clean(f.name)) { toast('Add their name, as you write it on the rota.', true); return; }
          const known = members.find((x) => lower(x.email) === e);
          if (known) { toast((known.name || e) + ' is already on the list. Close this and tap their name to change anything.', true); return; }
          saveMember(e, { ...f, email: e, addedAt: Date.now() });
          toast('Added. They can sign in now. Their alerts can start in about 20 minutes.'); onClose();
        }}>Give access</button>
      ) : (
        <div class="btns">
          {f.phone ? <button class="btn wa" onClick={invite}><Icon n="wa" />Send invite</button> : <p class="tiny mute grow">Add their WhatsApp number to send the invite.</p>}
          {!self && canEdit && <Confirm onYes={remove}>Remove access</Confirm>}
        </div>
      )}
    </Sheet>
  );
}

/* ---------------- teams ---------------- */
function TeamsEdit() {
  const { settings } = useApp();
  const teams = settings.teams;
  const [open, setOpen] = useState(null);
  const save = (t) => ss({ teams: t });
  return (
    <div>
      <div class="btns"><button class="btn pri" onClick={() => { const t = { id: uid(), name: 'New team', people: [], group: '' }; save([...teams, t]); setOpen(t.id); }}><Icon n="plus" />Add team</button></div>
      <div class="card" style="padding:2px 12px">
        {teams.map((t, i) => (
          <div class="row" style="border-top:1px solid var(--line);padding:6px 0">
            <button class="grow" style="text-align:left;background:none;border:0;padding:8px 0;cursor:pointer" onClick={() => setOpen(t.id)}>
              <b>{t.name}</b><div class="small mute">{teamPeople(t).map((p) => p.name).filter(Boolean).join(' · ') || 'No people yet'}</div>
            </button>
            <RowTools i={i} n={teams.length} onMove={(i, d) => save(arr.move(teams, i, d))} />
          </div>
        ))}
      </div>
      {open && <TeamSheet t={teams.find((x) => x.id === open)} teams={teams} save={save} onClose={() => setOpen(null)} />}
    </div>
  );
}

function TeamSheet({ t, teams, save, onClose }) {
  const { members, isOwner } = useApp();
  if (!t) return null;
  const i = teams.findIndex((x) => x.id === t.id);
  const up = (v) => save(arr.set(teams, i, v));
  const people = teamPeople(t);
  const setP = (j, v) => up({ people: arr.set(people, j, v) });
  const access = (p) => { const m = p.email && (members || []).find((x) => x.email === lower(p.email)); return !m ? 'none' : (m.teamIds || []).includes(t.id) ? 'yes' : 'other'; };
  const give = (p) => {
    const e = cleanEmail(p.email), m = (members || []).find((x) => x.email === e);
    if (!e) { toast('That Gmail is not complete. Check it first.', true); return; }
    if (m) saveMember(e, { teamIds: [...new Set([...(m.teamIds || []), t.id])] });
    else saveMember(e, { name: p.name || e, phone: p.phone || '', role: 'director', teamIds: [t.id], techLead: false, active: true, addedAt: Date.now() });
    toast((p.name || e) + ' can now see ' + t.name + ' tasks');
  };
  return (
    <Sheet title={t.name} onClose={onClose}>
      <Text label="Team name" value={t.name} onSave={(v) => up({ name: v })} />
      <Text label="Group or department (optional)" value={t.group} onSave={(v) => up({ group: v })} hint="For example CEC, Project department." />
      <Sec title="People" count={people.length ? String(people.length) : null} />
      <p class="small mute">Add as many people as the team has, each with a title you choose (Director, Assistant, Coordinator…). One person can be in several teams: add them in each.</p>
      {people.map((p, j) => (
        <div class="card flat" style="margin-top:10px" key={p.id || j}>
          <div class="g2">
            <Text label="Title" value={p.title} placeholder="Director, Assistant…" onSave={(v) => setP(j, { title: v })} />
            <Text label="Name" value={p.name} onSave={(v) => setP(j, { name: v })} />
          </div>
          <div class="g2">
            <Text label="WhatsApp number" type="tel" value={p.phone} onSave={(v) => setP(j, { phone: v })} />
            <Text label="Gmail (for access)" type="email" value={p.email} onSave={(v) => setP(j, { email: lower(v) })} />
          </div>
          <div class="row" style="margin-top:6px">
            <span class="small mute grow">{!p.email ? 'Add a Gmail to give access.' : access(p) === 'yes' ? '✓ Sees this team\'s tasks' : access(p) === 'other' ? 'Has the app, but not this team yet.' : 'Cannot sign in yet.'}</span>
            {isOwner && p.email && access(p) !== 'yes' && <button class="btn sm pri" onClick={() => give(p)}>{access(p) === 'other' ? 'Add to this team' : 'Give access'}</button>}
            <Confirm className="btn sm dng" onYes={() => up({ people: arr.del(people, j) })}>Remove</Confirm>
          </div>
        </div>
      ))}
      <div class="btns"><button class="btn" onClick={() => up({ people: [...people, { id: uid(), title: people.length ? '' : 'Director', name: '', phone: '', email: '' }] })}><Icon n="plus" />Add a person</button></div>
      <Confirm onYes={async () => { let n; try { n = await detachTeam(t.id, isOwner ? members : []); } catch (e) { toast('Connect to the internet first, then remove the team.', true); return; } save(arr.del(teams, i)); onClose(); toast(n ? plural(n, 'task') + ' kept, now with no team. Find them in All tasks under No team.' : 'Team removed'); }} confirmText="Tap again: remove team (its tasks stay, with no team)">Remove team</Confirm>
    </Sheet>
  );
}

/* ---------------- structure and decisions ---------------- */
function StructureEdit() {
  const { settings } = useApp();
  const st = settings.structure || [];
  const d = settings.decisions || {};
  const save = (v) => ss({ structure: v });
  return (
    <div>
      <Sec title="Reporting structure" />
      <p class="small mute" style="margin-top:-4px">Each part says who it reports to. Change it as the restructuring settles.</p>
      {st.map((x, i) => (
        <div class="card flat" style="margin-top:8px">
          <div class="g2">
            <Text label="Name" value={x.name} onSave={(v) => save(arr.set(st, i, { name: v }))} />
            <Select label="Reports to" value={x.reportsTo} onSave={(v) => save(arr.set(st, i, { reportsTo: v }))} options={[['', 'Nobody (top)'], ...st.filter((y) => y.id !== x.id).map((y) => [y.name, y.name])]} />
          </div>
          <Text label="Note" value={x.note} onSave={(v) => save(arr.set(st, i, { note: v }))} />
          <RowTools i={i} n={st.length} onMove={(i, dd) => save(arr.move(st, i, dd))} onDel={(i) => save(arr.del(st, i))} />
        </div>
      ))}
      <div class="btns"><button class="btn" onClick={() => save([...st, { id: uid(), name: 'New part', note: '', reportsTo: '' }])}>+ Add</button></div>
      <Sec title="Decision rights" />
      <p class="small mute" style="margin-top:-4px">One decision per line. Confirm these with the {roleName('leadership', settings)}.</p>
      <Text label="Operations decides alone" multiline value={d.alone} onSave={(v) => ss({ 'decisions.alone': v })} />
      <Text label="Needs the CEC" multiline value={d.cec} onSave={(v) => ss({ 'decisions.cec': v })} />
      <Text label={'Needs the ' + roleName('leadership', settings)} multiline value={d.setman} onSave={(v) => ss({ 'decisions.setman': v })} />
    </div>
  );
}

/* ---------------- event types and checklists ---------------- */

/**
 * Offers the owner the new standard checklists (one list that adapts to online, physical and hybrid).
 * Nothing changes until they choose. Their own types, and events already created, are never touched.
 */
export function ChecklistUpgrade() {
  const { settings, isOwner } = useApp();
  if (!isOwner || !settings || (settings.checklistVersion || 1) >= CHECKLIST_VERSION) return null;
  const n = upgradableTypes(settings.types);
  const done = (msg) => toast(msg);
  return (
    <div class="card upgrade">
      <div class="n">New checklists for online, physical and hybrid events</div>
      <p class="small mute" style="margin:6px 0 10px">
        One standard list that changes with the format: venue, safety, setup and close-out for physical events; platform, roles, tech
        rehearsal and replay for online events; both for hybrid. Replaces the checklists of the {plural(n, 'built-in type')}.
        Types you made yourself and events already created stay as they are.
      </p>
      <div class="btns" style="margin-top:0">
        <Confirm
          className="btn pri"
          confirmText="Tap again: use the new checklists"
          onYes={async () => { await ss({ types: upgradeTypes(settings.types), checklistVersion: CHECKLIST_VERSION }); done('New checklists in use'); }}
        >
          Use the new checklists
        </Confirm>
        <button class="btn" onClick={async () => { await ss({ checklistVersion: CHECKLIST_VERSION }); done('Kept your checklists'); }}>Keep mine</button>
      </div>
    </div>
  );
}
function TypesEdit() {
  const { settings } = useApp();
  const types = settings.types;
  const [open, setOpen] = useState(null);
  const save = (v) => ss({ types: v });
  return (
    <div>
      <ChecklistUpgrade />
      <p class="small mute">Each event copies its type's checklist when it's created, so changes here apply to new events. Every item says which formats it is for: an online event leaves out venue work, a physical event leaves out platform work, and a hybrid event gets both.</p>
      <div class="list">{types.map((t, i) => (
        <div class="li static">
          <button class="grow" style="text-align:left;background:none;border:0;padding:0;cursor:pointer;color:inherit" onClick={() => setOpen(t.id)}>
            <span class="t">{t.name}</span><div class="s">{t.format}{t.series ? ' · series' : ''} · {plural(t.checklist.reduce((a, p) => a + p.items.length, 0), 'item')} in {t.checklist.length} phases</div>
          </button>
          <RowTools i={i} n={types.length} onMove={(i, d) => save(arr.move(types, i, d))} />
        </div>
      ))}</div>
      <div class="btns">
        <button class="btn" onClick={() => { const t = { id: uid(), name: 'New type', format: 'Online', series: false, checklist: JSON.parse(JSON.stringify(types[0] ? types[0].checklist : [])) }; save([...types, t]); setOpen(t.id); }}>+ Add type</button>
        <Confirm className="btn" onYes={() => save(defaultTypes())} confirmText="Tap again: replace all types with the defaults">Reset to defaults</Confirm>
      </div>
      {open && <TypeSheet t={types.find((x) => x.id === open)} types={types} save={save} onClose={() => setOpen(null)} />}
    </div>
  );
}

function TypeSheet({ t, types, save, onClose }) {
  const { settings } = useApp();
  if (!t) return null;
  const i = types.findIndex((x) => x.id === t.id);
  const up = (v) => save(arr.set(types, i, v));
  const cl = t.checklist;
  const setCl = (c) => up({ checklist: c });
  return (
    <Sheet title={t.name} onClose={onClose}>
      <Text label="Type name" value={t.name} onSave={(v) => up({ name: v })} />
      <Select label="Usual format" value={t.format} onSave={(v) => up({ format: v })} options={settings.formats} />
      <Toggle label="Multi-day series" hint="A new event of this type starts with one daily session in its plan. Each day then gets its own leader, title, questions and reminder." on={!!t.series} onChange={(v) => up({ series: v })} />
      {cl.map((ph, pi) => (
        <div class="card flat" style="margin-top:12px">
          <div class="row"><input value={ph.name} style="font-weight:600" onChange={(e) => setCl(arr.set(cl, pi, { name: e.target.value }))} aria-label="Phase name" />
            <RowTools i={pi} n={cl.length} onMove={(i, d) => setCl(arr.move(cl, i, d))} onDel={(i) => setCl(arr.del(cl, i))} /></div>
          <div class="g2" style="margin-top:8px">
            <label class="f">Days from {ph.anchor === 'end' ? 'end' : 'start'}<input type="number" value={ph.offset} onChange={(e) => setCl(arr.set(cl, pi, { offset: +e.target.value || 0 }))} /></label>
            <label class="f">Counted from<select value={ph.anchor} onChange={(e) => setCl(arr.set(cl, pi, { anchor: e.target.value }))}><option value="start">Start date</option><option value="end">End date</option></select></label>
          </div>
          <p class="tiny mute" style="margin-top:-6px">Use minus for before: −28 is four weeks before.</p>
          {ph.items.map((it, ii) => (
            <div class="ck">
              <span class="grow"><input value={it.t} style="min-height:40px;padding:6px 8px" onChange={(e) => setCl(cl.map((p2, j) => (j !== pi ? p2 : { ...p2, items: arr.set(p2.items, ii, { t: e.target.value }) })))} aria-label="Item" />
                <label class="tiny mute row" style="gap:6px;margin-top:4px">
                  For
                  <select
                    class="for-sel"
                    value={itemFor(it)}
                    onChange={(e) => setCl(cl.map((p2, j) => (j !== pi ? p2 : { ...p2, items: arr.set(p2.items, ii, { f: e.target.value, p: undefined }) })))}
                    aria-label="Which formats this item is for"
                  >
                    {Object.entries(FOR).map(([k, label]) => <option value={k}>{label}</option>)}
                  </select>
                </label></span>
              <button class="icon" aria-label="Remove item" onClick={() => setCl(cl.map((p2, j) => (j !== pi ? p2 : { ...p2, items: arr.del(p2.items, ii) })))}><Icon n="trash" /></button>
            </div>
          ))}
          <button class="lnk" onClick={() => setCl(cl.map((p2, j) => (j !== pi ? p2 : { ...p2, items: [...p2.items, { t: 'New item', f: 'all' }] })))}>+ Add item</button>
        </div>
      ))}
      <div class="btns"><button class="btn" onClick={() => setCl([...cl, { id: uid(), name: 'New phase', offset: 0, anchor: 'start', items: [] }])}>+ Add phase</button></div>
      <Confirm onYes={() => { save(arr.del(types, i)); onClose(); }} confirmText="Tap again: delete this type">Delete type</Confirm>
    </Sheet>
  );
}

/* ---------------- formats and review areas ---------------- */
function Lists() {
  const { settings } = useApp();
  const f = settings.formats || [];
  const ra = settings.reviewAreas || [];
  return (
    <div>
      <Sec title="Formats" />
      <p class="small mute" style="margin-top:-4px">Keep "Online", "Physical" and "Hybrid": the app uses them to choose each event's checklist, venue fields and Meet roles. Any other format is treated as physical.</p>
      <div class="card" style="padding:2px 12px">{f.map((x, i) => (
        <div class="row" style="border-top:1px solid var(--line);padding:6px 0">
          <input value={x} onChange={(e) => ss({ formats: f.map((y, j) => (j === i ? e.target.value : y)) })} aria-label="Format" />
          <button class="icon" aria-label="Remove" onClick={() => ss({ formats: f.filter((_, j) => j !== i) })}><Icon n="trash" /></button>
        </div>
      ))}<button class="lnk" onClick={() => ss({ formats: [...f, 'New format'] })}>+ Add format</button></div>
      <Sec title="Review areas" />
      <p class="small mute" style="margin-top:-4px">What each event review rates, on the scale set in General.</p>
      <div class="card" style="padding:2px 12px">{ra.map((x, i) => (
        <div class="row" style="border-top:1px solid var(--line);padding:6px 0">
          <input value={x.name} onChange={(e) => ss({ reviewAreas: arr.set(ra, i, { name: e.target.value }) })} aria-label="Area" />
          <button class="icon" aria-label="Remove" onClick={() => ss({ reviewAreas: arr.del(ra, i) })}><Icon n="trash" /></button>
        </div>
      ))}<button class="lnk" onClick={() => ss({ reviewAreas: [...ra, { id: uid(), name: 'New area' }] })}>+ Add area</button></div>
    </div>
  );
}

/* ---------------- data ---------------- */
function Data() {
  const { settings } = useApp();
  const [busy, setBusy] = useState('');
  const [oldPrev, setOldPrev] = useState(null);
  const [restore, setRestore] = useState(null);
  const readJSON = (file) => file.text().then((t) => JSON.parse(t));
  const exp = async () => { setBusy('exp'); try { const d = await exportAll(); download('driven-command-backup-' + today() + '.json', 'application/json', JSON.stringify(d, null, 1)); patchDoc(P.settings, { lastBackup: Date.now() }); toast('Backup downloaded'); } catch (e) { toast('Export failed: ' + e.message, true); } setBusy(''); };
  return (
    <div>
      {settings.lastBackup ? <p class="small mute">Last backup: {new Date(settings.lastBackup).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p> : <div class="warn">No backup yet. Firebase keeps your data safe, but a monthly backup file is cheap insurance.</div>}
      <div class="btns"><button class="btn pri" disabled={!!busy} onClick={exp}><Icon n="download" />{busy === 'exp' ? 'Preparing…' : 'Download a full backup'}</button></div>
      <Sec title="Restore a backup" />
      <p class="small mute" style="margin-top:-4px">Writes everything from a Driven Command backup file back in. People and access are left as they are.</p>
      <label class="btn" style="cursor:pointer"><Icon n="upload" />Choose backup file<input type="file" accept="application/json,.json" hidden onChange={async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { setRestore(checkBackup(await readJSON(f))); } catch (err) { toast(err.message, true); }
        e.target.value = '';
      }} /></label>
      {restore && (
        <Sheet title="Restore this backup?" onClose={() => setRestore(null)}>
          <p>Made on <b>{new Date(restore.at).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</b>, with {plural(Object.keys(restore.docs).length, 'record')}.</p>
          <div class="warn err">Every event, task, session and team in the file goes back to how it was then. Changes made to them since are lost.</div>
          <Confirm className="btn pri block" confirmText="Tap again: restore over what is here" onYes={async () => {
            if (busy) return;
            if (!navigator.onLine) { toast('Connect to the internet first.', true); return; }
            setBusy('restore');
            try { const n = await importBackup(restore); toast(plural(n, 'record') + ' restored'); setRestore(null); } catch (err) { toast('Restore did not finish: ' + err.message, true); }
            setBusy('');
          }}>{busy === 'restore' ? 'Restoring. Keep this open…' : 'Restore'}</Confirm>
        </Sheet>
      )}
      <Sec title="Import from the old Operations Hub" />
      <p class="small mute" style="margin-top:-4px">In the old Hub, open Settings and tap Export backup. Then choose that file here. Programmes, checklists, tasks, day logs, attendance totals, reviews and finance come across. The old Hub isn't changed.</p>
      <label class="btn" style="cursor:pointer"><Icon n="upload" />Choose old Hub backup<input type="file" accept="application/json,.json" hidden onChange={async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { setOldPrev(convertOldHub(await readJSON(f), settings)); } catch (err) { toast(err.message, true); }
        e.target.value = '';
      }} /></label>
      {oldPrev && (
        <Sheet title="Import from Operations Hub" onClose={() => setOldPrev(null)}>
          <p>{plural(oldPrev.count, 'programme')} and {plural(oldPrev.tasks, 'task')} will be added.{oldPrev.teams.length > settings.teams.length ? ` ${plural(oldPrev.teams.length - settings.teams.length, 'team')} from the old Hub will be added to Teams.` : ''}</p>
          <p class="small mute">Old task owners come across as names. Pick the right person on each task to send WhatsApp messages.</p>
          <button class="btn pri block" disabled={busy === 'old'} onClick={async () => {
            setBusy('old');
            try { await runOps(oldPrev.ops); if (oldPrev.teams.length !== settings.teams.length) patchDoc(P.settings, { teams: oldPrev.teams }); toast('Imported ' + plural(oldPrev.count, 'programme')); setOldPrev(null); go('programmes'); }
            catch (err) { toast('Import failed: ' + err.message, true); }
            setBusy('');
          }}>{busy === 'old' ? 'Importing…' : 'Import'}</button>
        </Sheet>
      )}
      {DEMO && (<>
        <Sec title="Demo data" />
        <p class="small mute" style="margin-top:-4px">You're in demo mode. Everything is saved on this device only.</p>
        <Confirm onYes={() => { getEngine().wipe(); location.reload(); }} confirmText="Tap again: wipe demo data">Reset demo</Confirm>
      </>)}
    </div>
  );
}
