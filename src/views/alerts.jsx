/*
  "Phone alerts" card: turn alerts on for this phone, send a test, and the
  phone settings that keep alerts arriving (battery savers on Tecno, Infinix
  and Xiaomi phones stop them otherwise).
*/
import { useState } from 'preact/hooks';
import { useApp, Icon, Sec, toast } from '../ui.jsx';
import { useCol, usePrayers } from '../lib/hooks.js';
import { alertState, turnOnAlerts, turnOffAlerts, requestTest, isIphone } from '../lib/push.js';
import { sessionsFrom } from '../lib/sessions.js';
import { people } from '../lib/people.js';
import { today, addDays, lower, isMeIn, plural } from '../lib/util.js';

const ANDROID_TIPS = [
  'Long-press the Chrome icon, tap App info, then Battery, and choose Unrestricted (or "Allow background activity").',
  'On Tecno and Infinix, open Phone Master and add Chrome to the protected or whitelist apps, so cleaning does not close it.',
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

export function AlertsCard() {
  const { email, name } = useApp();
  const [state, setState] = useState(alertState());
  const [busy, setBusy] = useState(false);
  const [tips, setTips] = useState(false);

  if (state === 'demo') return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      await turnOnAlerts({ email, name });
      setState('on');
      setTips(!isIphone());
      toast('Alerts are on for this phone.');
    } catch (e) {
      if (e.message === 'blocked') setState('blocked');
      else if (e.message !== 'not-now') toast(e.message || 'Could not turn alerts on. Try again.', true);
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

  const test = async () => {
    await requestTest();
    toast('A test alert will arrive within about 5 minutes. You can close the app.');
  };

  const head = (title, text, button) => (
    <div style="display:flex;align-items:center;gap:12px">
      <span style="color:var(--gold)"><Icon n="bell" /></span>
      <span class="grow"><b>{title}</b><div class="small mute">{text}</div></span>
      {button}
    </div>
  );

  if (state === 'on') {
    return (
      <div class="card" style="margin:12px 0;padding:12px 14px">
        {head('Alerts are on', 'For your sessions, changes and covers, even with the app closed.',
          <button class="btn sm" onClick={test}>Send a test</button>)}
        <div class="btns" style="margin-top:8px">
          {!isIphone() && <button class="lnk" onClick={() => setTips(!tips)}>{tips ? 'Hide phone settings' : 'Make sure they arrive'}</button>}
          <button class="lnk mute" disabled={busy} onClick={turnOff}>Turn off</button>
        </div>
        {tips && <Steps list={ANDROID_TIPS} />}
      </div>
    );
  }

  if (state === 'add-to-home') {
    return (
      <div class="card" style="margin:12px 0;padding:12px 14px">
        {head('Get alerts on this iPhone', 'iPhones only allow alerts for apps on the Home Screen.')}
        <Steps list={IPHONE_STEPS} />
      </div>
    );
  }

  if (state === 'blocked') {
    return (
      <div class="card" style="margin:12px 0;padding:12px 14px">
        {head('Alerts are blocked', 'This phone said no to alerts from Driven Command.')}
        <Steps list={[
          'In Chrome: tap the icon to the left of the web address, then Permissions or Notifications, and choose Allow.',
          'From the Home Screen icon: long-press it, tap App info, then Notifications, and allow them.',
          'Then reopen the app and tap "Turn on".'
        ]} />
        <button class="btn sm" style="margin-top:8px" onClick={() => setState(alertState())}>I've allowed them</button>
      </div>
    );
  }

  if (state === 'unsupported') {
    return (
      <div class="card" style="margin:12px 0;padding:12px 14px">
        {head('Alerts need Chrome', 'This browser cannot get alerts. Open the app in Chrome (Android) or Safari (iPhone).')}
      </div>
    );
  }

  return (
    <div class="card" style="margin:12px 0;padding:12px 14px">
      {head('Turn on phone alerts', 'Know when you lead, when plans change, and when someone needs cover.',
        <button class="btn sm pri" disabled={busy} onClick={turnOn}>{busy ? 'One moment…' : 'Turn on'}</button>)}
    </div>
  );
}

const WEEK = 7 * 24 * 3600e3;

/**
 * For the owner, on People: who has alerts on, whose phone has gone quiet,
 * and who is on the plan but cannot get alerts at all (no email in People or Teams).
 */
export function AlertStatus() {
  const { members, settings } = useApp();
  const t = today();
  const [tokens] = useCol('pushTokens');
  const [progs] = useCol('programmes', [['published', '==', true]]);
  const [prayers] = usePrayers([['date', '>=', addDays(t, -1)]]);

  const active = members.filter((m) => m.active !== false);
  const phonesOf = (email) => tokens.filter((x) => lower(x.email) === lower(email));
  const withAlerts = active.filter((m) => phonesOf(m.email).length > 0);
  const without = active.filter((m) => phonesOf(m.email).length === 0);
  const quiet = withAlerts.filter((m) => phonesOf(m.email).every((x) => Date.now() - (x.seen || 0) > WEEK));

  const everyone = people(settings, members);
  const findPerson = (who) =>
    everyone.find((p) => lower(p.name) === lower(who)) || everyone.find((p) => p.name && isMeIn(who, p.name));
  const unreachable = [...new Set(
    sessionsFrom(progs, prayers, 14)
      .filter((s) => { const p = findPerson(s.who); return !p || !p.email; })
      .map((s) => s.who)
  )];

  const names = (list) => list.map((m) => m.name || m.email).join(', ');

  return (
    <div style="margin:16px 0">
      <Sec title="Phone alerts" count={withAlerts.length + ' of ' + active.length} />
      <div class="card" style="padding:12px 14px">
        <div class="small">{plural(withAlerts.length, 'person', 'people')} {withAlerts.length === 1 ? 'has' : 'have'} alerts on.</div>
        {without.length > 0 && <div class="small mute" style="margin-top:6px"><b>Not on yet:</b> {names(without)}. They turn them on from their home screen in the app.</div>}
        {quiet.length > 0 && <div class="small" style="margin-top:6px;color:var(--bad)"><b>Phone not seen for over a week:</b> {names(quiet)}. Their alerts may have stopped; ask them to open the app.</div>}
        {unreachable.length > 0 && <div class="small" style="margin-top:6px;color:var(--bad)"><b>On the plan but cannot get alerts:</b> {unreachable.join(', ')}. Add them with an email in People or Teams, using the same name as on the rota.</div>}
      </div>
    </div>
  );
}
