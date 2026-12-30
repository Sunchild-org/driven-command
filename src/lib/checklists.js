// Event checklists by format: one standard list, where each item says which formats it is for.
// Online events skip the venue work, physical events skip the platform work, and hybrid events
// get both, plus the livestream layer. Event types (series, camp, marathon) add their extras on top.
import { uid } from './util.js';

/* Which formats an item is for. Older checklists used p:true for "physical or hybrid". */
export const FOR = {
  all: 'All formats',
  venue: 'Physical and hybrid',
  physical: 'Physical only',
  online: 'Online only',
  stream: 'Online and hybrid',
  hybrid: 'Hybrid only'
};

const KINDS = {
  all: ['O', 'P', 'H'],
  venue: ['P', 'H'],
  physical: ['P'],
  online: ['O'],
  stream: ['O', 'H'],
  hybrid: ['H']
};

/** "Online", "Physical" and "Hybrid"; any other format name counts as physical. */
export const formatKind = (format) => {
  if (format === 'Online') return 'O';
  if (format === 'Hybrid') return 'H';
  return 'P';
};

/** What an item is for, also reading the older p:true flag. */
export const itemFor = (item) => {
  if (item.f && KINDS[item.f]) return item.f;
  return item.p ? 'venue' : 'all';
};

export const fits = (item, format) => KINDS[itemFor(item)].includes(formatKind(format));

/* ---------- the standard checklist ---------- */
// [phase name, days from the anchor, anchor, items]. Each item is [text, for].
const STANDARD = [
  ['4 weeks before', -28, 'start', [
    ['Programme approved and objective agreed with Programmes', 'all'],
    ['Date and time confirmed; programme lead and team heads named', 'all'],
    ['Venue booked, with a backup venue named', 'venue'],
    ['Platform chosen and meeting link created', 'stream'],
    ['Budget ceiling approved by Finance (skip if no cost)', 'all'],
    ['Expected attendance and registration method decided', 'all'],
    ['Speakers, ministers and guests invited', 'all'],
    ['Task list created and owners assigned', 'all']
  ]],
  ['2 weeks before', -14, 'start', [
    ['Run order drafted with timings for every segment', 'all'],
    ['Roles assigned: host, a co-host with no speaking part, chat moderator, recorder', 'stream'],
    ['Venue walkthrough done and booking confirmed in writing', 'venue'],
    ['Volunteers listed for every team', 'venue'],
    ['Feeding, water, transport, parking and equipment planned', 'venue'],
    ['Announcement and registration details sent to members', 'all'],
    ['Each team has sent its budget lines within the ceiling', 'all'],
    ['Slides, scriptures and graphics requested', 'all'],
    ['Decisions locked: date, venue and budget (changes now need the lead\'s approval)', 'venue'],
    ['Decisions locked: date, platform and budget (changes now need the lead\'s approval)', 'online']
  ]],
  ['1 week before', -7, 'start', [
    ['Every team briefed; each person knows their role', 'all'],
    ['Run order and seating layout locked', 'venue'],
    ['Run order locked', 'online'],
    ['Safety plan ready: exits, first aid kit, a first aider and a named safety lead', 'venue'],
    ['Backup plan: generator and fuel, backup speaker, backup host', 'venue'],
    ['Backup plan: backup host on a different network, backup link, what to do if power or data fails', 'stream'],
    ['Every speaker and host has tested their internet, microphone and lighting', 'stream'],
    ['Printing, banners and signage ordered', 'venue'],
    ['Team budgets released; every team keeps receipts', 'all'],
    ['First reminder sent to members', 'all']
  ]],
  ['3 days before', -3, 'start', [
    ['Full rehearsal and sound check done', 'venue'],
    ['Tech rehearsal on the platform: screen share, co-host rights, recording, muting', 'stream'],
    ['Venue internet tested (wired if possible); livestream and a backup recording set up', 'hybrid'],
    ['Vendors, transport and backup power confirmed', 'venue'],
    ['Slides loaded and shared with the host as a backup', 'stream'],
    ['Final run order sent to every team and speaker', 'all'],
    ['Every task owner confirms they are on track', 'all']
  ]],
  ['Day before', -1, 'start', [
    ['Venue set up: seating, stage, sound and signage', 'venue'],
    ['Final walkthrough with all team heads', 'venue'],
    ['Supplies box packed: cash float, first aid kit, extension cords, tape', 'venue'],
    ['Second reminder sent with the time, venue and directions', 'venue'],
    ['Second reminder sent with the time and the link', 'online'],
    ['Devices charged; data and backup data checked', 'stream'],
    ['Every role and volunteer has confirmed their call time', 'all']
  ]],
  ['Day of programme', 0, 'start', [
    ['Team arrives by the call time; each team head checks in with the lead', 'venue'],
    ['Setup finished 15 minutes before doors open', 'venue'],
    ['Team joins 30 minutes early; the room opens 15 minutes before the start', 'online'],
    ['Link sent 1 hour before the start', 'stream'],
    ['Recording on; the moderator welcomes people in the chat', 'stream'],
    ['Programme starts on time', 'all'],
    ['Attendance captured', 'all'],
    ['Issues noted live in the issues log', 'all'],
    ['Programme ends on time', 'all']
  ]],
  ['Same day, after', 0, 'end', [
    ['Venue cleared, cleaned and handed back', 'venue'],
    ['Equipment counted and returned', 'venue'],
    ['Cash counted and receipts collected', 'venue'],
    ['Lost property kept with a named person', 'venue']
  ]],
  ['Within 48 hours after', 2, 'end', [
    ['Thank-you message sent to ministers, volunteers and attendees', 'all'],
    ['Replay sent to everyone who registered, including those who missed it', 'stream'],
    ['Recording, photos and documents filed', 'all'],
    ['Spending reports and unspent funds returned to Finance', 'all'],
    ['Team notes collected; review written and shared', 'all']
  ]]
];

/* Extras for some event types, added to the end of the named phase. */
const EXTRA = {
  series: {
    '1 week before': [
      ['Lead assigned for every day of the series', 'all'],
      ['Daily reminder messages drafted', 'all'],
      ['Quiz or discussion questions ready for every day', 'all']
    ]
  },
  marathon: {
    '1 week before': [
      ['Every prayer slot has a lead', 'all'],
      ['Host relief rota agreed for the long session', 'all']
    ]
  },
  camp: {
    '4 weeks before': [['Registration opened and capacity agreed', 'venue']],
    '2 weeks before': [
      ['Accommodation, feeding and health cover planned for every day', 'venue'],
      ['Transport plan shared', 'venue']
    ],
    'Day before': [['Arrival, check-in and room allocation ready', 'venue']]
  }
};

/** The standard checklist template for a type kind ('series', 'camp', 'marathon' or '' for none). */
export const standardChecklist = (kind = '') =>
  STANDARD.map(([name, offset, anchor, items]) => ({
    id: uid(),
    name,
    offset,
    anchor,
    items: [...items, ...((EXTRA[kind] || {})[name] || [])].map(([t, f]) => ({ t, f }))
  }));

/** The template version these lists belong to. Settings remember which version the owner has. */
export const CHECKLIST_VERSION = 2;

/** An event's own checklist, built from its type's template for its format. Phases with nothing for the format are left out. */
export const buildChecklist = (type, format) =>
  (type ? type.checklist : [])
    .map((ph) => ({
      id: ph.id || uid(),
      name: ph.name,
      offset: ph.offset,
      anchor: ph.anchor,
      items: ph.items.filter((i) => fits(i, format)).map((i) => ({ id: uid(), t: i.t, d: false }))
    }))
    .filter((ph) => ph.items.length > 0);

/** Item texts from the first version of the standard checklists. Event checklists made before the format lists still hold these,
 * so switching an old event's checklist treats them as template items (replaced), not as items the team added by hand. */
export const LEGACY_ITEMS = [
  "Programme approved and objective agreed with Programmes",
  "Date, time and platform or venue confirmed",
  "Programme lead and team contacts named",
  "Budget estimated and approved (skip if no cost)",
  "Task list created and owners assigned",
  "Run order drafted and shared with every team",
  "Speakers, ministers and MC confirmed",
  "Announcement sent to members with registration or link details",
  "Materials requested (slides, scriptures, flyers, documents)",
  "Venue, transport, accommodation and feeding arranged",
  "Venue confirmed in writing and inspected, with a backup venue identified",
  "Every team has had its briefing and has what it needs",
  "Host from Technical and session leads confirmed",
  "Reminder sent to members",
  "Backup plan written (backup host, backup speaker, power or data issue)",
  "Team budgets released; every team knows to keep receipts",
  "Lead assigned for every day of the series",
  "Daily reminder messages drafted",
  "Quiz or discussion questions ready for every day",
  "Test run or rehearsal done",
  "Final run order sent to every team and speaker",
  "Every task owner confirms they are on track",
  "Final reminder sent",
  "Materials, display slides and equipment checked",
  "Quick confirmation from each team contact",
  "Team joins or arrives at least 30 minutes early",
  "Setup finished at least 15 minutes before the first session",
  "Programme starts on time",
  "Attendance captured",
  "Issues noted live in the issues log",
  "Programme ends on time and closing logistics done",
  "Thank-you message sent to ministers, volunteers and attendees",
  "Recording, notes and documents filed",
  "Spending reports and unspent funds returned to Finance",
  "Team notes collected for the review",
  "Overall review written and shared",
  "Registration opened and capacity agreed",
  "Accommodation, feeding and health cover planned for every day",
  "Transport plan shared",
  "Arrival, check-in and room allocation ready",
  "Every prayer slot has a lead",
  "Host relief rota agreed for the long session"
];

const key = (text) => String(text || '').trim().toLowerCase();
const LEGACY = new Set(LEGACY_ITEMS.map((t) => t.trim().toLowerCase()));

/**
 * The event's checklist after its format changes.
 * - Items in both lists keep their ticks.
 * - Items the team added by hand (not from the type or the first version of the lists) stay, in their phase.
 * - Items from the type that do not fit the new format are removed, as are items from the first version of the lists.
 * Returns { checklist, lost } where lost lists ticked items that would go.
 */
export function switchChecklist(current, type, format) {
  const fresh = buildChecklist(type, format);
  const fromType = new Set(((type && type.checklist) || []).flatMap((ph) => ph.items.map((i) => key(i.t))));
  const old = new Map();
  (current || []).forEach((ph) => ph.items.forEach((it) => old.set(key(it.t), it)));

  const checklist = fresh.map((ph) => ({
    ...ph,
    items: ph.items.map((it) => {
      const was = old.get(key(it.t));
      if (!was) return it;
      const linked = was.taskId ? { taskId: was.taskId, ...(was.synced ? { synced: true } : {}) } : {}; // a task made from it stays linked
      return { ...it, ...linked, id: was.id, d: !!was.d };
    })
  }));

  const inNew = new Set(checklist.flatMap((ph) => ph.items.map((i) => key(i.t))));
  const lost = [];
  (current || []).forEach((ph) => {
    ph.items.forEach((it) => {
      if (inNew.has(key(it.t))) return;
      if (!fromType.has(key(it.t)) && !LEGACY.has(key(it.t))) {
        /* added by hand: keep it in the phase with the same name, or a new phase like the old one */
        let home = checklist.find((p) => p.name === ph.name);
        if (!home) {
          home = { id: ph.id || uid(), name: ph.name, offset: ph.offset, anchor: ph.anchor, items: [] };
          checklist.push(home);
        }
        home.items.push(it);
      } else if (it.d) {
        lost.push(it.t);
      }
    });
  });
  checklist.sort((a, b) => phaseOrder(a) - phaseOrder(b));
  return { checklist, lost };
}

/* Phases sorted by when they fall: before the start, then after the end. */
const phaseOrder = (ph) => (ph.anchor === 'end' ? 100000 : 0) + Number(ph.offset || 0);

/** True when two checklists hold the same items in the same phases (ticks ignored). */
export const sameItems = (a, b) =>
  JSON.stringify((a || []).map((ph) => [ph.name, ph.items.map((i) => key(i.t))])) ===
  JSON.stringify((b || []).map((ph) => [ph.name, ph.items.map((i) => key(i.t))]));
