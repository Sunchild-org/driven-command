// Default settings. Everything here is only a starting point: the owner edits all of it in Settings.
import { uid } from './util.js';

const TEAMS = [
  'Technical', 'Secretariat', 'Welfare', 'Venue Management and Sanitation', "Labourers' Directorate",
  'Health and Nutrition', 'Ushering', 'Protocol', 'Media', 'Music', 'Marketing', 'Programmes', 'Prayer',
  'Counselling', 'Operations', 'Finance'
];

// Phase offsets are in days from the programme's start date (anchor "start") or end date (anchor "end").
// Items marked p:true are for physical or hybrid events only.
const BASE = [
  ['4 weeks before', -28, 'start', [
    'Programme approved and objective agreed with Programmes',
    'Date, time and platform or venue confirmed',
    'Programme lead and team contacts named',
    'Budget estimated and approved (skip if no cost)',
    'Task list created and owners assigned'
  ]],
  ['2 weeks before', -14, 'start', [
    'Run order drafted and shared with every team',
    'Speakers, ministers and MC confirmed',
    'Announcement sent to members with registration or link details',
    'Materials requested (slides, scriptures, flyers, documents)',
    ['Venue, transport, accommodation and feeding arranged', true],
    ['Venue confirmed in writing and inspected, with a backup venue identified', true]
  ]],
  ['1 week before', -7, 'start', [
    'Every team has had its briefing and has what it needs',
    'Host from Technical and session leads confirmed',
    'Reminder sent to members',
    'Backup plan written (backup host, backup speaker, power or data issue)',
    'Team budgets released; every team knows to keep receipts'
  ]],
  ['3 days before', -3, 'start', [
    'Test run or rehearsal done',
    'Final run order sent to every team and speaker',
    'Every task owner confirms they are on track'
  ]],
  ['Day before', -1, 'start', [
    'Final reminder sent',
    'Materials, display slides and equipment checked',
    'Quick confirmation from each team contact'
  ]],
  ['Day of programme', 0, 'start', [
    'Team joins or arrives at least 30 minutes early',
    'Setup finished at least 15 minutes before the first session',
    'Programme starts on time',
    'Attendance captured',
    'Issues noted live in the issues log',
    'Programme ends on time and closing logistics done'
  ]],
  ['Within 48 hours after', 2, 'end', [
    'Thank-you message sent to ministers, volunteers and attendees',
    'Recording, notes and documents filed',
    'Spending reports and unspent funds returned to Finance',
    'Team notes collected for the review',
    'Overall review written and shared'
  ]]
];

const EXTRA = {
  series: { '1 week before': ['Lead assigned for every day of the series', 'Daily reminder messages drafted', 'Quiz or discussion questions ready for every day'] },
  marathon: { '1 week before': ['Every prayer slot has a lead', 'Host relief rota agreed for the long session'] },
  camp: {
    '4 weeks before': [['Registration opened and capacity agreed', true]],
    '2 weeks before': [['Accommodation, feeding and health cover planned for every day', true], ['Transport plan shared', true]],
    'Day before': [['Arrival, check-in and room allocation ready', true]]
  }
};

const phases = (kind) =>
  BASE.map(([name, offset, anchor, items]) => ({
    id: uid(),
    name,
    offset,
    anchor,
    items: [...items, ...((EXTRA[kind] || {})[name] || [])].map((x) =>
      Array.isArray(x) ? { t: x[0], p: !!x[1] } : { t: x, p: false }
    )
  }));

export const defaultTypes = () => [
  { id: 'series', name: 'Online series', format: 'Online', series: true, checklist: phases('series') },
  { id: 'online-day', name: 'One-day online', format: 'Online', series: false, checklist: phases('') },
  { id: 'physical-day', name: 'One-day physical', format: 'Physical', series: false, checklist: phases('') },
  { id: 'camp', name: 'Multi-day camp', format: 'Physical', series: false, checklist: phases('camp') },
  { id: 'marathon', name: 'Prayer marathon', format: 'Online', series: false, checklist: phases('marathon') },
  quickType()
];
/** A small event with no checklist: a meeting, a hangout, a one-off. */
function quickType() { return { id: 'quick', name: 'Quick event', format: 'Physical', series: false, checklist: [] }; }
/** Event types added after the first version. Owners get any they do not have yet. */
export const NEWER_TYPES = () => [quickType()];

export const defaultSettings = () => ({
  org: 'Driven Ecclesia',
  currency: '₦',
  formats: ['Online', 'Physical', 'Hybrid'],
  teams: TEAMS.map((n) => ({ id: uid(), name: n, people: [], group: '' })),
  types: defaultTypes(),
  structure: [
    { id: uid(), name: 'Setman', note: 'Head of the community', reportsTo: '' },
    { id: uid(), name: 'CEC', note: 'Central executive council (about six directors)', reportsTo: 'Setman' },
    { id: uid(), name: 'Project department', note: 'Operations and Programmes', reportsTo: 'CEC' }
  ],
  decisions: {
    alone: 'Assigning tasks and owners\nChasing and follow-up\nRun order adjustments on the day',
    cec: 'Budget above the agreed limit\nChanging a date or venue',
    setman: 'New programmes\nCancelling a programme'
  },
  reviewAreas: ['Preparation and planning', 'Communication between teams', 'Delivery on the day', 'Documentation', 'Member care', 'Participant satisfaction'].map((n) => ({ id: uid(), name: n })),
  prayer: { start: '05:00', end: '05:30', note: 'Daily prayer (30 minutes in December, one hour normally)' },
  attendanceMin: 10,
  roleNames: {},
  ratingMax: 5,
  leadershipView: false,
  templates: [
    { id: uid(), name: 'New task', text: 'Hi {name}, you have a new task for {event} ({date}):\n\n• {task}\nDue: {due}\n\nSee it in Driven Command: {link}' },
    { id: uid(), name: 'Prayer slot', text: 'Hi {name}, you are leading prayer on {date}, {time}. The host from Technical will make you co-host when your slot begins. God bless you.' },
    { id: uid(), name: 'Reminder', text: 'Hi {name}, a gentle reminder for {event}: {task} is due {due}. Is everything on track? Reply if you need anything.' },
    { id: uid(), name: 'Thank you', text: 'Hi {name}, thank you for serving at {event}. Your work made a real difference. God bless you.' },
    { id: uid(), name: 'Team note request', text: 'Hi {name}, {event} is done. Please add your team note in Driven Command (what worked, what broke, what to change): {link}' }
  ]
});

export const YEAR_STATUS = [
  ['idea', 'Idea'],
  ['approved', 'Approved'],
  ['prep', 'In prep'],
  ['done', 'Done'],
  ['reviewed', 'Reviewed']
];
export const yearStatusLabel = (s) => (YEAR_STATUS.find((x) => x[0] === s) || ['', 'Idea'])[1];

export const TASK_STATUS = [
  ['todo', 'Not started'],
  ['doing', 'In progress'],
  ['done', 'Done'],
  ['blocked', 'Blocked']
];
export const taskStatusLabel = (s) => (TASK_STATUS.find((x) => x[0] === s) || ['', 'Not started'])[1];

export const ROLES = [
  ['owner', 'Owner'],
  ['coowner', 'Co-owner'],
  ['director', 'Director'],
  ['leadership', 'Setman']
];
const ROLE_NOTE = { owner: 'everything', coowner: 'full access except people, settings and deleting events', director: 'own and team tasks, prayer, notices', leadership: 'director tools plus a read-only overview' };
/** The name shown for a role. The owner can rename these in Settings → General; the stored role never changes. */
export const roleName = (r, settings) => { const c = settings && settings.roleNames && settings.roleNames[r]; return (c && c.trim()) || (ROLES.find((x) => x[0] === r) || ['', r])[1]; };
export const roleLabel = (r, settings) => roleName(r, settings) + (ROLE_NOTE[r] ? ' (' + ROLE_NOTE[r] + ')' : '');

/** Build a programme's checklist from its type's template, dropping physical items for online events. */
export const buildChecklist = (type, format) =>
  (type ? type.checklist : []).map((ph) => ({
    id: ph.id || uid(),
    name: ph.name,
    offset: ph.offset,
    anchor: ph.anchor,
    items: ph.items.filter((i) => !(i.p && format === 'Online')).map((i) => ({ id: uid(), t: i.t, d: false }))
  }));

/** Standard messages added after the first version. The Library offers them to owners whose settings do not have them yet. */
export const NEWER_TEMPLATES = [
  { name: 'Session reminder', text: 'Hi {name}, a reminder that you are leading {event} on {date}{time}. {task}God bless you.' },
  { name: 'Invite', text: 'Hi {name}, you now have access to Driven Command. Open {link} and sign in with {email}.' }
];
