import { useApp, Icon, Seg } from '../ui.jsx';
import { signOut } from '../lib/auth.js';
import { roleName } from '../lib/defaults.js';
import { DEMO } from '../config.js';
import { THEME_CHOICES, getChoice, setChoice, resolve } from '../lib/theme.js';
import { useState } from 'preact/hooks';

export function More() {
  const { full, leader, isOwner, settings } = useApp();
  const items = [
    ...(full || leader ? [['overview', 'Overview', full ? 'Progress and reports, the way ' + roleName('leadership', settings) + ' sees them' : 'Progress and reports, read only', 'chart']] : []),
    ...(full || leader ? [['tasks', 'All tasks', full ? 'Every task you have given, by person, team or event' : 'Every task, read only', 'tasks']] : []),
    ['teams', 'Teams', 'Directory, structure and decision rights', 'team'],
    ['library', 'Library', 'Lessons learned, how we run, message templates', 'lib'],
    ...(isOwner ? [['settings', 'Settings', 'Teams, event types, people and access, backups', 'gear']] : []),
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
          <dt>Role</dt><dd>{roleName(member.role, settings)}{member.techLead ? ' · Technical lead' : ''}</dd>
          {teams.length > 0 && <><dt>Teams</dt><dd>{teams.join(', ')}</dd></>}
          {member.phone && <><dt>WhatsApp</dt><dd>{member.phone}</dd></>}
        </dl>
      </div>
      <ThemePicker />
      <p class="small mute">To change your details or access, ask the Operations Director.</p>
      {!DEMO && <button class="btn block" onClick={signOut}>Sign out</button>}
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
