import { useApp, Icon, Seg, Confirm } from '../ui.jsx';
import { signOut } from '../lib/auth.js';
import { roleName } from '../lib/defaults.js';
import { DEMO } from '../config.js';
import { THEME_CHOICES, getChoice, setChoice, resolve } from '../lib/theme.js';
import { useEffect, useState } from 'preact/hooks';
import { onStatus } from '../lib/db.js';

export function More() {
  const { full, leader, isOwner, settings } = useApp();
  const items = [
    ...(full || leader ? [['overview', 'Overview', full ? 'Progress and reports, the way ' + roleName('leadership', settings) + ' sees them' : 'Progress and reports, read only', 'chart']] : []),
    ['alerts', 'Alerts', 'Phone alerts, a test, and the calendar backup', 'bell'],
    ['teams', 'Teams', 'Directory, structure and decision rights', 'team'],
    ['library', 'Library', 'Lessons learned, how we run, message templates', 'lib'],
    ...(isOwner ? [['settings', 'Settings', 'Teams, event types, people and access, backups', 'gear']] : []),
    ['account', 'Account', 'Your details and sign out', 'user']
  ];
  return (
    <div>
      <h1>More</h1>
      <div class="list" style="margin-top:12px">{items.map(([k, l, d, ic]) => (
        <a class="li" href={'#/' + k}><span style="color:var(--gold-ink)"><Icon n={ic} /></span><span class="grow"><span class="t">{l}</span><div class="s">{d}</div></span><span class="chev"><Icon n="chev" /></span></a>
      ))}</div>
    </div>
  );
}

/** Signing out clears this phone's copy of the data, so changes that have not been sent yet would be lost with it. */
export function SignOut() {
  const [st, setSt] = useState({ online: true, pending: 0 });
  const [busy, setBusy] = useState(false);
  useEffect(() => onStatus(setSt), []);
  const leave = () => { setBusy(true); signOut().catch(() => setBusy(false)); };
  if (busy) return <button class="btn block" disabled>Signing out…</button>;
  if (st.online && !st.pending) return <button class="btn block" onClick={leave}>Sign out</button>;
  return (
    <div class="warn">
      <b>{st.pending ? 'Some changes on this phone are not sent yet.' : 'You are offline.'}</b>
      <div class="small" style="margin:4px 0 10px">{st.pending ? 'Wait until the top says Synced, or they will be lost.' : 'Connect first, or alerts may keep coming to this phone after you leave.'}</div>
      <Confirm className="btn sm dng" confirmText={st.pending ? 'Tap again: lose them and sign out' : 'Tap again: sign out offline'} onYes={leave}>Sign out anyway</Confirm>
    </div>
  );
}

export function Account() {
  const { user, member, settings } = useApp();
  const teams = (member.teamIds || []).map((id) => (settings.teams.find((t) => t.id === id) || {}).name).filter(Boolean);
  return (
    <div>
      <a class="lnk" href="#/more">← More</a>
      <h1 style="margin-top:6px">{member.name || user.displayName}</h1>
      <div class="card" style="margin-top:12px">
        <dl class="kv">
          <dt>Email</dt><dd>{user.email}</dd>
          <dt>Role</dt><dd>{roleName(member.role, settings)}{member.techLead ? ' · Technical lead' : ''}</dd>
          {teams.length > 0 && <><dt>Teams</dt><dd>{teams.join(', ')}</dd></>}
          {member.phone && <><dt>WhatsApp</dt><dd>{member.phone}</dd></>}
        </dl>
      </div>
      <ThemePicker />
      <p class="small mute">To change your details or access, ask the Operations Director.</p>
      {!DEMO && <SignOut />}
      <p class="tiny mute center" style="margin-top:24px">Driven Command · {settings.org}</p>
    </div>
  );
}

/** Look of the app: Auto, Midnight or Daybreak. Saved on this phone only. */
function ThemePicker() {
  const [choice, setC] = useState(getChoice());
  const pick = (c) => { setChoice(c); setC(c); };
  const now = resolve(choice);
  const hint = {
    auto: 'Midnight from 6pm to 7am, Daybreak during the day. Right now: ' + (now === 'midnight' ? 'Midnight' : 'Daybreak') + '.',
    midnight: 'Dark all the time. Easy on the eyes at the early prayer.',
    daybreak: 'Light all the time. Best in bright sunlight.'
  }[choice];
  return (
    <div class="card" style="margin-top:12px">
      <h3>Look of the app</h3>
      <Seg value={choice} options={THEME_CHOICES} onChange={pick} />
      <p class="small mute" style="margin:10px 0 0">{hint} Saved on this phone only.</p>
    </div>
  );
}
