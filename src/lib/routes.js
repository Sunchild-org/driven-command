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
