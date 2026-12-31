// Default settings. Everything here is only a starting point: the owner edits all of it in Settings.
import { uid } from './util.js';
import { standardChecklist, buildChecklist, CHECKLIST_VERSION } from './checklists.js';

export { buildChecklist };

const TEAMS = [
  'Technical', 'Secretariat', 'Welfare', 'Venue Management and Sanitation', "Labourers' Directorate",
  'Health and Nutrition', 'Ushering', 'Protocol', 'Media', 'Music', 'Marketing', 'Programmes', 'Prayer',
  'Counselling', 'Operations', 'Finance'
];

export const defaultTypes = () => [
  { id: 'series', name: 'Online series', format: 'Online', series: true, checklist: standardChecklist('series') },
  { id: 'online-day', name: 'One-day online', format: 'Online', series: false, checklist: standardChecklist('') },
  { id: 'physical-day', name: 'One-day physical', format: 'Physical', series: false, checklist: standardChecklist('') },
  hybridType(),
  { id: 'camp', name: 'Multi-day camp', format: 'Physical', series: false, checklist: standardChecklist('camp') },
  { id: 'marathon', name: 'Prayer marathon', format: 'Online', series: false, checklist: standardChecklist('marathon') },
  quickType()
];
/** A small event with no checklist: a meeting, a hangout, a one-off. */
function quickType() { return { id: 'quick', name: 'Quick event', format: 'Physical', series: false, checklist: [] }; }
/** A one-day event in a venue that is also streamed online. */
function hybridType() { return { id: 'hybrid-day', name: 'One-day hybrid', format: 'Hybrid', series: false, checklist: standardChecklist('') }; }
/** Event types added after the first version. Owners get any they do not have yet. */
export const NEWER_TYPES = () => [quickType(), hybridType()];

/* The checklist kind behind each built-in type. Types the owner made are left alone. */
const BUILT_IN_KIND = { series: 'series', 'online-day': '', 'physical-day': '', 'hybrid-day': '', camp: 'camp', marathon: 'marathon' };

/** The owner's types with every built-in type moved to the new standard checklists. Their own types are kept as they are. */
export const upgradeTypes = (types) =>
  (types || []).map((t) => (t.id in BUILT_IN_KIND ? { ...t, checklist: standardChecklist(BUILT_IN_KIND[t.id]) } : t));

/** How many of the owner's types the upgrade would change. */
export const upgradableTypes = (types) => (types || []).filter((t) => t.id in BUILT_IN_KIND).length;

export { CHECKLIST_VERSION };

export const defaultSettings = () => ({
  org: 'Driven Ecclesia',
  currency: '₦',
  formats: ['Online', 'Physical', 'Hybrid'],
  teams: TEAMS.map((n) => ({ id: uid(), name: n, people: [], group: '' })),
  types: defaultTypes(),
  checklistVersion: CHECKLIST_VERSION,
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

/** Standard messages added after the first version. The Library offers them to owners whose settings do not have them yet. */
export const NEWER_TEMPLATES = [
  { name: 'Session reminder', text: 'Hi {name}, a reminder that you are leading {event} on {date}{time}. {task}God bless you.' },
  { name: 'Invite', text: 'Hi {name}, you now have access to Driven Command. Open {link} and sign in with {email}.' }
];

/**
 * Saved settings with the standard list in place of any list that is missing, so no page can fail on a gap.
 * Single values are left alone: a missing checklistVersion is how the app knows to offer the newer checklists.
 * Teams are never made up.
 */
export function completeSettings(saved) {
  if (!saved) return saved;
  const standard = { ...defaultSettings(), teams: [] };
  const whole = { ...saved };
  Object.keys(standard).forEach((key) => {
    if (Array.isArray(standard[key]) && !Array.isArray(saved[key])) whole[key] = standard[key];
    else if (typeof standard[key] === 'object' && !saved[key]) whole[key] = standard[key];
  });
  return whole;
}
