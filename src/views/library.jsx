import { useState } from 'preact/hooks';
import { NEWER_TEMPLATES } from '../lib/defaults.js';
import { useApp, Icon, Text, Seg, Empty, Confirm, toast, arr } from '../ui.jsx';
import { useDoc, useCol, useGroup } from '../lib/hooks.js';
import { P } from '../lib/model.js';
import { patchDoc } from '../lib/db.js';
import { uid, copyText, lower, fmtShort, plural } from '../lib/util.js';

export function Library() {
  const { full, leader } = useApp();
  const [tab, setTab] = useState(full || leader ? 'lessons' : 'procedures');
  return (
    <div>
      <h1>Library</h1>
      <p class="mute small" style="margin:0 0 12px">What Driven has learned, how each kind of event is run, and the messages you send most.</p>
      <Seg value={tab} onChange={setTab} options={[...(full || leader ? [['lessons', 'Lessons']] : []), ['procedures', 'How we run'], ...(full ? [['templates', 'Messages']] : [])]} />
      {tab === 'lessons' && <Lessons />}
      {tab === 'procedures' && <Procedures />}
      {tab === 'templates' && <Templates />}
    </div>
  );
}

function Lessons() {
  const { full } = useApp();
  const [progs] = useCol('programmes');
  const [privs] = useGroup('private');
  const [notes] = useGroup('notes');
  const [lib] = useDoc(P.library);
  const [q, setQ] = useState('');
  const pinned = (lib && lib.pinned) || [];
  const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const items = [];
  progs.forEach((p) => {
    const pv = privs.find((x) => x._path === P.priv(p.id));
    if (pv) {
      const rv = pv.review || {};
      lines(rv.keep).forEach((t) => items.push({ kind: 'Keep', t, p }));
      lines(rv.change).forEach((t) => items.push({ kind: 'Change', t, p }));
      (pv.issues || []).filter((x) => x.fix).forEach((x) => items.push({ kind: x.repeat ? 'Repeat issue' : 'Fix', t: x.fix, sub: x.issue, p, done: x.done }));
    }
    notes.filter((n) => n._path && n._path.startsWith('programmes/' + p.id + '/')).forEach((n) => { if (n.change) items.push({ kind: 'Team note', t: n.change, sub: n.teamName, p }); });
  });
  const key = (x) => x.p.id + '|' + x.t;
  const list = items.filter((x) => !q || lower(x.t + ' ' + (x.sub || '') + ' ' + x.p.name).includes(lower(q)))
    .sort((a, b) => (pinned.includes(key(b)) - pinned.includes(key(a))) || (b.p.start || '').localeCompare(a.p.start || ''));
  const pin = (k) => patchDoc(P.library, { pinned: pinned.includes(k) ? pinned.filter((x) => x !== k) : [...pinned, k] });
  const cls = { Keep: 'good', Change: 'warn', 'Repeat issue': 'bad', Fix: '', 'Team note': 'gold' };
  return (
    <div style="margin-top:12px">
      <p class="small mute">Pulled automatically from every review: what to keep, what to change, fixes from the issues log, and team notes. Pin the ones that matter most.</p>
      <input placeholder="Search lessons" value={q} onInput={(e) => setQ(e.target.value)} />
      {!list.length ? <div style="margin-top:12px"><Empty title="No lessons yet">They appear here as events are reviewed.</Empty></div> : (
        <div class="list" style="margin-top:12px">
          {list.map((x) => (
            <div class="li static">
              <span class="grow"><span class={'badge ' + cls[x.kind]}>{x.kind}</span>{pinned.includes(key(x)) && <span class="badge gold" style="margin-left:4px">Pinned</span>}
                <div class="t" style="margin-top:4px">{x.t}</div>
                <div class="s">{x.sub ? x.sub + ' · ' : ''}<a href={'#/programmes/' + x.p.id}>{x.p.name}</a>{x.p.start ? ' · ' + fmtShort(x.p.start) : ''}{x.done ? ' · fixed' : ''}</div></span>
              {full && <button class="icon" aria-label={pinned.includes(key(x)) ? 'Unpin' : 'Pin'} onClick={() => pin(key(x))} style={pinned.includes(key(x)) ? 'color:var(--gold-ink)' : ''}><svg viewBox="0 0 24 24" width="20" height="20" fill={pinned.includes(key(x)) ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z" /></svg></button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Procedures() {
  const { settings, full, isOwner } = useApp();
  const [lib] = useDoc(P.library);
  const pr = (lib && lib.procedures) || {};
  return (
    <div style="margin-top:12px">
      <p class="small mute">The standard way Driven runs each kind of event.{isOwner ? ' The checklist for each type is in Settings → Event types.' : ''}</p>
      {settings.types.map((t) => (
        <details class="card">
          <summary class="b6" style="cursor:pointer">{t.name}</summary>
          <div style="margin-top:10px">
            {full ? <Text multiline rows={8} value={pr[t.id]} placeholder="How this kind of event runs: roles, timings, what good looks like…" onSave={(v) => patchDoc(P.library, { ['procedures.' + t.id]: v })} />
              : <p class="small" style="white-space:pre-line">{pr[t.id] || 'Not written yet.'}</p>}
            <h3>Checklist phases</h3>
            <ul class="small" style="padding-left:20px;margin:0">{t.checklist.map((ph) => <li>{ph.name}: {plural(ph.items.length, 'item')}</li>)}</ul>
          </div>
        </details>
      ))}
    </div>
  );
}

function Templates() {
  const { settings, isOwner } = useApp();
  const tp = settings.templates || [];
  const save = (v) => patchDoc(P.settings, { templates: v });
  const missing = NEWER_TEMPLATES.filter((n) => !tp.some((t) => t.name === n.name));
  return (
    <div style="margin-top:12px">
      {isOwner && missing.length > 0 && <div class="note">New standard messages are available: {missing.map((m) => m.name).join(', ')}. <button class="lnk" onClick={() => save([...tp, ...missing.map((m) => ({ id: uid(), ...m }))])}>Add them</button></div>}
      <p class="small mute">Placeholders fill in automatically where the app uses them: {'{name}'}, {'{event}'}, {'{date}'}, {'{task}'}, {'{due}'}, {'{time}'}, {'{link}'}. Keep the names "New task", "Reminder", "Session reminder", "Prayer slot", "Team note request" and "Invite": the app looks for them.</p>
      {tp.map((t, i) => (
        <div class="card">
          {isOwner ? (<>
            <Text label="Name" value={t.name} onSave={(v) => save(arr.set(tp, i, { name: v }))} />
            <Text label="Message" multiline rows={5} value={t.text} onSave={(v) => save(arr.set(tp, i, { text: v }))} />
          </>) : (<><b>{t.name}</b><p class="small" style="white-space:pre-wrap">{t.text}</p></>)}
          <div class="btns">
            <button class="btn sm" onClick={async () => toast((await copyText(t.text)) ? 'Copied' : 'Could not copy', false)}><Icon n="copy" />Copy</button>
            <button class="btn sm wa" onClick={() => window.open('https://wa.me/?text=' + encodeURIComponent(t.text), '_blank', 'noopener')}><Icon n="wa" />Share</button>
            {isOwner && <Confirm className="btn sm dng" onYes={() => save(arr.del(tp, i))}>Delete</Confirm>}
          </div>
        </div>
      ))}
      {isOwner && <div class="btns"><button class="btn" onClick={() => save([...tp, { id: uid(), name: 'New message', text: '' }])}>+ Add a message</button></div>}
    </div>
  );
}
