import { todayItems, clockMins, clockIndex, liveDate, minutesOn, runningNow, finishState } from '../lib/plan.js';
import { hm, toMin, span, andList, clean } from '../lib/util.js';
import { prayerNow } from '../lib/prayernow.js';
import { isMySession } from '../lib/people.js';
import { useApp } from '../ui.jsx';
import { isMeIn } from './during.jsx';
import { useLinkedPrayer, usePrayers, useNow, homeDays } from '../lib/hooks.js';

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

/** The event-day card on everyone's home screen. priv is null for directors (they only see the published plan). */
/* the people leading an item: the first two names, then "+N" so a long list never fills the card */
const who = (w) => { const n = String(w || '').split(/,|&|\band\b|\+/i).map((x) => x.trim()).filter(Boolean); return n.length > 2 ? n.slice(0, 2).join(', ') + ' +' + (n.length - 2) : n.join(', '); };
export function LiveCard({ p: pIn, priv, me, href }) {
  const p = useLinkedPrayer(pIn);
  if (!runningNow(p, priv)) return null;
  const t = liveDate(p, priv);
  const pl = todayItems(p, priv, t);
  const items = pl.items;
  const live = priv && priv.live && priv.live.date === t ? priv.live : p.board && p.board.date === t ? p.board : null;
  const d = new Date();
  const s = dayState(items, live, minutesOn(t, d));
  const on = s.state === 'on';
  const mine = me ? items.filter((r, i) => i >= Math.max(s.cur, 0) && isMeIn(r.who, me) && s.state !== 'done') : [];
  const sub = s.state === 'done' ? (s.endedBy === 'tap' ? 'Ended ' + hm(s.endedAt) : 'Finished for today')
    : on ? 'Happening now'
    : 'Happening today';
  return (
    <a class={'evcard' + (on ? ' islive' : '')} href={href || '#/programmes/' + p.id} style="display:block;text-decoration:none;margin:14px 0 12px">
      <div class="top-row">
        <span class="grow"><span class="nm">{p.name}</span><span class="meta">{sub}</span></span>
        {on ? <span class="livebadge"><i></i>{pl.title ? 'LIVE · ' + pl.title : 'LIVE'}</span> : <span class="badge gold">{pl.title || (s.state === 'done' ? 'Done' : 'Today')}</span>}
      </div>
      {on && <div class="nowbig">{s.now.item}{s.now.who ? <small> · {s.now.who}</small> : null}</div>}
      {s.state !== 'done' && s.next && <div class="small meta" style="margin-top:8px">Next: {s.next.item}{who(s.next.who) ? ' · ' + who(s.next.who) : ''}{s.next.time ? ' at ' + hm(s.next.time) : ''}{inMin(s.until)}</div>}
      {on && s.behind >= 5 && <div class="behind">Running {s.behind} min behind</div>}
      {mine.length > 0 && <div class="small meta" style="margin-top:8px">You lead: {mine.map((r) => r.item + ' (' + hm(r.time) + ')').join(', ')}</div>}
    </a>
  );
}

/** Every prayer session that is on now, for the top of the home screens. `events` are the live events, which already show their own prayer. */
export function PrayerNow({ events = [] }) {
  const { email, names, everyone } = useApp();
  const [prayers] = usePrayers(homeDays());
  const now = new Date(useNow());
  const isMine = (l) => isMySession({ who: l.name, email: l.email }, email, names, everyone);
  const shown = prayers.filter((s) => !events.some((e) => e.id === s.programmeId));
  return shown.map((s) => {
    const on = prayerNow(s, now);
    return on && <PrayerCard session={s} on={on} isMine={isMine} />;
  });
}

function PrayerCard({ session, on, isMine }) {
  const { leads, until, next } = on;
  const leadingNow = leads.some(isMine);
  const nextUp = !leadingNow && !!next && next.leads.some(isMine);
  const namesOf = (list) => andList(list.map((l) => l.name));
  return (
    <a class="evcard islive" href={'#/rhythms?d=' + session.date} style="display:block;text-decoration:none;margin:14px 0 12px">
      <div class="top-row">
        <span class="grow">
          <span class="nm">{session.title || 'Prayer'}</span>
          <span class="meta">{span(session.start, session.end)}</span>
        </span>
        <span class="livebadge"><i></i>LIVE</span>
      </div>
      <div class="nowbig">{leads.length ? namesOf(leads) : 'Nobody is down to lead now'}</div>
      {leads.length > 0 && until && <div class="small meta">Leading until {hm(until)}</div>}
      {(leadingNow || nextUp) && <div class="yourturn">{leadingNow ? 'You are leading now' : "You're next, at " + hm(next.start)}</div>}
      {next && <div class="small meta" style="margin-top:8px">Next: {namesOf(next.leads)} at {hm(next.start)}</div>}
      {clean(session.host) && <div class="small meta" style="margin-top:4px">Host: {session.host}</div>}
      {clean(session.note) && <div class="small meta" style="margin-top:4px">{session.note}</div>}
    </a>
  );
}
