import { todayItems, clockMins, clockIndex, liveDate, minutesOn, runningNow, finishState } from '../lib/plan.js';
import { hm, toMin, andList, clean } from '../lib/util.js';
import { prayerNow, prayerSoon } from '../lib/prayernow.js';
import { focusText } from '../lib/focus.js';
import { isMySession } from '../lib/people.js';
import { useApp } from '../ui.jsx';
import { isMeIn } from './during.jsx';
import { usePrayers, useNow, homeDays } from '../lib/hooks.js';

/** Where the day stands: before the first item, running, or finished. Uses Live taps when we can see them, else the clock. */
export function dayState(items, live, nowMin) {
  const started = (live && live.started) || {};
  const tapped = items.map((r, i) => (started[r.id] ? i : -1)).filter((i) => i >= 0);
  let cur = tapped.length ? Math.max(...tapped) : -1;
  if (!tapped.length) cur = clockIndex(items, nowMin);
  const mins = clockMins(items);
  const now = cur >= 0 ? items[cur] : null;
  const next = items[cur + 1] || null;
  let state = now ? 'on' : 'before';
  /* over when someone tapped End, or 30 minutes after the expected end when nobody did (see finishState) */
  const fin = finishState(items, live, nowMin);
  if (fin.done) state = 'done';
  const nm = next ? mins[cur + 1] : null;
  const until = nm != null && nm >= nowMin ? nm - nowMin : null;
  const behind = now && started[now.id] && toMin(now.time) != null ? ((toMin(started[now.id]) - toMin(now.time) + 1440 + 720) % 1440) - 720 : 0;
  return { cur, now, next, state, until, behind, endedAt: fin.at, endedBy: fin.by };
}

const inMin = (u) => (u == null || u > 90 ? '' : u < 1 ? ' (in under a minute)' : ' (in ' + u + ' min)');
/* the people leading an item: the first two names, then "+N" so a long list never fills the card */
const who = (w) => { const n = String(w || '').split(/,|&|\band\b|\+/i).map((x) => x.trim()).filter(Boolean); return n.length > 2 ? n.slice(0, 2).join(', ') + ' +' + (n.length - 2) : n.join(', '); };
const namesOf = (leads) => andList(leads.map((l) => clean(l.name)));

/** Whether a prayer session is on the card now: it is on, or starts within 15 minutes. */
export const isOnCard = (session, now = new Date()) => !!(prayerNow(session, now) || prayerSoon(session, now));

/**
 * The one card at the top of every home screen: what is on now, event or prayer, with one row for each.
 * It is not there when nothing is on. `privOf` gives an event's own record to those who may read it;
 * directors see the published plan. `me` is this person's names, to show what they lead in an event.
 */
export function OnNow({ events, privOf = () => null, me, linkTo = (p) => '#/programmes/' + p.id }) {
  const { email, names, everyone, full } = useApp();
  const [prayers, prayersReady] = usePrayers(homeDays(full));
  const now = new Date(useNow());

  const eventRows = events.filter((p) => runningNow(p, privOf(p.id), now)).map((event) => {
    const linkedPrayer = prayers.filter((s) => s.programmeId === event.id);
    const p = { ...event, linkedPrayer, linkedReady: prayersReady };
    return { p, ...eventNow(p, privOf(p.id), now) };
  });
  /* an event that is on already shows its own prayer as part of its programme */
  const isShown = (s) => eventRows.some((e) => e.p.id === s.programmeId && e.day.state === 'on');
  const prayerRows = prayers.filter((s) => !isShown(s) && isOnCard(s, now)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  if (!eventRows.length && !prayerRows.length) return null;

  const isMine = (l) => isMySession({ who: l.name, email: l.email }, email, names, everyone);
  const showEvents = (list) => list.map((e) => <EventRow key={e.p.id} {...e} me={me} href={linkTo(e.p)} />);
  return (
    <section class="onnow" aria-label="On now">
      {showEvents(eventRows.filter((e) => e.day.state === 'on'))}
      {prayerRows.map((s) => <PrayerRow key={s.id} session={s} now={now} isMine={isMine} />)}
      {showEvents(eventRows.filter((e) => e.day.state !== 'on'))}
    </section>
  );
}

/** The small "On now" with a gold dot. The dot pulses a few times when it appears, then rests. */
export const NowMark = ({ children = 'On now' }) => <span class="nowmark"><i />{children}</span>;

/** How far the present hour or item has gone. */
const Progress = ({ part }) => (part == null ? null : <div class="nowline"><i style={{ width: Math.round(Math.min(1, Math.max(0, part)) * 100) + '%' }} /></div>);

/** An event's programme for today, and where it stands. */
function eventNow(p, priv, now) {
  const date = liveDate(p, priv, now);
  const plan = todayItems(p, priv, date);
  const live = priv && priv.live && priv.live.date === date ? priv.live : p.board && p.board.date === date ? p.board : null;
  const minute = minutesOn(date, now);
  const day = dayState(plan.items, live, minute);
  const times = clockMins(plan.items);
  const from = times[day.cur];
  const to = times[day.cur + 1];
  const part = day.state === 'on' && from != null && to > from && minute < to ? (minute - from) / (to - from) : null;
  return { day, part, items: plan.items, title: plan.title };
}

function EventRow({ p, day, part, items, title, me, href }) {
  const { state, now, next, cur, until, behind } = day;
  const isOn = state === 'on';
  const isDone = state === 'done';
  const mine = me && !isDone ? items.filter((r, i) => i >= Math.max(cur, 0) && isMeIn(r.who, me)) : [];
  const standing = isDone ? (day.endedBy === 'tap' ? 'Ended ' + hm(day.endedAt) : 'Finished for today') : 'Happening today';
  return (
    <a class={'nowrow' + (isOn ? ' on' : '')} href={href}>
      <div class="nowhead">
        <span class="what">{p.name}{title ? ' · ' + title : ''}</span>
        {isOn ? <NowMark /> : <span class="when">{standing}</span>}
      </div>
      {isOn && <div class="lead">{now.item}{now.who ? <small>{now.who}</small> : null}</div>}
      <Progress part={part} />
      {!isDone && next && <div class="more">Next: {next.item}{who(next.who) ? ' · ' + who(next.who) : ''}{next.time ? ' at ' + hm(next.time) : ''}{inMin(until)}</div>}
      {isOn && behind >= 5 && <div class="behind">Running {behind} min behind</div>}
      {mine.length > 0 && <div class="yours">You lead: {mine.map((r) => r.item + ' (' + hm(r.time) + ')').join(', ')}</div>}
    </a>
  );
}

function PrayerRow({ session, now, isMine }) {
  const on = prayerNow(session, now);
  const leads = (on || prayerSoon(session, now)).leads;
  const next = on && on.next;
  const followsOn = !!next && next.start === on.until;
  const focus = focusText(session.note);
  return (
    <a class={'nowrow' + (on ? ' on' : '')} href={'#/rhythms?d=' + session.date}>
      <div class="nowhead">
        <span class="what">{clean(session.title) || 'Prayer'}</span>
        {on ? <NowMark /> : <span class="when">Starts at {hm(session.start)}</span>}
      </div>
      <div class="lead">{leads.length ? namesOf(leads) : on ? 'No one is down to lead this hour' : 'No one is down to open'}</div>
      {on && <Progress part={on.part} />}
      {on && on.until && <div class="more">Until {hm(on.until)}{followsOn ? ', then ' + namesOf(next.leads) : ''}</div>}
      {next && !followsOn && <div class="more">Next: {namesOf(next.leads)} at {hm(next.start)}</div>}
      <YourTurn leads={leads} next={next} isOn={!!on} isMine={isMine} />
      {focus && <div class="more">Focus: {focus}</div>}
      {clean(session.host) && <div class="more">Host: {session.host}</div>}
    </a>
  );
}

function YourTurn({ leads, next, isOn, isMine }) {
  if (leads.some(isMine)) {
    const others = leads.filter((l) => !isMine(l));
    return <div class="yours">{isOn ? "You're leading" : 'You open'}{others.length ? ', with ' + namesOf(others) : ''}</div>;
  }
  if (next && next.leads.some(isMine)) return <div class="yours">You're next, at {hm(next.start)}</div>;
  return null;
}
