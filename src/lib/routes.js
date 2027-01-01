/*
  Which screen a link opens, for each role. Phone alerts send the same link to everyone they go to, so a link
  whose page a person does not have opens the nearest page they do have, never a dead end.
*/

/** Every link an alert can carry. The test opens each one as every role. */
export const ALERT_LINKS = ['#/', '#/reminders', '#/rhythms', '#/tasks', '#/settings/people', '#/alerts?fix=1'];

/** The page to show for the first word of the address. `who` is { full, isOwner, leader }. */
export function pageFor(word, { full, isOwner, leader }) {
  const page = word || 'today';
  if (page === 'reminders') return 'today'; // covers and reminders are on the home screen
  if (page === 'tasks' && !full) return 'today'; // directors' tasks are on theirs
  if (page === 'settings' && !isOwner && full) return 'today';
  if (page === 'overview' && !full && !leader) return 'today';
  return page;
}

const IN_MORE = ['teams', 'library', 'settings', 'account', 'overview', 'alerts'];
/** The button to light in the bottom bar. */
export const navFor = (page) => (page === 'year' ? 'programmes' : IN_MORE.includes(page) ? 'more' : page);

/*
  The way back. The app shows one back button, in the same place, on every page that is not in the bottom bar,
  so a page never has to add its own and none can be left without one.
*/
const NAMES = {
  programmes: 'Events', rhythms: 'Prayer', tasks: 'Tasks', more: 'More', overview: 'Overview', alerts: 'Alerts',
  teams: 'Teams', library: 'Library', settings: 'Settings', account: 'Account'
};
const INNER_NAMES = { programmes: 'Event', teams: 'Team' }; // a page inside a list, such as one event
const MAIN = ['today', 'programmes', 'rhythms', 'tasks', 'more', 'year']; // the bottom bar, and Year plan, which is a tab of Events

const isMain = ({ page, inner }) => MAIN.includes(page) && !inner;
const nameOf = ({ page, inner }, home) => (page === 'today' ? home : (inner && INNER_NAMES[page]) || NAMES[page] || (page === 'year' ? 'Year plan' : home));

/** The pages between the bottom bar and here. `here` is { page, inner, href }. A main page starts again; a page already passed is returned to. */
export function nextTrail(trail, here) {
  if (isMain(here)) return [here];
  const at = trail.findIndex((x) => x.page === here.page && x.inner === here.inner);
  return [...(at < 0 ? trail : trail.slice(0, at)), here];
}

/** Where the back button goes: the page the person came from, or the page above when they came straight here. Null on main pages. */
export function backFrom(trail, home = 'Home') {
  const here = trail[trail.length - 1];
  if (!here || isMain(here)) return null;
  const before = trail[trail.length - 2];
  if (before) return { href: before.href, label: nameOf(before, home) };
  if (here.inner) return { href: '#/' + here.page, label: NAMES[here.page] || home };
  return IN_MORE.includes(here.page) ? { href: '#/more', label: 'More' } : { href: '#/', label: home };
}
