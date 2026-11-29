import { useApp, Icon } from '../ui.jsx';
import { signOut } from '../lib/auth.js';
import { roleLabel } from '../lib/defaults.js';
import { DEMO } from '../config.js';

export function More() {
  const { full } = useApp();
  const items = [
    ['teams', 'Teams', 'Directory, structure and decision rights', 'team'],
    ['library', 'Library', 'Lessons learned, how we run, message templates', 'lib'],
    ...(full ? [['settings', 'Settings', 'Teams, event types, people and access, backups', 'gear']] : []),
    ['account', 'Account', 'Your details and sign out', 'user']
  ];
  return (
    <div>
      <h1>More</h1>
      <div class="list" style="margin-top:12px">{items.map(([k, l, d, ic]) => (
        <a class="li" href={'#/' + k}><span style="color:var(--gold)"><Icon n={ic} /></span><span class="grow"><span class="t">{l}</span><div class="s">{d}</div></span><span class="chev"><Icon n="chev" /></span></a>
      ))}</div>
      <InstallHint />
    </div>
  );
}

function InstallHint() {
  if (matchMedia('(display-mode: standalone)').matches) return null;
  return (
    <div class="note" style="margin-top:18px">
      <b>Add Driven Command to your home screen</b> so it opens like an app. On Android Chrome: menu ⋮ → Add to Home screen. On iPhone Safari: Share → Add to Home Screen.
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
          <dt>Role</dt><dd>{roleLabel(member.role)}{member.techLead ? ' · Technical lead' : ''}</dd>
          {teams.length > 0 && <><dt>Teams</dt><dd>{teams.join(', ')}</dd></>}
          {member.phone && <><dt>WhatsApp</dt><dd>{member.phone}</dd></>}
        </dl>
      </div>
      <p class="small mute">To change your details or access, ask the Operations Director.</p>
      {!DEMO && <button class="btn block" onClick={signOut}>Sign out</button>}
      <p class="tiny mute center" style="margin-top:24px">Driven Command · {settings.org}</p>
    </div>
  );
}
