/*
  "Phone alerts" card: turn alerts on for this phone, send a test, and the
  phone settings that keep alerts arriving (battery savers on Tecno, Infinix
  and Xiaomi phones stop them otherwise).
*/
import { useState, useEffect } from 'preact/hooks';
import { useApp, Icon, Sec, toast } from '../ui.jsx';
import { useCol, usePrayers, homeDays } from '../lib/hooks.js';
import { alertState, refreshAlerts, isInstalled, turnOnAlerts, turnOffAlerts, requestTest, resetAlerts, needsTap, lastAlertAt, testResult, TEST_WAIT, isIphone } from '../lib/push.js';
import { sessionsFrom } from '../lib/sessions.js';
import { DEMO } from '../config.js';
import { personFor, whoFits } from '../lib/people.js';
import { firstName, lower, openWA, appUrl, fmtShort, iso } from '../lib/util.js';

const ANDROID_TIPS = [
  'Long-press the Chrome icon, tap App info, then Battery, and choose Unrestricted (or "Allow background activity").',
  'On Tecno and Infinix, open Phone Master and add Chrome to the protected or whitelist apps, so cleaning does not close it. If you see Auto-start management, switch Chrome on there.',
  'On Samsung, open Settings, Battery, Background usage limits, and make sure Chrome is not under Sleeping apps or Deep sleeping apps.',
  'On Xiaomi and Redmi, open App info for Chrome, switch Autostart on, and set Battery saver to No restrictions.',
  'Do not use "Force stop" on Chrome. Swiping it away is fine.',
  'Alerts arrive when your data is on. Switch data on before your session.'
];

const IPHONE_STEPS = [
  'Open this page in Safari.',
  'Tap the Share button, then "Add to Home Screen".',
  'Open Driven Command from the new icon on your Home Screen.',
  'Come back to this card and tap "Turn on". This needs iOS 16.4 or newer.'
];

function Steps({ list }) {
  return <ol class="small" style="margin:8px 0 0;padding-left:20px;line-height:1.5">{list.map((x) => <li>{x}</li>)}</ol>;
}

/* "Send a test" is a request the robot answers a little later, so the app remembers when it was asked. */
const TEST_KEY = 'dc-test-at';
const testAskedAt = () => { try { return Number(localStorage.getItem(TEST_KEY)) || 0; } catch (e) { return 0; } };
const clockOf = (ms) => { const d = new Date(ms); const h = d.getHours(); return ((h % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0') + (h >= 12 ? ' pm' : ' am'); };

/** Turning alerts on and off, shared by the home card and the Alerts page. */
function useAlerts() {
  const { email, name } = useApp();
  const [state, setState] = useState(alertState());
  const [busy, setBusy] = useState(false);
  const turnOn = async () => {
    setBusy(true);
    try {
      await turnOnAlerts({ email, name });
      setState('on');
      toast('Alerts are on for this phone.');
      if (!isIphone()) location.hash = '#/alerts';
    } catch (e) {
      if (e.message === 'blocked') setState('blocked');
      else if (e.message === 'not-now') toast('Alerts are still off. Tap "Turn on" again and choose Allow.', true);
      else if (/module/i.test(e.message)) { toast('Driven Command was updated. Opening the new version…'); setTimeout(() => location.reload(), 1200); }
      else toast(e.message || 'Could not turn alerts on. Try again.', true);
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async () => {
    setBusy(true);
    try {
      await turnOffAlerts();
      setState('off');
      toast('Alerts are off for this phone.');
    } finally {
      setBusy(false);
    }
  };
  const reset = async () => {
    setBusy(true);
    try {
      await resetAlerts({ email, name });
      setState('on');
      return true;
    } catch (e) {
      setState(alertState());
      toast('Could not reset alerts. Check your data connection and try again.', true);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { state, setState, busy, turnOn, turnOff, reset };
}

const card = (children) => <div class="card" style="margin:12px 0;padding:12px 14px">{children}</div>;
const head = (title, text, button) => (
  <div style="display:flex;align-items:center;gap:12px">
    <span style="color:var(--gold-ink)"><Icon n="bell" /></span>
    <span class="grow"><b>{title}</b><div class="small mute">{text}</div></span>
    {button}
  </div>
);

/** What a phone needs to do before alerts can work, or null when there is nothing to do. */
function Setup({ state, setState, busy, turnOn }) {
  const { email, name } = useApp();
  if (state === 'add-to-home') {
    return card(<>
      {head('Get alerts on this iPhone', 'iPhones only allow alerts for apps on the Home Screen.')}
      <Steps list={IPHONE_STEPS} />
    </>);
  }
  const checkAgain = () => {
    const now = alertState();
    setState(now);
    if (now === 'on') refreshAlerts({ email, name }); // blocking cancelled the old address
    if (now === 'blocked') toast('Still blocked on this phone. Follow the steps above, then close the app fully and open it again.', true);
  };
  if (state === 'blocked') {
    return card(<>
      {head('Alerts are blocked', 'This phone said no to alerts from Driven Command.')}
      <Steps list={isIphone() ? [
        'Open the iPhone Settings app, then Notifications.',
        'Find Driven Command in the list and switch on Allow Notifications.',
        'Come back here and tap the button below.'
      ] : [
        'In Chrome: tap the icon to the left of the web address, then Permissions or Notifications, and choose Allow.',
        'From the Home Screen icon: long-press it, tap App info, then Notifications, and allow them.',
        'Then reopen the app and tap "Turn on".'
      ]} />
      <button class="btn sm" style="margin-top:8px" onClick={checkAgain}>I've allowed them</button>
    </>);
  }
  if (state === 'unsupported') {
    if (isIphone() && isInstalled()) return card(head('Update your iPhone', 'Alerts need iOS 16.4 or newer. Open Settings, General, Software Update.'));
    return card(head('Alerts need Chrome', 'This browser cannot get alerts. Open the app in Chrome (Android) or Safari (iPhone).'));
  }
  if (state === 'off') {
    return (
      <div class="card gold" style="margin:12px 0;padding:12px 14px">
        {head('Turn on phone alerts', 'Know when you lead, when plans change, and when someone needs cover.',
          <button class="btn sm pri" disabled={busy} onClick={turnOn}>{busy ? 'One moment…' : 'Turn on'}</button>)}
      </div>
    );
  }
  return null;
}

/** On the home screen: a clear call to action until alerts are on, then one quiet line. */
export function AlertsCard() {
  const a = useAlerts();
  if (a.state === 'demo') return null;
  if (a.state === 'on' && needsTap()) {
    return (
      <div class="card gold" style="margin:12px 0;padding:12px 14px">
        {head('Your alerts may have stopped', 'An alert did not reach this phone. One tap fixes it.',
          <button class="btn sm pri" disabled={a.busy} onClick={async () => { if (await a.reset()) toast('Alerts are working again.'); }}>{a.busy ? 'One moment…' : 'Fix now'}</button>)}
      </div>
    );
  }
  if (a.state === 'on') {
    return (
      <a class="okline" href="#/alerts">
        <Icon n="check" size={16} /><span class="grow">Alerts are on for this phone</span><span class="small">Manage</span>
      </a>
    );
  }
  return <Setup {...a} />;
}

/** "Send a test", and then whether it arrived. If it did not, one tap gives the phone a fresh start. */
function TestAlert({ busy, reset, fix }) {
  const [asked, setAsked] = useState(testAskedAt());
  const [arrived, setArrived] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const check = () => { lastAlertAt().then(setArrived); setNow(Date.now()); };
    check();
    const timer = setInterval(check, 5000);
    return () => clearInterval(timer);
  }, []);

  const send = async () => {
    if (!navigator.onLine) { toast('You are offline. Switch data on, then send the test.', true); return; }
    const at = Date.now();
    requestTest();
    try { localStorage.setItem(TEST_KEY, String(at)); } catch (e) { /* private mode */ }
    setAsked(at);
    setNow(at);
  };
  const resetAndSend = async () => { if (await reset()) await send(); };
  /* opened from the "your alerts have stopped" email: repair at once, nothing to tap */
  useEffect(() => {
    if (!fix) return;
    location.replace('#/alerts');
    resetAndSend();
  }, []);

  const result = testResult(asked, arrived, now);
  if (result === 'waiting') {
    return <div class="note" style="margin-top:10px">Test requested at {clockOf(asked)}. It should arrive in a minute or two, and by {clockOf(asked + TEST_WAIT)} at the latest, even if you close the app.</div>;
  }
  if (result === 'missing') {
    return (
      <div class="warn" style="margin-top:10px">
        <b>The test did not arrive.</b>
        <div class="small" style="margin-top:4px">Check that your data is on, then reset alerts on this phone. A new test is sent straight after.</div>
        <div class="btns" style="margin-top:10px"><button class="btn sm pri" disabled={busy} onClick={resetAndSend}>{busy ? 'One moment…' : 'Reset alerts on this phone'}</button></div>
      </div>
    );
  }
  return (
    <>
      {result === 'arrived' && <div class="small" style="margin-top:10px;color:var(--good)"><b>Test received.</b> Alerts are working on this phone.</div>}
      <div class="btns" style="margin-top:10px"><button class="btn sm" disabled={busy} onClick={send}>Send a test</button></div>
    </>
  );
}

/* Google rings each person by their own calendar settings, so nothing the app or the robot sends can switch this on for them. */
const CALENDAR_STEPS = [
  'Open Google Calendar, then its menu, then Settings.',
  'Under your Gmail, tap Events. Add a notification 1 hour before and another 10 minutes before.',
  "In your phone's settings, allow notifications for Google Calendar."
];

/** The Alerts page (More → Alerts): test, phone settings, calendar reminders and the home screen icon. */
export function AlertsPage({ q = {} }) {
  const a = useAlerts();
  const iphone = isIphone();

  return (
    <div>
      <h1>Alerts</h1>
      <p class="small mute" style="margin:0 0 10px">Driven Command alerts you about your sessions, tasks, events and changes, even with the app closed.</p>

      {a.state === 'demo' && <div class="note">Alerts are not available in demo mode.</div>}
      <Setup {...a} />

      {a.state === 'on' && card(<>
        {head('Alerts are on', 'This phone gets your Driven Command alerts.')}
        <TestAlert busy={a.busy} reset={a.reset} fix={!!q.fix} />
        <div class="row" style="margin-top:10px;gap:16px;flex-wrap:wrap">
          <button class="lnk" disabled={a.busy} onClick={async () => { if (await a.reset()) toast('Alerts reset. Send a test to check.'); }}>Reset alerts on this phone</button>
          <button class="lnk mute" disabled={a.busy} onClick={a.turnOff}>Turn off alerts on this phone</button>
        </div>
      </>)}

      {a.state !== 'demo' && !iphone && (<>
        <Sec title="Make sure they arrive" />
        {card(<><div class="small mute">Some phones, especially Tecno, Infinix and Xiaomi, stop alerts to save battery. Do these once:</div><Steps list={ANDROID_TIPS} /></>)}
      </>)}

      <Sec title="Alerts without data" />
      {card(<>
        <div class="small mute">Driven Command alerts need internet. Google Calendar can remind you without it. Do this once:</div>
        <Steps list={CALENDAR_STEPS} />
        <div class="small" style="margin-top:10px">Your sessions are added to your Google Calendar by themselves, about 12 hours before they start. On the day, open yours, tap Yes and check that it shows a reminder. If not, add one there.</div>
        <div class="small" style="margin-top:8px"><b>Note:</b> some phone settings can stop Google Calendar from reminding you. If your data will be off, set a phone alarm too.</div>
      </>)}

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

const WEEK = 7 * 24 * 3600e3;

/** Who has alerts on, who does not, and whose phones have not opened the app for a week. Used on Today and on People. */
function alertCounts(members, tokens) {
  const active = members.filter((m) => m.active !== false);
  const phonesOf = (email) => tokens.filter((x) => lower(x.email) === lower(email));
  const withAlerts = active.filter((m) => phonesOf(m.email).length > 0);
  const without = active.filter((m) => phonesOf(m.email).length === 0);
  const quiet = withAlerts.filter((m) => phonesOf(m.email).every((x) => Date.now() - (x.seen || 0) > WEEK));
  return { active, withAlerts, without, quiet };
}

/** For owners on Today: how many people can be reached by phone alerts. Details are on People. */
export function AlertHealth() {
  const { members, isOwner } = useApp();
  const [tokens, ok] = useCol(DEMO ? null : 'pushTokens');
  if (DEMO || !ok) return null; // demo mode has no real phones
  const { active, withAlerts: on, quiet } = alertCounts(members, tokens);
  const all = on.length === active.length && !quiet.length;
  const text = (
    <>
      <span class="grow"><b>Phone alerts:</b> {on.length} of {active.length} people on{quiet.length ? ' · ' + quiet.length + ' not opened this week' : ''}</span>
      {isOwner && <span class="small">Who?</span>}
    </>
  );
  const cls = 'healthline' + (all ? ' good' : '');
  return isOwner ? <a class={cls} href="#/settings/people">{text}</a> : <div class={cls}>{text}</div>;
}

/**
 * For owners on Today: the 7:00 am alert goes out on every day someone leads prayer. When it has not reached a phone that had
 * alerts before, either this phone or the robot that sends them has stopped, and nobody else would notice.
 */
export function RobotQuiet({ isPrayerDay }) {
  const [last, setLast] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const h = setInterval(() => setNow(Date.now()), 60e3); return () => clearInterval(h); }, []);
  useEffect(() => { lastAlertAt().then(setLast); }, [now]);
  const brief = new Date(now).setHours(7, 0, 0, 0);
  if (!isPrayerDay || alertState() !== 'on' || !last || last >= brief || now < brief + 3600e3) return null;
  return (
    <a class="warn" href="#/alerts" style="display:block;color:inherit;text-decoration:none">
      <b>No morning alert reached this phone today.</b> Tap here and send a test. If the test does not come either, alerts may have stopped for everyone: the owner should check the robot in Apps Script, under Executions.
    </a>
  );
}

const DAY_MS = 24 * 3600e3;
const whenWas = (ms) => {
  const midnight = new Date().setHours(0, 0, 0, 0);
  const day = ms >= midnight ? 'today' : ms >= midnight - DAY_MS ? 'yesterday' : fmtShort(iso(new Date(ms)));
  return day + ', ' + clockOf(ms);
};

/* From this moment phones report each alert as it arrives. Before someone opens this version, theirs is only known up to their last visit. */
const REPORTS_SINCE = Date.parse('2027-01-01T20:30:00+01:00');

/** How one person's alerts stand, in words, with a colour, and when they last opened the app. The robot tells the owner separately the moment a phone stops. */
function phoneState(phones) {
  if (!phones.length) return { text: 'Not on yet', times: [], color: 'var(--bad)', ok: false };
  const seen = Math.max(...phones.map((x) => x.seen || 0));
  const got = Math.max(...phones.map((x) => x.got || 0));
  const times = [seen && 'Last opened ' + whenWas(seen), got && (seen < REPORTS_SINCE ? 'Last alert, up to that time: ' : 'Last alert received ') + whenWas(got)].filter(Boolean);
  if (Date.now() - seen > WEEK) return { text: 'App not opened for over a week', times, color: 'var(--warn)', ok: false };
  return { text: 'Alerts on', times, color: 'var(--good)', ok: true };
}

const alertsHelp = (name, isOn) =>
  'Hi ' + (firstName(name) || 'there') + ', ' +
  (isOn
    ? 'please open Driven Command so your phone alerts keep working: '
    : 'please turn on your Driven Command alerts so you do not miss a session. Open this, then tap Turn on: ') +
  appUrl() + '#/alerts';

/** For the owner, on People: everyone's alerts at a glance, and names on the plan that no alert can reach. */
export function AlertStatus() {
  const { members, everyone, full } = useApp();
  const [tokens] = useCol('pushTokens');
  const [progs] = useCol('programmes', [['published', '==', true]]);
  const [prayers] = usePrayers(homeDays(full));
  const { active, withAlerts } = alertCounts(members, tokens);

  const rows = active
    .map((m) => ({ m, state: phoneState(tokens.filter((x) => lower(x.email) === lower(m.email))) }))
    .sort((a, b) => a.state.ok - b.state.ok || (a.m.name || '').localeCompare(b.m.name || ''));

  const canGet = new Set(active.map((m) => lower(m.email)));
  const onPlan = new Map(sessionsFrom(progs, prayers, 14).map((s) => [lower(s.who) + '|' + s.email, s]));
  const unclear = [];
  const unreachable = [];
  onPlan.forEach((s) => {
    const p = personFor(s.who, s.email, everyone);
    if (p && canGet.has(p.email)) return;
    const fits = p ? [] : whoFits(s.who, everyone);
    if (fits.length > 1) unclear.push(s.who + ' (' + fits.map((x) => x.name).join(' or ') + ')');
    else unreachable.push(s.who);
  });

  return (
    <div class="phones" style="margin:16px 0">
      <Sec title="Phone alerts" count={withAlerts.length + ' of ' + active.length} />
      {unclear.length > 0 && <div class="warn"><b>Names that fit two people:</b> {[...new Set(unclear)].join(', ')}. Nobody is alerted until you write the full name on the rota or in the event's plan.</div>}
      {unreachable.length > 0 && <div class="warn"><b>On the plan but cannot get alerts:</b> {[...new Set(unreachable)].join(', ')}. Add them in People with an email, using the same name as on the rota.</div>}
      <div class="list">
        {rows.map(({ m, state }) => (
          <div class="li static" key={m.email}>
            <span class="grow"><span class="t">{m.name || m.email}</span><div class="state" style={{ color: state.color }}>{state.text}</div>{state.times.map((x) => <div class="s">{x}</div>)}</span>
            {!state.ok && m.phone && <button class="btn sm wa" onClick={() => openWA(m.phone, alertsHelp(m.name, state.text !== 'Not on yet'))}><Icon n="wa" />Message</button>}
          </div>
        ))}
      </div>
      <p class="small mute" style="margin-top:8px">If someone's phone stops receiving alerts, they are emailed how to fix it and you get an alert. "Last opened" shows only for people with alerts on.</p>
    </div>
  );
}
