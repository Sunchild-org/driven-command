import { useEffect, useState } from 'preact/hooks';
import { useApp, Icon, Text, Select, Sheet, Confirm, StatusBadge, toast } from '../ui.jsx';
import { TASK_STATUS } from '../lib/defaults.js';
import { P, addTask, saveTask, delTask, seeTask, taskContact, taskMessage, bundleMessage } from '../lib/model.js';
import { useDoc } from '../lib/hooks.js';
import { REPEATS, repeatLabel } from '../lib/tasksync.js';
import { firstName, fmtShort, rel, today, openWA, lower, clean, fmtDate, iso } from '../lib/util.js';
import { people } from '../lib/people.js';

export { people };

export const teamName = (settings, id) => (settings.teams.find((t) => t.id === id) || {}).name || '';

/** True when nobody can open this task in the app: the person has no access yet, or the team has nobody with access. Only known when the full member list is loaded (owner and co-owner). */
export const noApp = (t, members) => !!members.length && (t.assigneeEmail ? !members.some((m) => m.active !== false && lower(m.email) === t.assigneeEmail) : t.teamId ? !members.some((m) => m.active !== false && (m.teamIds || []).includes(t.teamId)) : true);

/** A task its person has not opened yet. Only counts when someone can open it: a named person with access (not you), or a team's director. */
export const notSeen = (t, email, members = []) => t.status !== 'done' && (t.createdAt || 0) > (t.seenAt || 0) && (t.assigneeEmail ? t.assigneeEmail !== email : !!t.teamId) && !noApp(t, members);

export function TaskRow({ t, onOpen, showEvent = true, track = false }) {
  const { settings, email, members } = useApp();
  const over = t.deadline && t.deadline < today() && t.status !== 'done';
  return (
    <button class="li" onClick={() => onOpen(t)}>
      <span class="grow">
        <span class="t" style={t.status === 'done' ? 'text-decoration:line-through;color:var(--mute)' : ''}>{t.title || 'Untitled task'}</span>
        <div class="s">
          {[t.assigneeName || teamName(settings, t.teamId), showEvent && t.programmeName].filter(Boolean).join(' · ')}
        </div>
        {t.flag && t.flag.open && <div class="small" style="color:var(--bad);margin-top:2px;overflow-wrap:anywhere">⚑ {t.flag.text}</div>}
        {t.repeat && <div class="tiny mute" style="margin-top:2px">↻ {repeatLabel(t.repeat)}</div>}
        {track && t.status !== 'done' && noApp(t, members) && <div class="tiny" style="margin-top:2px;color:var(--bad)">Not in anyone's app yet. Send it on WhatsApp.</div>}
        {track && notSeen(t, email, members) && <div class="tiny mute" style="margin-top:2px">Not seen yet</div>}
        {track && (t.notes || []).length > 0 && <div class="tiny mute" style="margin-top:2px">{(() => { const n = t.notes[t.notes.length - 1]; return '💬 ' + (n.by ? firstName(n.by) + ': ' : '') + n.text; })()}</div>}
      </span>
      <span style="text-align:right;flex:none">
        <StatusBadge s={t.status} />
        {t.deadline && <div class={'tiny ' + (over ? '' : 'mute')} style={over ? 'color:var(--bad);font-weight:600' : ''}>{over ? 'Overdue · ' : ''}{fmtShort(t.deadline)}</div>}
      </span>
    </button>
  );
}

export function TaskList({ tasks, empty, showEvent, onOpen, track }) {
  if (!tasks.length) return empty || null;
  return <div class="list">{tasks.map((t) => <TaskRow t={t} onOpen={onOpen} showEvent={showEvent} track={track} />)}</div>;
}

/** Sort: flagged, overdue, then by deadline, done last. */
export const taskSort = (a, b) => {
  const k = (t) => [t.status === 'done' ? 1 : 0, t.flag && t.flag.open ? 0 : 1, t.deadline || '9999'];
  const x = k(a), y = k(b);
  return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]);
};

/** Add or edit a task (owner view). */
export function TaskSheet({ task, programmes, defaults, onClose }) {
  const { settings, members, email, isOwner, full } = useApp();
  const ppl = people(settings, members);
  const isNew = !task;
  const [t, setT] = useState(task || { title: '', status: 'todo', deadline: '', teamId: '', assigneeEmail: '', assigneeName: '', programmeId: '', ...defaults });
  const [other, setOther] = useState(!!(t.assigneeName && !ppl.some((p) => p.name === t.assigneeName || (t.assigneeEmail && p.email === t.assigneeEmail))));
  const up = (v) => { const n = { ...t, ...v }; setT(n); if (!isNew) saveTask(t.id, v); };
  /* deleted on another phone while open here: a change now would bring back half a task */
  const [saved, isLoaded, , isLatest] = useDoc(isNew || !full ? null : P.task(t.id));
  const isDeleted = !isNew && full && isLoaded && isLatest && !saved;
  useEffect(() => { if (isDeleted) { toast('This task was just deleted.', true); onClose(); } }, [isDeleted]);
  const prog = (programmes || []).find((p) => p.id === t.programmeId);
  /* opening a task given to you is seeing it */
  useEffect(() => { if (!isNew && task.assigneeEmail === email && (task.createdAt || 0) > (task.seenAt || 0)) seeTask(task.id, email); }, []);
  /* a task passed to someone else is new for them: they get the "New" mark and the alert */
  const giveTo = (v) => up(isNew ? v : { ...v, seenAt: 0, createdAt: Date.now() });
  const pickPerson = (key) => {
    if (key === '__other') { setOther(true); up({ assigneeEmail: '', assigneeName: '' }); return; }
    setOther(false);
    const p = ppl.find((x) => (x.email || x.name) === key);
    if (!p) { up({ assigneeEmail: '', assigneeName: '' }); return; }
    giveTo({ assigneeEmail: p.email, assigneeName: p.name, teamId: t.teamId || p.teamId });
  };
  const pickProg = (id) => {
    const p = (programmes || []).find((x) => x.id === id);
    up({ programmeId: id, programmeName: p ? p.name : '', programmeDate: p ? p.start : '' });
  };
  const contact = taskContact(t, settings, members);
  const noNumber = 'no WhatsApp number for ' + (contact.name || 'this person') + ' yet.' + (isOwner ? ' Add it in People or Teams.' : ' The owner can add it in People or Teams.');
  const send = () => {
    if (!contact.phone) { toast(noNumber.replace(/^n/, 'N'), true); return; }
    openWA(contact.phone, taskMessage({ ...t, programmeName: prog ? prog.name : t.programmeName, programmeDate: prog ? prog.start : t.programmeDate }, settings, contact));
  };
  const create = (andSend) => {
    if (!clean(t.title)) { toast('Give the task a name first.', true); return; }
    addTask({ ...t, programmeName: prog ? prog.name : t.programmeName || '', programmeDate: prog ? prog.start : t.programmeDate || '', createdBy: email });
    if (andSend && contact.phone) send();
    toast(andSend && !contact.phone ? 'Task added, but ' + noNumber : 'Task added', andSend && !contact.phone);
    onClose();
  };
  const nameOf = (by) => (members.find((m) => m.email === lower(by)) || {}).name || by;
  const personKey = t.assigneeEmail || t.assigneeName;
  return (
    <Sheet title={isNew ? 'New task' : 'Task'} onClose={onClose}>
      <Text label="What needs doing" value={t.title} multiline rows={2} autoFocus={isNew} onSave={(v) => (isNew || clean(v)) && up({ title: v })} />
      {programmes && (
        <Select label="Event" value={t.programmeId} onSave={pickProg} options={[['', 'Not tied to an event'], ...(t.programmeId && !prog ? [[t.programmeId, t.programmeName || 'Its event']] : []), ...programmes.map((p) => [p.id, p.name || 'Untitled'])]} />
      )}
      <div class="g2">
        <Select label="Team" value={t.teamId} onSave={(v) => (t.assigneeEmail || t.assigneeName ? up : giveTo)({ teamId: v })} options={[['', 'No team'], ...settings.teams.map((x) => [x.id, x.name])]} />
        <Text label="Deadline" type="date" value={t.deadline} onSave={(v) => up({ deadline: v })} />
      </div>
      <Select label="Person responsible" value={other ? '__other' : personKey} onSave={pickPerson}
        options={[['', 'Team director (or nobody yet)'], ...ppl.map((p) => [p.email || p.name, p.name + (p.tag ? ' · ' + p.tag : '')]), ['__other', 'Someone else (type a name)']]} />
      {other && <Text label="Their name" value={t.assigneeName} onSave={(v) => up({ assigneeName: v, assigneeEmail: '' })} />}
      {!isNew || t.assigneeName || t.assigneeEmail || t.teamId ? (noApp(t, members) && <p class="small" style="color:var(--bad);margin:-4px 0 10px">{t.assigneeEmail ? (t.assigneeName || 'This person') + ' cannot open the app. ' + (isOwner ? 'Give them access in Settings, or send' : 'Send') + ' this on WhatsApp.' : t.teamId ? 'Nobody in this team has access to the app yet. Send this on WhatsApp.' : 'This will not appear in anyone\'s app. Send it on WhatsApp.'}</p>) : null}
      <div class="g2">
        <Select label="Status" value={t.status} onSave={(v) => up({ status: v })} options={TASK_STATUS} />
        <Select label="Repeats" value={t.repeat || ''} onSave={(v) => up({ repeat: v })} options={REPEATS} />
      </div>
      {t.repeat && <p class="small mute" style="margin:-4px 0 10px">When it is marked done, the next one is made with the next deadline{t.deadline ? '' : ' (counted from the day it is done, since there is no deadline)'}. It appears once you or the co-owner open the app. To stop, set this to Never.</p>}
      {!isNew && t.flag && t.flag.open && (
        <div class="warn err">
          <b>Problem flagged</b>{t.flag.by ? ' by ' + nameOf(t.flag.by) : ''}<div>{t.flag.text}</div>
          <button class="btn sm" style="margin-top:8px" onClick={() => up({ flag: { ...t.flag, open: false } })}><Icon n="check" />Mark resolved</button>
        </div>
      )}
      {!isNew && (t.notes || []).length > 0 && (
        <div class="note">{t.notes.map((n) => <div><b>{nameOf(n.by)}</b> · {fmtDate(iso(new Date(n.at)))}<div>{n.text}</div></div>)}</div>
      )}
      {isNew ? (
        <div class="btns">
          <button class="btn pri" onClick={() => create(false)}>Add task</button>
          <button class="btn wa" onClick={() => create(true)}><Icon n="wa" />Add and send</button>
        </div>
      ) : (
        <div class="btns">
          <button class="btn wa" onClick={send}><Icon n="wa" />WhatsApp {contact.name ? firstName(contact.name) : ''}</button>
          <Confirm onYes={() => { delTask(t.id); onClose(); }}>Delete</Confirm>
        </div>
      )}
      {!isNew && <p class="tiny mute">Changes save as you type.</p>}
    </Sheet>
  );
}

/** One WhatsApp message with all of a person's open tasks. */
export function sendBundle(person, tasks) {
  if (!person.phone) { toast('No WhatsApp number for ' + (person.name || 'this person') + ' yet.', true); return; }
  openWA(person.phone, bundleMessage(person.name, tasks));
}

export { rel };
