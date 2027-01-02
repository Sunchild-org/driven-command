/*
  Phone alerts: who gets which push, and when.

  Pure functions only (no Google services), so every rule here can be tested.
  The robot runs this on every full run (when something changed, when an alert comes due, and about every 10 minutes). Each run it works out every alert that
  *could* be due, then `dueNow` keeps only the ones whose time has come and that
  have not been sent yet. glue.js does the sending and remembers what was sent.

  The rules (agreed with Operations, Dec 2026):

  Who gets it: the email saved with the session, else the one person the name fits. A name that fits
  two people reaches neither; the owners are asked to write it in full. Only people with access get alerts.

  Leads
    - Sunday 6pm: "Your schedule this week".
    - Morning of the session (8am), or 8pm the evening before for a morning session: "Please confirm".
    - Not confirmed by 3 hours before: one nudge.
    - 1 hour before: "<session> begins at <time>", or "Your turn is at <time>" when others lead before them.
    - 10 minutes before their own turn: "You are on at <time>."
    (Wording always gives the clock time, so a slightly late alert is still true.)

  Hosts (Technical)
    - The same confirm ask, then 15 minutes before they should open the call.

  Owner, co-owner, Technical lead: only when something is wrong
    - 2 hours before the first unconfirmed session: one list of everyone not confirmed in the next 12 hours
      (Technical lead: hosts only). 45 minutes before: anyone still not confirmed.
    - A prayer session has no host 3 hours before.
    - Someone taps "Can't make it", and when someone covers for them.
    - Nobody has taken it over 30 minutes before.
    - 6pm the day before: a session, or an hour of one, that nobody leads.

  Every director
    - "X can't make it, first to tap takes it" from 1 hour before (the evening before for an early
      session), matching the cover banner in the app.

  Changes
    - Added to a session, removed from one, or its time moved.

  Events (Approved or later), for everyone, first day only
    - 7pm the evening before: what, when, where, and the team call time.
    - Physical event with a call time: 1 hour before the call time.
    - 30 minutes before it starts (skipped when a call time is set).
    - Owners: 9am two days before, if checklist items are still open.

  Tasks, to the person (or the team members) it is assigned to
    - A new task, straight away (held overnight).
    - Still not opened 24 hours later: one reminder.
    - 8am on the day it is due, if not done.
    - 9am the day after, if still not done: one overdue notice.
  Owners: a problem raised on a task, straight away.

  Digests
    - 7am daily brief: owners get the whole day; everyone else gets their own
      sessions and tasks (nothing is sent on an empty day).
    - Monday 8am: Setman gets the week ahead.
    - Saturday 5pm: a thank-you to everyone who led or hosted this week.

  Fewer interruptions
    - Several alerts of one kind for one person go out as one (see `bundled`).
    - Chasing (confirm, nudge, not confirmed, no host) stops from 10pm to 6am. For early sessions
      it happens the evening before.
    - Quiet hours (11pm to 6am): anything else about a session more than 8 hours away waits until
      morning. "Begins at" and "You are on" always go.
*/
import { sessionsFrom, atTime, minsOf, coverOpensAt, eveningBefore, leadGaps } from '../src/lib/sessions.js';
import { todayItems, clockMins, eventDates } from '../src/lib/plan.js';
import { people, personFor, whoFits } from '../src/lib/people.js';
import { withPrayerCovers, isForSession, isSuperseded, isMeIn, lower, clean, iso, addDays, splitNames, slotId } from '../src/lib/util.js';

export const HOST_EARLY_MIN = 15;
export const QUIET_FROM_HOUR = 23;
export const QUIET_TO_HOUR = 6;

const MIN = 60e3;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const CHANGE_WINDOW = 3 * DAY;
const AFTER_MIDNIGHT = 5; // before 5am still counts as the night before, in words and in the daily brief

/* ---------- wording helpers ---------- */

const pad = (n) => String(n).padStart(2, '0');

/** 22:00 → "10:00 pm", 21:45 → "9:45 pm" */
export function clock(ms) {
  const d = new Date(ms);
  const h = d.getHours();
  const m = d.getMinutes();
  const suffix = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return h12 + ':' + pad(m) + ' ' + suffix;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const startOfDay = (ms) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** "today", "tonight", "tomorrow" or a weekday like "Tuesday". */
export function dayWord(ms, now) {
  const days = Math.round((startOfDay(ms) - startOfDay(now)) / DAY);
  if (days === 0) return new Date(ms).getHours() >= 18 ? 'tonight' : 'today';
  if (days === 1) return 'tomorrow';
  return WEEKDAYS[new Date(ms).getDay()];
}

const isFarOff = (ms, now) => startOfDay(ms) - startOfDay(now) > 6.5 * DAY;

/** "10:00 pm tonight", "9:00 am tomorrow", "Tuesday at 10:00 pm", or "Tuesday 19 Jan at 10:00 pm" a week or more ahead. */
export function when(ms, now) {
  const day = dayWord(ms, now);
  if (day === 'tomorrow' && new Date(ms).getHours() < AFTER_MIDNIGHT) return clock(ms) + ', after midnight tonight';
  const isNear = day === 'today' || day === 'tonight' || day === 'tomorrow';
  if (isNear) return clock(ms) + ' ' + day;
  const d = new Date(ms);
  return day + (isFarOff(ms, now) ? ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] : '') + ' at ' + clock(ms);
}

/** The same inside a sentence: "at 10:00 pm tonight", "on Tuesday at 10:00 pm". */
export const atWhen = (ms, now) => (/^\d/.test(when(ms, now)) ? 'at ' : 'on ') + when(ms, now);

/* ---------- reading the data ---------- */

/** Chasing people stops from 10pm to 6am. */
const isChaseQuiet = (ms) => { const h = new Date(ms).getHours(); return h >= 22 || h < 6; };
/** When to chase: the usual moment, or an hour of the evening before when that moment falls in the night. */
const chaseTime = (ms, hour, min = 0) => (isChaseQuiet(ms) ? eveningBefore(ms, hour, min) : ms);

/** When the "please confirm" ask goes out: 8am on the day, or 8pm the evening before a morning session. */
export function askTime(at) {
  const d = new Date(at);
  if (d.getHours() >= 12) {
    d.setHours(8, 0, 0, 0);
  } else {
    d.setDate(d.getDate() - 1);
    d.setHours(20, 0, 0, 0);
  }
  return d.getTime();
}

function makeContext(data, now) {
  const settings = data.settings || { teams: [] };
  const members = (data.members || []).filter((m) => m.active !== false);
  const everyone = people(settings, members);

  const hasAccess = new Set(members.map((m) => lower(m.email)));
  /* who a name means, and only if they can sign in: someone paused or removed gets nothing, even if Teams still lists them */
  const reach = (name, email) => {
    const person = personFor(name, email, everyone);
    if (!person) return { email: '', unclear: whoFits(name, everyone).length > 1 };
    return { email: hasAccess.has(person.email) ? person.email : '', unclear: false };
  };

  const emailsOf = (test) => members.filter(test).map((m) => lower(m.email)).filter(Boolean);
  const managers = emailsOf((m) => m.role === 'owner' || m.role === 'coowner');
  const techLeads = emailsOf((m) => m.techLead === true);
  const coverers = emailsOf((m) => m.role === 'director'); // not Setman: he is not asked to take sessions over
  const all = emailsOf(() => true);

  const prayers = (data.prayers || []).map(withPrayerCovers);
  /* prayer from the rota that belongs to an event is part of its programme, as it is in the app */
  const progs = (data.progs || [])
    .filter((p) => p.published === true)
    .map((p) => ({ ...p, linkedPrayer: prayers.filter((s) => s.programmeId === p.id) }));
  const confirmations = data.confirmations || [];

  const covers = [];
  [...(data.progs || []), ...(data.prayers || [])].forEach((doc) => {
    Object.entries(doc.covers || {})
      .filter(([, c]) => c && c.name && !isSuperseded(doc.covers, c))
      .forEach(([key, c]) => covers.push({ ...c, key }));
  });

  const newestFirst = confirmations.slice().sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0)); // the last thing they said counts
  const sessions = sessionsFrom(progs, prayers, 8)
    .filter((s) => s.at.getTime() > now - HOUR)
    .map((s) => {
      const { email, unclear } = reach(s.who, s.email);
      const answer = email
        ? newestFirst.find((c) => lower(c.email) === email && c.date === s.date && isForSession(c, s))
        : null;
      /* taking a session over is a yes, also after an earlier no */
      const taken = email && covers.find((c) => lower(c.email) === email && c.date === s.date && isForSession(c, s));
      const isYes = taken && (!answer || Number(taken.at) > Number(answer.at));
      return {
        ...s,
        at: s.at.getTime(),
        email,
        unclear,
        isHost: s.isHost === true,
        status: isYes ? 'ready' : answer ? answer.status : ''
      };
    });

  /* who said no, also earlier in the week (read on Saturdays, for the thank-you) */
  const answers = [...confirmations, ...(data.pastAnswers || [])];
  const saidNo = (email, date, itemIds) => answers.some((c) => c.status === 'cant' && lower(c.email) === email && c.date === date && itemIds.includes(c.itemId));

  const tasks = data.tasks || [];
  const setmen = emailsOf((m) => m.role === 'leadership');
  return { now, settings, members, managers, techLeads, coverers, setmen, all, progs, tasks, reach, sessions, covers, confirmations, saidNo, rawPrayers: data.prayers || [] };
}

/**
 * The id the robot remembers an alert by. It holds the start time, so a session that moves gets its
 * alerts again at the new time. `old` is the id used before that, so nothing already sent is repeated.
 */
const timed = (kind, s) => ({ id: kind + '|' + s.key + '|' + s.at, old: kind + '|' + (s.oldKey || s.key) });
/**
 * The "please confirm" ask goes out once for each date, whatever the time. A session moved to another date is asked about again:
 * `oldFrom` is how far back an ask under the old id still counts as this one.
 */
const askIdOf = (key, date) => 'ask|' + key + '|' + date;
const askOf = (s) => ({ id: askIdOf(s.key, s.date), old: 'ask|' + (s.oldKey || s.key), oldFrom: askTime(s.at) - CHANGE_WINDOW });

const without = (list, ...emails) => list.filter((e) => e && !emails.includes(e));

/* ---------- the alert rules ---------- */

const doing = (s) => (s.isHost ? 'hosting ' : 'leading ') + s.event;

function sessionAlerts(ctx) {
  const out = [];
  ctx.sessions.forEach((s) => {
    if (!s.email || s.status === 'cant' || s.at <= ctx.now - 5 * MIN) return;
    const base = { to: [s.email], sessionAt: s.at, url: '#/' };
    const join = s.at - HOST_EARLY_MIN * MIN;
    const time = atWhen(s.at, ctx.now);

    if (s.status !== 'ready') {
      const chase = { ...base, until: s.at - HOUR, chase: true, line: doing(s) + ' ' + time };
      const name = s.isHost ? 'hosting ' + s.event : s.title;
      out.push({ ...chase, ...askOf(s), kind: 'ask', from: askTime(s.at),
        title: 'Please confirm: ' + name,
        body: s.isHost
          ? 'You are hosting ' + time + '. Please open the call by ' + clock(join) + ' and confirm your availability in Driven Command.'
          : 'You are leading ' + time + '. Please confirm your availability in Driven Command.' });
      out.push({ ...chase, ...timed('nudge', s), kind: 'nudge', from: chaseTime(s.at - 3 * HOUR, 21), afterAsk: askOf(s).id, afterAskOld: askOf(s).old, afterAskOldFrom: askOf(s).oldFrom,
        title: 'Reminder: ' + name,
        body: 'You have not yet confirmed. You are ' + (s.isHost ? 'hosting' : 'leading') + ' ' + time +
          '. Please confirm, or let us know if you cannot make it.' });
    }

    if (s.isHost) {
      out.push({ ...base, ...timed('join', s), from: join - 15 * MIN, until: join + 5 * MIN,
        title: 'Please open the call at ' + clock(join),
        body: 'You are hosting ' + s.event + ' at ' + clock(s.at) + '. Please have the call ready before the leads arrive.' });
      return;
    }
    out.push({ ...base, ...timed('h1', s), from: s.at - HOUR, until: s.at - 10 * MIN,
      title: s.isTurn ? 'Your turn is at ' + clock(s.at) : s.title + ' begins at ' + clock(s.at),
      body: (s.isTurn ? s.title + '. ' : 'You are leading. ') + 'Please make sure your data and battery are sufficient.' });
    out.push({ ...base, ...timed('m10', s), from: s.at - 10 * MIN, until: s.at + 5 * MIN,
      title: 'You are on at ' + clock(s.at),
      body: s.title + '. Please be ready to begin.' });
  });
  return out;
}

/** One alert per person it goes to, so each person's can be grouped with their others. */
const forEach = (emails, alert) => [...new Set(emails)].map((email) => ({
  ...alert,
  id: alert.id + '|' + email,
  to: [email],
  ...(alert.afterAsk ? { afterAsk: alert.afterAsk + '|' + email } : {})
}));

/** Nobody has confirmed: the owner and co-owner hear, and the Technical lead for hosts. Once early, once when it is close. */
function escalations(ctx) {
  const touched = new Map(ctx.rawPrayers.map((p) => ['prayers/' + p.id, Number(p.updatedAt || p.createdAt) || 0]));
  return ctx.sessions
    .filter((s) => s.status === '' && s.at > ctx.now)
    .flatMap((s) => {
      const to = without([...ctx.managers, ...(s.isHost ? ctx.techLeads : [])], s.email);
      const role = s.isHost ? 'hosting' : 'leading';
      const advice = s.email ? 'You may wish to follow up.'
        : s.unclear ? 'That name fits more than one person, so nobody was alerted. Please choose the full name on the rota.'
        : 'They cannot receive alerts. Please add their email under People.';
      const base = { sessionAt: s.at, url: '#/reminders', until: s.at, chase: true,
        line: s.who + (s.isHost ? ' (host)' : '') + ' ' + atWhen(s.at, ctx.now) };
      const justSet = (touched.get(s.ref) || 0) + 15 * MIN; // give someone just added a moment to answer
      return [
        ...forEach(to, { ...base, ...timed('esc', s), kind: 'esc', from: Math.max(chaseTime(s.at - 2 * HOUR, 21, 30), justSet),
          title: 'Awaiting confirmation: ' + s.who,
          body: s.who + ' has not yet confirmed ' + role + ' ' + s.event + ' ' + atWhen(s.at, ctx.now) + '. ' + advice }),
        /* `afterAsk`: only when the first notice went out at least an hour ago */
        ...forEach(to, { ...base, id: 'late|' + s.key + '|' + s.at, kind: 'late', afterAsk: timed('esc', s).id, afterAskOld: timed('esc', s).old, from: Math.max(s.at - 45 * MIN, justSet),
          title: 'Still not confirmed: ' + s.who,
          body: s.who + ' is ' + role + ' ' + s.event + ' at ' + clock(s.at) + '. ' + (s.email ? 'Please call them, or find someone to cover.' : advice) })
      ];
    });
}

/** A prayer session with no host 3 hours before. */
function missingHosts(ctx) {
  return ctx.rawPrayers.map(withPrayerCovers)
    .filter((p) => !clean(p.host) && minsOf(p.start) != null)
    .map((p) => ({ p, at: atTime(p.date, minsOf(p.start)).getTime() }))
    .filter(({ at }) => at > ctx.now)
    .flatMap(({ p, at }) => forEach([...ctx.techLeads, ...ctx.managers], {
      id: 'nohost|' + p.id + '|' + at, old: 'nohost|' + p.id, kind: 'nohost', chase: true,
      sessionAt: at, url: '#/rhythms', from: chaseTime(at - 3 * HOUR, 20), until: at,
      line: (clean(p.title) || 'Prayer') + ' ' + atWhen(at, ctx.now),
      title: 'Host needed: ' + (clean(p.title) || 'Prayer'),
      body: 'The session ' + atWhen(at, ctx.now) + ' has no host assigned. Please assign one under Prayer.'
    }));
}

/** From 6pm the day before: a prayer session, or an hour of one, that nobody leads. */
function missingLeads(ctx) {
  return ctx.rawPrayers.map(withPrayerCovers).flatMap((p) => {
    const start = minsOf(p.start);
    if (start == null) return [];
    const title = clean(p.title) || 'Prayer';
    return leadGaps(p).flatMap((gap) => {
      const mins = minsOf(gap.start);
      const at = atTime(p.date, mins < start ? mins + 1440 : mins).getTime(); // an hour after midnight belongs to the night it is on
      if (at <= ctx.now) return [];
      return forEach(ctx.managers, {
        id: 'nolead|' + p.id + '|' + at, kind: 'nolead', chase: true, sessionAt: at, url: '#/rhythms',
        from: startOfDay(atTime(p.date, start).getTime()) - 6 * HOUR, until: at,
        line: title + ' ' + atWhen(at, ctx.now),
        title: 'Lead needed: ' + title,
        body: (gap.all ? 'The session ' : 'The part ') + atWhen(at, ctx.now) + ' has nobody leading. Please assign someone under Prayer.'
      });
    });
  });
}

/** "Can't make it": the owner and co-owner hear at once; everyone who can cover hears when the banner opens. */
function cantMakeIt(ctx) {
  const out = [];
  ctx.confirmations.filter((c) => c.status === 'cant').forEach((c) => {
    const isTheirs = (x) => (x.email ? x.email === lower(c.email) : isMeIn(x.who, [c.name]));
    const s = ctx.sessions.find((x) => x.date === c.date && isForSession(c, x) && isTheirs(x));
    if (!s || s.at <= ctx.now || s.status === 'ready') return; // already covered (the name changed) or over
    const who = clean(c.name) || 'Someone';
    const verb = s.isHost ? 'host' : 'lead';
    /* the time of the answer is in the id: saying no, yes and no again is heard again */
    const said = Number(c.at) || 0;
    const idOf = (kind, tail) => ({ id: kind + '|' + c.id + '|' + said + '|' + tail, old: kind + '|' + c.id + '|' + tail, oldFrom: said });
    out.push({
      ...idOf('cant', 'mgr'), needsSomeone: true, to: without(ctx.managers, lower(c.email)), sessionAt: s.at, url: '#/reminders',
      from: Number(c.at) || ctx.now, until: s.at,
      title: 'Cover needed: ' + s.title,
      body: who + ' is unable to ' + verb + ' ' + atWhen(s.at, ctx.now) + '. Please arrange cover.'
    });
    /* still here means nobody has taken it: say so once more while there is time to act */
    out.push({
      ...idOf('nocover', s.at), needsSomeone: true, to: without(ctx.managers, lower(c.email)), sessionAt: s.at, url: '#/reminders',
      from: Math.max(s.at - 30 * MIN, (Number(c.at) || 0) + 10 * MIN), until: s.at,
      title: 'Still no cover: ' + s.title,
      body: 'Nobody has taken over from ' + who + ' yet. The session is at ' + clock(s.at) + '. Please call someone, or take it yourself.'
    });
    out.push({
      ...idOf('cant', 'all'), to: without(ctx.coverers, lower(c.email)), sessionAt: s.at, url: '#/',
      from: coverOpensAt(s.at), until: s.at,
      title: 'Cover needed: ' + s.title,
      body: who + ' is unable to ' + verb + ' ' + atWhen(s.at, ctx.now) + '. If you are available, tap "I\'ll take it" in Driven Command. The first to accept will ' + verb + '.'
    });
  });
  return out;
}

/** When a covered session starts. Without a time on the cover, the end of that day is used. */
function coverTime(ctx, c) {
  if (!c.date) return 0;
  const session = ctx.sessions.find((s) => s.date === c.date && isForSession(c, s)); // as it is now, also after midnight
  if (session) return session.at;
  const mins = minsOf(c.time);
  return atTime(c.date, mins == null ? 23 * 60 + 59 : mins).getTime();
}

/** Someone covered: the person who couldn't make it and the owners are told. */
function coverAlerts(ctx) {
  const out = [];
  ctx.covers.forEach((c) => {
    const at = coverTime(ctx, c);
    const isHosting = / \(host\)$/.test(c.item || '');
    const verb = isHosting ? ' will host ' : ' will lead ';
    const item = clean(c.item).replace(/ \(host\)$/, '');
    const isRecent = Number(c.at) > ctx.now - 6 * HOUR; // older covers were dealt with before the robot knew about them
    if (!c.date || at <= ctx.now || !isRecent) return;
    out.push({
      id: 'cover|' + c.key + '|from', to: without([lower(c.fromEmail)], lower(c.email)), sessionAt: at, url: '#/',
      from: Number(c.at), until: at,
      title: c.name + ' is covering for you',
      body: c.name + verb + (item || 'your session') + ' ' + atWhen(at, ctx.now) +
        '. You are no longer needed for this session.'
    });
    out.push({
      id: 'cover|' + c.key + '|mgr', to: without(ctx.managers, lower(c.email), lower(c.fromEmail)), sessionAt: at, url: '#/reminders',
      from: Number(c.at), until: at,
      title: 'Cover confirmed: ' + (item || 'a session'),
      body: c.name + verb + 'in place of ' + c.from + ' ' + atWhen(at, ctx.now) + '.'
    });
  });
  return out;
}

/** Sunday 6pm to 9pm: each person's sessions for Monday to Sunday. */
function weeklyPreview(ctx) {
  const d = new Date(ctx.now);
  if (d.getDay() !== 0) return [];
  const from = new Date(d).setHours(18, 0, 0, 0);
  const until = new Date(d).setHours(21, 0, 0, 0);
  const monday = startOfDay(ctx.now) + DAY;
  const nextMonday = monday + 7 * DAY;
  const week = ctx.sessions.filter((s) => s.email && s.status !== 'cant' && s.at >= monday && s.at < nextMonday);
  const byEmail = {};
  week.forEach((s) => { (byEmail[s.email] = byEmail[s.email] || []).push(s); });
  return Object.entries(byEmail).map(([email, list]) => ({
    id: 'week|' + email + '|' + monday, to: [email], sessionAt: monday, url: '#/', quietAlways: true,
    from, until,
    title: 'Your schedule this week (' + list.length + ')',
    body: list.slice(0, 5).map((s) => (s.isHost ? s.event + ' (host)' : s.title) + ', ' + when(s.at, ctx.now)).join('; ') +
      (list.length > 5 ? '; and more' : '') + '. If you cannot make any of these, please let us know in Driven Command.'
  }));
}

/* ---------- events ---------- */

/** When an event's first day starts: the first timed item of its run order, or null when nothing has a time. */
function eventStart(p, date) {
  const mins = clockMins(todayItems(p, { live: p.board }, date).items).find((m) => m != null);
  return mins == null ? null : atTime(date, mins).getTime();
}

/** "at Freedom Hall, Ikeja", or '' for an online event or one with no venue yet. */
function venueOf(p) {
  if (p.format === 'Online') return '';
  const place = [clean(p.venueName), clean(p.venueLoc)].filter(Boolean).join(', ');
  return place ? ' at ' + place : '';
}

function eventAlerts(ctx) {
  const out = [];
  ctx.progs.forEach((p) => {
    const dates = eventDates(p);
    const first = dates[0];
    if (!first || p.status === 'idea') return;
    const dayStart = atTime(first, 0).getTime();
    if (dayStart + DAY <= ctx.now) return; // already under way or over
    const name = clean(p.name) || 'Our event';
    const start = eventStart(p, first);
    const physical = p.format !== 'Online';
    const callMins = physical ? minsOf(p.callTime) : null;
    const call = callMins == null ? null : atTime(first, callMins).getTime();
    const url = '#/programmes/' + p.id;
    const base = { to: ctx.all, url, sessionAt: start || dayStart + 12 * HOUR };

    /* the evening before */
    const lastDay = dates[dates.length - 1];
    const parts = [start ? 'Starts at ' + clock(start) + venueOf(p) : 'Takes place tomorrow' + venueOf(p)];
    if (call) parts.push('Team call time: ' + clock(call));
    if (lastDay !== first) parts.push('Runs until ' + WEEKDAYS[atTime(lastDay, 0).getDay()]);
    out.push({ ...base, id: 'ev|eve|' + p.id + '|' + first,
      from: dayStart - 5 * HOUR, until: dayStart - HOUR,
      title: 'Tomorrow: ' + name,
      body: parts.join('. ') + '. Please plan ahead.' });

    /* the team call time */
    if (call) {
      out.push({ ...base, id: 'ev|call|' + p.id + '|' + first, sessionAt: call,
        from: call - HOUR, until: call,
        title: 'Team call at ' + clock(call) + ': ' + name,
        body: 'Please arrive' + venueOf(p) + ' by ' + clock(call) + '.' });
    }

    /* starting soon */
    if (start && !call) {
      out.push({ ...base, id: 'ev|soon|' + p.id + '|' + first, sessionAt: start,
        from: start - 30 * MIN, until: start + 5 * MIN,
        title: name + ' starts at ' + clock(start),
        body: physical ? 'Please be in place and ready' + venueOf(p) + '.' : 'Please join on time.' });
    }

    /* owners: checklist still open two days before */
    if (Number(p.openItems) > 0) {
      const nineAm = dayStart - 2 * DAY + 9 * HOUR;
      out.push({ id: 'ev|list|' + p.id + '|' + first, to: ctx.managers, url, sessionAt: dayStart,
        from: nineAm, until: dayStart,
        title: 'Still to do for ' + name,
        body: name + ' is ' + (dayWord(dayStart, ctx.now) === 'tomorrow' ? 'tomorrow' : 'on ' + WEEKDAYS[new Date(dayStart).getDay()]) + '. ' + p.openItems + (p.openItems === 1 ? ' checklist item is' : ' checklist items are') + ' still open.' });
    }
  });
  return out;
}

/* ---------- tasks ---------- */

/** Who a task is for: the person named on it, or everyone with access in its team. */
function taskPeople(t, members) {
  if (t.assigneeEmail) return [lower(t.assigneeEmail)];
  if (!t.teamId) return [];
  return members.filter((m) => (m.teamIds || []).includes(t.teamId)).map((m) => lower(m.email)).filter(Boolean);
}

/** "due Friday", "due tomorrow", "due today", or '' with no deadline. */
function dueWords(deadline, now) {
  if (!deadline) return '';
  const noon = atTime(deadline, 12 * 60).getTime();
  const days = Math.round((startOfDay(noon) - startOfDay(now)) / DAY);
  if (days < 0) return 'overdue';
  if (days > 6) return 'due ' + new Date(noon).getDate() + ' ' + MONTHS[new Date(noon).getMonth()];
  return 'due ' + (days === 0 ? 'today' : dayWord(noon, now));
}

function taskAlerts(ctx) {
  const out = [];
  ctx.tasks.forEach((t) => {
    if (t.status === 'done') return;
    const title = clean(t.title) || 'A task';
    const event = clean(t.programmeName) ? ' for ' + clean(t.programmeName) : '';
    const to = taskPeople(t, ctx.members);
    const created = Number(t.createdAt) || 0;
    const opened = Number(t.seenAt) >= created;
    const base = { to, url: '#/tasks' };
    const due = dueWords(t.deadline, ctx.now);

    if (to.length && !opened && created) {
      out.push({ ...base, id: 'task|new|' + t.id + '|' + created, sessionAt: created + DAY,
        from: created, until: created + DAY,
        title: 'New task: ' + title,
        body: 'You have been assigned a task' + event + (due ? ', ' + due : '') + '. Please open Driven Command to view the details.' });
      out.push({ ...base, id: 'task|unseen|' + t.id + '|' + created, sessionAt: created + 2 * DAY,
        from: created + DAY, until: created + 2 * DAY,
        title: 'Reminder: ' + title,
        body: 'This task' + event + ' has not been opened yet. Please take a look when you can.' });
    }

    if (to.length && t.deadline) {
      const dueDay = atTime(t.deadline, 0).getTime();
      out.push({ ...base, id: 'task|due|' + t.id + '|' + t.deadline, sessionAt: dueDay + 12 * HOUR,
        from: dueDay + 8 * HOUR, until: dueDay + 22 * HOUR,
        title: 'Due today: ' + title,
        body: 'This task' + event + ' is due today. Please mark it done in Driven Command once complete.' });
      out.push({ ...base, id: 'task|late|' + t.id + '|' + t.deadline, sessionAt: dueDay + DAY + 12 * HOUR,
        from: dueDay + DAY + 9 * HOUR, until: dueDay + DAY + 22 * HOUR,
        title: 'Overdue: ' + title,
        body: 'This task' + event + ' was due yesterday. Please update it, or raise a problem if you are stuck.' });
    }

    const flag = t.flag;
    if (flag && flag.open && Number(flag.at) > ctx.now - 6 * HOUR) {
      out.push({ id: 'task|flag|' + t.id + '|' + flag.at, to: without(ctx.managers, lower(flag.by)), url: '#/tasks', sessionAt: ctx.now,
        from: Number(flag.at), until: Number(flag.at) + 6 * HOUR,
        title: 'Problem raised: ' + title,
        body: clean(flag.text).slice(0, 140) || 'A problem was raised on this task. Please take a look.' });
    }
  });
  return out;
}

/* ---------- digests ---------- */

const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
const dayIso = (ms) => iso(new Date(ms));

/** How many sessions these are: a prayer session with six leads is one, and so is an event item led by two people. */
const countSessions = (list) => new Set(list.map((s) => s.ref + (s.kind === 'event' ? '|' + s.date + '|' + s.itemId : ''))).size;
const countPeople = (list) => new Set(list.map((s) => s.email || lower(s.who))).size;

/** The 7am brief. Owners: the whole day. Everyone else: their own sessions and tasks. Nothing on an empty day. */
function dailyBrief(ctx) {
  const date = dayIso(ctx.now);
  const sevenAm = startOfDay(ctx.now) + 7 * HOUR;
  const base = { url: '#/', sessionAt: sevenAm + 3 * HOUR, from: sevenAm, until: sevenAm + 3 * HOUR };
  /* the day runs to 5am, so a turn after midnight is in the brief of the evening it belongs to */
  const dayEnd = startOfDay(ctx.now) + DAY + AFTER_MIDNIGHT * HOUR;
  const sessions = ctx.sessions.filter((s) => s.at > ctx.now - 5 * MIN && s.at < dayEnd); // a 7am session is in the 7am brief
  const timeOf = (s) => (dayIso(s.at) === date ? 'at ' + clock(s.at) : atWhen(s.at, ctx.now));
  const openTasks = ctx.tasks.filter((t) => t.status !== 'done');
  const out = [];

  const mine = (email) => {
    const parts = [];
    const own = sessions.filter((s) => s.email === email && s.status !== 'cant');
    if (own.length) parts.push('You are ' + own.map((s) => doing(s) + ' ' + timeOf(s)).join('; '));
    const myTasks = openTasks.filter((t) => taskPeople(t, ctx.members).includes(email));
    const dueToday = myTasks.filter((t) => t.deadline === date).length;
    const overdue = myTasks.filter((t) => t.deadline && t.deadline < date).length;
    if (dueToday) parts.push(plural(dueToday, 'task') + ' due today');
    if (overdue) parts.push(plural(overdue, 'task') + ' overdue');
    return parts;
  };

  /* owners */
  const unconfirmed = countPeople(sessions.filter((s) => s.status === '' && askTime(s.at) <= ctx.now)); // most are only asked at 8am
  const noHost = ctx.rawPrayers.filter((p) => p.date === date && !clean(p.host) && minsOf(p.start) != null).length;
  const events = ctx.progs.filter((p) => eventDates(p).includes(date)).map((p) => clean(p.name)).filter(Boolean);
  const due = openTasks.filter((t) => t.deadline === date).length;
  const overdue = openTasks.filter((t) => t.deadline && t.deadline < date).length;
  const problems = openTasks.filter((t) => t.flag && t.flag.open).length;
  const whole = [];
  const led = countSessions(sessions.filter((s) => !s.isHost));
  if (led) {
    const notes = [
      unconfirmed ? plural(unconfirmed, 'person').replace('persons', 'people') + ' not yet confirmed' : '',
      noHost ? plural(noHost, 'session') + ' without a host' : ''
    ].filter(Boolean);
    whole.push(plural(led, 'session') + (notes.length ? ' (' + notes.join(', ') + ')' : ''));
  }
  if (events.length) whole.push((events.length === 1 ? 'Event: ' : 'Events: ') + events.join(', '));
  if (due || overdue) whole.push('Tasks: ' + [due ? due + ' due today' : '', overdue ? overdue + ' overdue' : ''].filter(Boolean).join(', '));
  if (problems) whole.push(plural(problems, 'open problem'));
  ctx.managers.forEach((email) => {
    const parts = [...mine(email), ...whole];
    if (!parts.length) return;
    out.push({ ...base, id: 'brief|' + email + '|' + date, to: [email], title: "Good morning. Today's brief", body: parts.join('. ') + '.' });
  });

  /* everyone else */
  without(ctx.all, ...ctx.managers).forEach((email) => {
    const parts = mine(email);
    if (!parts.length) return;
    out.push({ ...base, id: 'brief|' + email + '|' + date, to: [email], title: 'Good morning. Your day', body: parts.join('. ') + '.' });
  });
  return out;
}

/** Monday 8am: the week ahead for Setman. */
function mondaySummary(ctx) {
  const d = new Date(ctx.now);
  if (d.getDay() !== 1 || !ctx.setmen.length) return [];
  const monday = dayIso(ctx.now);
  const sunday = addDays(monday, 6);
  const eightAm = startOfDay(ctx.now) + 8 * HOUR;
  const week = ctx.sessions.filter((s) => s.date >= monday && s.date <= sunday && !s.isHost);
  const noHost = ctx.rawPrayers.filter((p) => p.date >= monday && p.date <= sunday && !clean(p.host) && minsOf(p.start) != null).length;
  const events = ctx.progs.filter((p) => p.start && p.start <= sunday && (p.end || p.start) >= monday).map((p) => clean(p.name)).filter(Boolean);
  const open = ctx.tasks.filter((t) => t.status !== 'done');
  const overdue = open.filter((t) => t.deadline && t.deadline < monday).length;
  const parts = [plural(countSessions(week), 'session') + ' planned' + (noHost ? ', ' + noHost + ' still without a host' : '')];
  if (events.length) parts.push((events.length === 1 ? 'Event: ' : 'Events: ') + events.join(', '));
  parts.push('Tasks: ' + open.length + ' open' + (overdue ? ', ' + overdue + ' overdue' : ''));
  return [{
    id: 'monday|' + monday, to: ctx.setmen, url: '#/', sessionAt: eightAm + 3 * HOUR,
    from: eightAm, until: eightAm + 3 * HOUR,
    title: 'The week ahead',
    body: parts.join('. ') + '.'
  }];
}

/** Saturday 5pm: thank everyone who led or hosted a session since last Saturday 5pm. */
function weeklyThanks(ctx) {
  const d = new Date(ctx.now);
  if (d.getDay() !== 6) return [];
  const saturday = dayIso(ctx.now);
  const lastSaturday = addDays(saturday, -7);
  const fivePm = startOfDay(ctx.now) + 17 * HOUR;
  const lastTime = atTime(lastSaturday, 17 * 60).getTime();
  const isThisWeek = (ms) => ms >= lastTime && ms < fivePm;
  const count = {};
  const served = (who, email, date, itemIds) => {
    const person = ctx.reach(who, email);
    if (person.email && !ctx.saidNo(person.email, date, itemIds)) count[person.email] = (count[person.email] || 0) + 1;
  };
  ctx.rawPrayers.map(withPrayerCovers)
    .filter((p) => p.date >= lastSaturday && p.date <= saturday)
    .forEach((p) => {
      const start = minsOf(p.start) || 0;
      const timeOf = (l) => { const m = minsOf(l.start); return atTime(p.date, m == null ? start : m < start ? m + 1440 : m).getTime(); };
      (p.leads || []).forEach((l, i) => {
        if (clean(l.name) && isThisWeek(timeOf(l))) served(l.name, l.email, p.date, [p.id + slotId(l, i), p.id + 'l' + i]);
      });
      if (clean(p.host) && isThisWeek(atTime(p.date, start).getTime())) served(p.host, p.hostEmail, p.date, [p.id + 'host']);
    });
  ctx.progs.forEach((p) => {
    eventDates(p).filter((date) => date >= lastSaturday && date <= saturday).forEach((date) => {
      const { items } = todayItems(p, { live: p.board }, date);
      const mins = clockMins(items);
      const skipped = (p.board && p.board.date === date && p.board.skipped) || {};
      items.forEach((it, i) => {
        if (it.prayer || skipped[it.id] || !clean(it.who)) return; // prayer was counted above
        const at = atTime(date, mins[i] == null ? 12 * 60 : mins[i]).getTime();
        if (isThisWeek(at)) splitNames(it.who).forEach((name) => served(name, '', date, [it.id]));
      });
    });
  });
  return Object.entries(count).map(([email, n]) => ({
    id: 'thanks|' + email + '|' + saturday, to: [email], url: '#/', sessionAt: fivePm + HOUR,
    from: fivePm, until: fivePm + 3 * HOUR,
    title: 'Thank you for serving this week',
    body: 'You served in ' + plural(n, 'session') + ' this week. Your faithfulness keeps Driven Ecclesia running. God bless you.'
  }));
}

/* ---------- changes since the last run ---------- */

/** What each person is down for in the next 3 days. The robot keeps this between runs to spot changes. */
export function snapshot(ctx) {
  const snap = { time: ctx.now, people: {} };
  ctx.sessions
    .filter((s) => s.email && s.at > ctx.now && s.at <= ctx.now + CHANGE_WINDOW)
    .forEach((s) => {
      const mine = (snap.people[s.email] = snap.people[s.email] || {});
      mine[s.key] = { no: s.status === 'cant', at: s.at, title: s.isHost ? s.event + ' (host)' : s.title, date: s.date, itemId: s.itemId, oldItemId: s.oldItemId, ask: askTime(s.at) };
    });
  return snap;
}

/**
 * The snapshot to keep when some people have not been told of a change yet (held overnight, or their phone
 * could not be reached): they keep their old one, so the change is still seen, in today's words, next time.
 */
export function keepUntold(snap, oldSnap, alerts, isTold) {
  const kept = { ...snap, since: {} };
  if (!oldSnap || !oldSnap.people) return kept;
  alerts.filter((a) => a.id.startsWith('chg|') && !isTold(a)).forEach((a) => {
    const email = a.to[0];
    kept.people[email] = oldSnap.people[email] || {};
    kept.since[email] = (oldSnap.since && oldSnap.since[email]) || oldSnap.time;
  });
  return kept;
}

function changeAlerts(ctx, oldSnap, newSnap) {
  if (!oldSnap || !oldSnap.people) return []; // first run: nothing to compare with yet
  const out = [];
  const coveredFrom = (email, x) => ctx.covers.some((c) => lower(c.fromEmail) === email && c.date === x.date && isForSession(c, x));
  const coveredBy = (email, x) => ctx.covers.some((c) => lower(c.email) === email && c.date === x.date && isForSession(c, x));
  const stillAhead = (at) => at > ctx.now + 10 * MIN;
  const emails = new Set([...Object.keys(oldSnap.people), ...Object.keys(newSnap.people)]);

  /* the time of the snapshot compared with is part of the id, so being added, removed and added again are three alerts */
  const seenAt = (email) => (oldSnap.since && oldSnap.since[email]) || oldSnap.time;
  const idOf = (email, key, what) => 'chg|' + email + '|' + key + '|' + what + '|' + seenAt(email);

  emails.forEach((email) => {
    const before = oldSnap.people[email] || {};
    const after = newSnap.people[email] || {};
    const added = Object.keys(after).filter((key) => !before[key]);
    const gone = Object.keys(before).filter((key) => !after[key]);
    const moved = Object.keys(after).filter((key) => before[key]).map((key) => ({ key, old: before[key], x: after[key] }));

    /* the same session under another slot (leads put in another order, or a session made again) is not "removed" and "added" */
    gone.slice().forEach((oldKey) => {
      const old = before[oldKey];
      const same = added.filter((key) => after[key].title === old.title && after[key].date === old.date);
      const key = same.find((k) => after[k].at === old.at) || same[0];
      if (!key) return;
      added.splice(added.indexOf(key), 1);
      gone.splice(gone.indexOf(oldKey), 1);
      moved.push({ key, old, x: after[key] });
    });

    added.forEach((key) => {
      const x = after[key];
      const wouldHaveSeen = x.at <= seenAt(email) + CHANGE_WINDOW; // not just a session that came into view
      if (!wouldHaveSeen || x.no || coveredBy(email, x) || !stillAhead(x.at)) return; // `no`: a cover was undone, and they already said they can't
      out.push({
        id: idOf(email, key, 'add'), to: [email], sessionAt: x.at, url: '#/',
        from: ctx.now, until: x.at, alsoMark: x.ask <= ctx.now ? [askIdOf(key, x.date)] : [],
        title: 'New assignment: ' + x.title,
        body: 'You are scheduled for ' + when(x.at, ctx.now) + '. Please confirm your availability in Driven Command.'
      });
    });

    moved.filter(({ old, x }) => old.at !== x.at && stillAhead(x.at)).forEach(({ key, old, x }) => {
      out.push({
        id: idOf(email, key, 'move ' + x.at), to: [email], sessionAt: x.at, url: '#/',
        from: ctx.now, until: x.at,
        title: 'Time changed: ' + x.title,
        body: 'Now at ' + when(x.at, ctx.now) + ' (previously ' + when(old.at, ctx.now) + ').'
      });
    });

    gone.forEach((key) => {
      const x = before[key];
      if (!stillAhead(x.at) || coveredFrom(email, x)) return;
      out.push({
        id: idOf(email, key, 'off'), to: [email], sessionAt: x.at, url: '#/',
        from: ctx.now, until: x.at,
        title: 'Schedule update: ' + x.title,
        body: 'You are no longer scheduled for ' + when(x.at, ctx.now) + '. Please check Driven Command for the latest plan.'
      });
    });
  });
  return out;
}

/* ---------- putting it together ---------- */

/**
 * Every alert that could be due now, plus the new snapshot to keep for next time.
 * `data` is what the robot read from Firebase: settings, members, progs, prayers, confirmations.
 * `oldSnap` is the snapshot kept from the previous run (or null).
 */
export function planAlerts(data, now = Date.now(), oldSnap = null) {
  const ctx = makeContext(data, now);
  const snap = snapshot(ctx);
  const alerts = [
    ...sessionAlerts(ctx),
    ...escalations(ctx),
    ...missingHosts(ctx),
    ...missingLeads(ctx),
    ...cantMakeIt(ctx),
    ...coverAlerts(ctx),
    ...weeklyPreview(ctx),
    ...eventAlerts(ctx),
    ...taskAlerts(ctx),
    ...dailyBrief(ctx),
    ...mondaySummary(ctx),
    ...weeklyThanks(ctx),
    ...changeAlerts(ctx, oldSnap, snap)
  ].filter((a) => a.to.length > 0);
  const unreachable = [...new Set(ctx.sessions.filter((s) => !s.email && s.at > now).map((s) => s.who))];
  return { alerts, snap, unreachable };
}

export const isQuiet = (now) => {
  const h = new Date(now).getHours();
  return h >= QUIET_FROM_HOUR || h < QUIET_TO_HOUR;
};

/* ---------- several alerts of one kind become one ---------- */

const listOf = (alerts) => alerts.slice(0, 6).map((a) => a.line).join('; ') + (alerts.length > 6 ? '; and ' + (alerts.length - 6) + ' more' : '');

/* `within`: how far ahead an alert may be brought forward to join one that is due now */
const BUNDLES = {
  ask: { within: 0, title: (n) => 'Please confirm your ' + n + ' sessions',
    body: (l) => 'You are ' + listOf(l) + '. Please confirm each one in Driven Command.' },
  nudge: { within: 12 * HOUR, title: (n) => 'Reminder: ' + n + ' sessions to confirm',
    body: (l) => 'You are ' + listOf(l) + '. Please confirm, or let us know if you cannot make it.' },
  esc: { within: 12 * HOUR, title: (n) => n + ' not confirmed yet',
    body: (l) => listOf(l) + '. You may wish to follow up.' },
  late: { within: 2 * HOUR, title: (n) => n + ' still not confirmed',
    body: (l) => listOf(l) + '. Please call them, or find someone to cover.' },
  nohost: { within: 24 * HOUR, title: (n) => 'Host needed for ' + n + ' sessions',
    body: (l) => listOf(l) + '. Please assign hosts under Prayer.' },
  nolead: { within: 36 * HOUR, title: (n) => 'Nobody is leading at ' + n + ' times',
    body: (l) => listOf(l) + '. Please assign someone under Prayer.' }
};
/** How long before its time an alert may be brought forward (the robot keeps these ready). */
export const mayComeEarly = (a) => (a.kind ? BUNDLES[a.kind].within : 0);

/** Groups what is due by person and kind, adding the ones that would follow within hours. The first keeps its id; the rest are marked sent with it. */
function bundled(due, waiting, now) {
  const out = due.filter((a) => !a.kind);
  const groups = new Map();
  due.filter((a) => a.kind).forEach((a) => {
    const key = a.kind + '|' + a.to[0];
    groups.set(key, [...(groups.get(key) || []), a]);
  });
  groups.forEach((list, key) => {
    const { within, title, body } = BUNDLES[list[0].kind];
    const early = waiting.filter((a) => a.kind + '|' + a.to[0] === key && a.from > now && a.sessionAt - now <= within);
    const all = [...list, ...early].sort((a, b) => a.sessionAt - b.sessionAt);
    if (all.length === 1) { out.push(all[0]); return; }
    const alsoMark = all.slice(1).map((a) => a.id);
    out.push({ ...all[0], alsoMark, title: title(all.length), body: body(all) });
  });
  return out;
}

/**
 * The alerts to send on this run: their time has come, they are not stale,
 * not sent before, and not held by quiet hours. Those of one kind for one person are grouped.
 * `sent` maps an alert id to the time it was sent.
 */
export function dueNow(alerts, now, sent = {}) {
  const isOpen = (a) => {
    if (sent[a.id] || now > a.until) return false;
    if (a.chase && isChaseQuiet(now)) return false;
    if (isQuiet(now) && (a.quietAlways || a.sessionAt - now > 8 * HOUR)) return false;
    if (a.afterAsk) {
      // a nudge only follows an ask that went out at least an hour ago (and "still not confirmed" the first notice)
      const askedAt = sent[a.afterAsk];
      if (!askedAt || askedAt > now - HOUR) return false;
    }
    return true;
  };
  const open = alerts.filter(isOpen);
  const due = open.filter((a) => now >= a.from);
  // "You've been added" already asks them to confirm, so the separate ask is dropped
  const covered = new Set(due.flatMap((a) => a.alsoMark || []));
  return bundled(due.filter((a) => !covered.has(a.id)), open.filter((a) => a.kind && !covered.has(a.id)), now);
}

/** Test alerts: someone tapped "Send me a test" in the app. One per tap, to that phone only. */
export function testAlerts(tokens, tested = {}, now = Date.now()) {
  return (tokens || [])
    .filter((t) => t.token && Number(t.testAt) > (tested[t.id] || 0) && Number(t.testAt) > now - HOUR)
    .map((t) => ({
      id: 'test|' + t.id + '|' + t.testAt, tokens: [t.token], tokenId: t.id, testAt: Number(t.testAt),
      from: Number(t.testAt), until: Number(t.testAt) + HOUR, url: '#/',
      title: 'Alerts are on',
      body: 'This phone will now receive Driven Command alerts. You may close the app.'
    }));
}
