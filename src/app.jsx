import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { DEMO } from './config.js';
import { onUser, signIn, signOut, demoAs } from './lib/auth.js';
import { refreshAlerts, noteOpened, finishRenewal } from './lib/push.js';
import { onStatus, onError, getDoc, getFresh, patchDoc } from './lib/db.js';
import { NEWER_TEMPLATES, NEWER_TYPES, completeSettings } from './lib/defaults.js';
import { Safety } from './safety.jsx';
import { useDoc, useCol, useDocs, useRoute, go } from './lib/hooks.js';
import { pageFor, navFor, nextTrail, backFrom } from './lib/routes.js';
import { syncPlan, nextRepeat } from './lib/tasksync.js';
import { P, claimOwnership, savePriv } from './lib/model.js';
import { batch } from './lib/db.js';
import { DEMO_PEOPLE } from './lib/demo.js';
import { initials, lower, uid, teamPeople, today } from './lib/util.js';
import { Ctx, Icon, Toaster, toast, useApp } from './ui.jsx';
import { Today } from './views/today.jsx';
import { MyTasks } from './views/director.jsx';
import { YearPlan } from './views/year.jsx';
import { ProgrammeList, ProgrammeDetail } from './views/programmes.jsx';
import { Rhythms } from './views/rhythms.jsx';
import { Teams, TeamDetail } from './views/teams.jsx';
import { Library } from './views/library.jsx';
import { Settings } from './views/settings.jsx';
import { More, Account } from './views/more.jsx';
import { AlertsPage } from './views/alerts.jsx';
import { AllTasks } from './views/alltasks.jsx';
import { Overview } from './views/overview.jsx';
import { SessionNotice, CoverNotice } from './views/reminders.jsx';
import { people, withGmails } from './lib/people.js';

export function App() {
  const [user, setUser] = useState(undefined);
  useEffect(() => onUser(setUser), []);
  useEffect(() => onError(({ e, what }) => {
    const code = (e && e.code) || '';
    toast(/permission/.test(code) ? `${what}: you don't have access to that.` : `${what} failed. It will retry when you're back online.`, true);
  }), []);
  if (user === undefined) return <Splash><p>Loading…</p></Splash>;
  if (!user) return <SignIn />;
  return <Session user={user} />;
}

function Splash({ children }) {
  return (
    <div class="splash"><div class="box">
      <img class="wm big" src={import.meta.env.BASE_URL + 'logo.png'} alt="Driven" />
      <h1>COMMAND</h1>
      {children}
    </div></div>
  );
}

function SignIn() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const start = async () => {
    setBusy(true);
    setProblem('');
    const again = setTimeout(() => setBusy(false), 8000); // coming back without finishing: the button works again
    try { await signIn(); } catch (e) { setProblem(e.message || 'Sign-in failed. Try again.'); }
    clearTimeout(again);
    setBusy(false);
  };
  return (
    <Splash>
      <p>The operations command centre for Driven Ecclesia.</p>
      <button class="gbtn" disabled={busy} onClick={start}>
        <svg width="20" height="20" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        {busy ? 'Opening Google…' : 'Sign in with Google'}
      </button>
      {problem && <p class="warn err" role="alert" style="text-align:left">{problem}</p>}
      <Toaster />
    </Splash>
  );
}

function Session({ user }) {
  const [member, mOk] = useDoc(P.member(user.email));
  /* has anyone set this app up? undefined: still asking, 'offline': could not ask */
  const [boot, setBoot] = useState(undefined);
  const [attempt, setAttempt] = useState(0);
  const retry = () => { setBoot(undefined); setAttempt((n) => n + 1); };
  useEffect(() => {
    if (!mOk || member) return;
    getDoc(P.boot).then(setBoot).catch(() => setBoot('offline'));
  }, [mOk, member, attempt]);
  useEffect(() => {
    if (boot !== 'offline') return;
    addEventListener('online', retry);
    return () => removeEventListener('online', retry);
  }, [boot]);

  if (!mOk) return <Splash><p>Checking your access…</p></Splash>;
  if (member && member.active !== false) return <Shell user={user} member={member} />;
  if (member) {
    return (
      <Splash>
        <p>Your access is paused. You're signed in as <b>{user.email}</b>.</p>
        <p>Ask the Operations Director to turn it back on.</p>
        <button class="btn" onClick={signOut}>Use a different account</button>
      </Splash>
    );
  }
  if (boot === undefined) return <Splash><p>Checking your access…</p></Splash>;
  if (boot === 'offline') {
    return (
      <Splash>
        <p><b>No connection.</b> The first time on a phone, Driven Command needs the internet to check your access.</p>
        <button class="btn pri" onClick={retry}>Try again</button>
      </Splash>
    );
  }
  if (!boot) return <Claim user={user} />;
  return (
    <Splash>
      <p>You're signed in as <b>{user.email}</b>, but you haven't been given access yet.</p>
      <p>Ask the Operations Director to add this email in Driven Command.</p>
      <button class="btn" onClick={signOut}>Use a different account</button>
    </Splash>
  );
}

function Claim({ user }) {
  const [busy, setBusy] = useState(false);
  return (
    <Splash>
      <p>Nobody owns this Driven Command yet. If you're the Operations Director, claim it now. You'll be the owner, and you can invite everyone else.</p>
      <p class="small">Signed in as {user.email}</p>
      <button class="btn gold block" disabled={busy} onClick={async () => { setBusy(true); await claimOwnership(user); setBusy(false); }}>{busy ? 'Setting up…' : 'Claim as owner'}</button>
      <button class="btn block" style="margin-top:8px" onClick={signOut}>Sign out</button>
    </Splash>
  );
}

const NAV = {
  full: [['today', 'Today', 'today'], ['programmes', 'Events', 'prog'], ['rhythms', 'Prayer', 'rhythm'], ['tasks', 'Tasks', 'tasks'], ['more', 'More', 'more']],
  director: [['today', 'Home', 'today'], ['programmes', 'Events', 'prog'], ['rhythms', 'Prayer', 'rhythm'], ['more', 'More', 'more']],
  // The stored role key stays 'leadership' (existing people keep working); it is shown as Setman. Their Overview lives in More, like the owner's.
  leadership: [['today', 'Home', 'today'], ['programmes', 'Events', 'prog'], ['rhythms', 'Prayer', 'rhythm'], ['more', 'More', 'more']]
};

/* The suggestions every "who leads it" box offers: people in Teams and People. Typing any other name still works. */
function PeopleList() {
  const { everyone } = useApp();
  return <datalist id="people-list">{everyone.map((p) => <option value={p.name} />)}</datalist>;
}

function Shell({ user, member }) {
  const [saved, sOk] = useDoc(P.settings);
  const settings = useMemo(() => completeSettings(saved), [saved]); // what every page reads
  const route = useRoute();
  const trail = useRef([]);
  const role = member.role;
  const full = role === 'owner' || role === 'coowner';
  const isOwner = role === 'owner'; // a co-owner runs events and prayer; people, settings and deleting are the owner's
  const director = role === 'director';
  const leader = role === 'leadership';
  const leaderOn = leader; // Setman always has the overview; there is no on/off switch any more
  const doer = director || leader; // gets tasks, prayer slots and session notices like a director
  const [members] = useCol(full ? 'members' : null);
  // the owner's settings get any standard messages added in newer versions (Session reminder, Invite), so they are always in Library → Messages
  useEffect(() => {
    if (!isOwner || !saved || !Array.isArray(saved.templates)) return;
    const seen = saved.templatesSeen || [];
    const missing = NEWER_TEMPLATES.filter((n) => !seen.includes(n.name) && !saved.templates.some((t) => t.name === n.name));
    if (missing.length || NEWER_TEMPLATES.some((n) => !seen.includes(n.name))) patchDoc(P.settings, { templates: [...saved.templates, ...missing.map((m) => ({ id: uid(), ...m }))], templatesSeen: [...new Set([...seen, ...NEWER_TEMPLATES.map((n) => n.name)])] });
  }, [isOwner, saved && saved.templates && saved.templates.length]);
  // and the event types added later (Quick event)
  useEffect(() => {
    if (!isOwner || !saved || !Array.isArray(saved.types)) return;
    const seen = saved.typesSeen || [];
    const missing = NEWER_TYPES().filter((n) => !seen.includes(n.id) && !saved.types.some((t) => t.id === n.id));
    if (missing.length || NEWER_TYPES().some((n) => !seen.includes(n.id))) patchDoc(P.settings, { types: [...saved.types, ...missing], typesSeen: [...new Set([...seen, ...NEWER_TYPES().map((n) => n.id)])] });
  }, [isOwner, saved && saved.types && saved.types.length]);
  /* A Teams contact with no Gmail would be a second person to the robot, and neither gets alerts: fill it in from People. */
  useEffect(() => {
    if (!isOwner || !saved || !Array.isArray(saved.teams) || !members) return;
    const h = setTimeout(() => {
      const teams = withGmails(saved.teams, members);
      if (teams) patchDoc(P.settings, { teams });
    }, 5000); // not while a person is being added or removed
    return () => clearTimeout(h);
  }, [isOwner, saved && saved.teams, members]);
  /* the owner's phone ticks the checklist item / marks the fix in place when a task made from it is finished (last 30 days) */
  const cut30 = Math.floor((Date.now() - 30 * 864e5) / 864e5) * 864e5;
  const [recentT] = useCol(full ? 'tasks' : null, [['updatedAt', '>=', cut30]]);
  const doneT = recentT.filter((x) => x.status === 'done' && x.programmeId);
  const syncIds = [...new Set(doneT.map((x) => x.programmeId))];
  const syncPrivs = useDocs(syncIds.map((id) => P.priv(id)));
  useEffect(() => {
    if (!full || !doneT.length) return;
    const byId = {};
    syncIds.forEach((id) => { if (syncPrivs[P.priv(id)]) byId[id] = syncPrivs[P.priv(id)]; });
    /* this phone's copy only says there may be something to tick; what is saved comes from the newest one, or the other owner's work is lost */
    Object.keys(syncPlan(doneT, byId)).forEach(async (id) => {
      const newest = await getFresh(P.priv(id)).catch(() => null);
      const upd = newest && syncPlan(doneT, { [id]: newest })[id];
      if (upd) savePriv(id, upd);
    });
  }, [full, doneT.map((x) => x.id).join(), syncPrivs]);
  const [st, setSt] = useState({ online: true, pending: 0 });
  /* a finished repeating task gets its next copy from the owner's or co-owner's phone (directors cannot create tasks) */
  const repeatDue = recentT.filter((x) => x.status === 'done' && x.repeat && !x.nextId);
  useEffect(() => {
    if (!full) return;
    repeatDue.forEach(async (x) => {
      /* the other owner's phone may have made it already, so ask the server first */
      const newest = await getFresh(P.task(x.id)).catch(() => null);
      const n = newest && newest.status === 'done' && !newest.nextId && nextRepeat(newest, today());
      if (n) batch([{ op: 'set', path: P.task(n.id), data: n.data }, { op: 'patch', path: P.task(x.id), data: { nextId: n.id } }]);
    });
  }, [full, st.online, !st.pending, repeatDue.map((x) => x.id).join()]);
  useEffect(() => onStatus(setSt), []);
  // badge: new tasks for a director
  const [myTasks] = useCol(director || leader ? 'tasks' : null, [['assigneeEmail', '==', lower(user.email)]]);
  const fresh = director || leader ? myTasks.filter((t) => t.status !== 'done' && (t.createdAt || 0) > (t.seenAt || 0)).length : 0;

  /* Every name this person goes by: their account name plus how Teams lists them (same email). Used to find their sessions. */
  const myName = member.name || user.displayName || user.email;
  const names = useMemo(() => {
    const mail = lower(user.email), out = [myName];
    ((settings && settings.teams) || []).forEach((t) => teamPeople(t).forEach((p) => { if (p.name && lower(p.email) === mail && !out.includes(p.name)) out.push(p.name); }));
    return out;
  }, [myName, user.email, settings]);

  /* the + button hides while scrolling down and comes back on the way up */
  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      const y = scrollY;
      if (Math.abs(y - last) < 8) return;
      document.body.classList.toggle('scroll-down', y > last && y > 120);
      last = y;
    };
    addEventListener('scroll', onScroll, { passive: true });
    return () => removeEventListener('scroll', onScroll);
  }, []);

  /* a new page starts at the top, with its + button showing. Opening a tab inside the same page keeps your place. */
  const path = route.parts.join('/');
  useLayoutEffect(() => {
    scrollTo(0, 0);
    document.body.classList.remove('scroll-down');
  }, [path]);

  /* a screen left open overnight must not go on showing yesterday */
  const [day, setDay] = useState(today());
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible' && !document.querySelector('.scrim')) setDay(today()); };
    const timer = setInterval(check, 30e3);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, []);

  /* phone alerts: keep this phone's alert address fresh, and note when the app was last opened */
  useEffect(() => {
    const me = { email: user.email, name: myName };
    refreshAlerts(me);
    const finish = () => finishRenewal(me);
    const cameBack = () => {
      if (document.visibilityState !== 'visible') return;
      noteOpened(me);
      finish();
    };
    const timer = setInterval(finish, 20e3); // does nothing unless a renewal was cut short
    document.addEventListener('visibilitychange', cameBack);
    addEventListener('online', finish);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', cameBack);
      removeEventListener('online', finish);
    };
  }, [user.email]);

  /* everyone a name on the rota can mean. Directors cannot read the People list, so they know themselves and the Teams contacts. */
  const everyone = useMemo(
    () => people(settings || { teams: [] }, members && members.length ? members : [{ ...member, name: myName, email: user.email }]),
    [settings, members, member, myName, user.email]
  );

  const ctx = useMemo(() => ({
    user, member, settings: settings || null, role, full, isOwner, director, doer, leader, leaderOn, techLead: !!member.techLead,
    members: members || [], myTeams: member.teamIds || [], email: lower(user.email), name: myName, names, everyone
  }), [user, member, settings, members, everyone, names]);

  if (!sOk) return <Splash><p>Loading…</p></Splash>;
  if (!settings) return <Splash><p>Settings could not be loaded. Check your connection and try again.</p><button class="btn" onClick={() => location.reload()}>Retry</button></Splash>;
  const [sec, a, b] = route.parts;
  const page = pageFor(sec, { full, isOwner, leader });
  let view;
  if (page === 'today') view = full ? <Today /> : <MyTasks />;
  else if (page === 'overview') view = <Overview />;
  else if (page === 'tasks') view = <AllTasks />;
  else if (page === 'year') view = <YearPlan />;
  else if (page === 'programmes') view = a ? <ProgrammeDetail id={a} q={route.q} /> : <ProgrammeList q={route.q} />;
  else if (page === 'rhythms') view = <Rhythms q={route.q} />;
  else if (page === 'teams') view = a ? <TeamDetail id={a} /> : <Teams />;
  else if (page === 'library') view = <Library />;
  else if (page === 'settings') view = isOwner ? <Settings section={a} /> : <NoAccess />;
  else if (page === 'account') view = <Account />;
  else if (page === 'more') view = <More />;
  else if (page === 'alerts') view = <AlertsPage q={route.q} />;
  else view = <NoAccess />;

  const nav = NAV[full ? 'full' : director ? 'director' : 'leadership'];
  const navKey = navFor(page);
  trail.current = nextTrail(trail.current, { page, inner: a || '', href: location.hash || '#/' });
  const back = backFrom(trail.current, full ? 'Today' : 'Home');
  const syncState = !st.online ? 'off' : st.pending ? 'busy' : 'on';
  const syncText = !st.online ? (st.pending ? 'Offline · saved' : 'Offline') : st.pending ? 'Saving…' : 'Synced';

  return (
    <Ctx.Provider value={ctx}>
      {DEMO && <DemoSwitch user={user} />}
      <header class="top"><div class="in">
        <span class="brand"><img class="wm" src={import.meta.env.BASE_URL + 'logo.png'} alt="Driven" /><small>Command</small></span>
        <span class="sp" />
        <span class="pill" data-s={syncState} title={st.pending && !st.online ? 'Your changes are saved on this phone and will be sent when you are back online' : syncText}><i /><span class="ell">{syncText}</span></span>
        <button class="av" aria-label="Account" onClick={() => go('account')}>{user.photo ? <img src={user.photo} alt="" referrerpolicy="no-referrer" /> : initials(ctx.name)}</button>
      </div></header>
      <PeopleList />
      <main>
        {back && <a class="back noprint" href={back.href}><Icon n="chev" />{back.label}</a>}
        <Safety quiet page={path}><SessionNotice compact={page !== 'today'} /></Safety>
        <Safety quiet page={path}><CoverNotice /></Safety>
        <Safety page={path}><div key={day}>{view}</div></Safety>
      </main>
      <nav class="nav noprint" aria-label="Main"><div class="in">
        {nav.map(([k, l, ic]) => (
          <a href={'#/' + k} class={navKey === k ? 'on' : ''} aria-current={navKey === k ? 'page' : undefined}>
            <Icon n={ic} />{l}{k === 'today' && fresh > 0 && <span class="dot">{fresh}</span>}
          </a>
        ))}
      </div></nav>
      <Toaster />
    </Ctx.Provider>
  );
}

const NoAccess = () => <div class="empty"><b>Not available</b>This page isn't part of your view.</div>;

function DemoSwitch({ user, inline }) {
  const sel = (
    <select value={user.email} onChange={(e) => { const p = DEMO_PEOPLE.find((x) => x.email === e.target.value); demoAs({ uid: p.uid, email: p.email, displayName: p.displayName }); location.hash = '#/'; }}>
      {DEMO_PEOPLE.map((p) => <option value={p.email}>{p.displayName}</option>)}
    </select>
  );
  if (inline) return <p>Demo: view as {sel}</p>;
  return <div class="demo-bar noprint">Demo mode: saved on this phone only. View as {sel}</div>;
}
