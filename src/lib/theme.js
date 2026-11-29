/*
  Theme handling.

  Two looks: "midnight" (dark) and "daybreak" (light).
  The saved choice is one of: "auto", "midnight", "daybreak".
  "auto" uses Midnight from 6pm to 7am and Daybreak in between.
  The choice is saved on this phone only.
*/

const KEY = 'dc-theme';
export const THEME_CHOICES = [
  ['auto', 'Auto'],
  ['midnight', 'Midnight'],
  ['daybreak', 'Daybreak']
];

const BAR_COLOUR = { midnight: '#0a0d14', daybreak: '#f5f3ee' };

export function getChoice() {
  try {
    const v = localStorage.getItem(KEY);
    return THEME_CHOICES.some(([k]) => k === v) ? v : 'auto';
  } catch (e) {
    return 'auto';
  }
}

export function resolve(choice, now = new Date()) {
  if (choice === 'midnight' || choice === 'daybreak') return choice;
  const h = now.getHours();
  return h >= 18 || h < 7 ? 'midnight' : 'daybreak';
}

export function applyTheme(choice = getChoice()) {
  const theme = resolve(choice);
  const root = document.documentElement;
  if (root.dataset.theme !== theme) root.dataset.theme = theme;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.setAttribute('content', BAR_COLOUR[theme]);
  return theme;
}

export function setChoice(choice) {
  try {
    localStorage.setItem(KEY, choice);
  } catch (e) {
    /* private mode: the choice just lasts until the app closes */
  }
  applyTheme(choice);
}

/** Apply now, and re-check every minute so Auto flips at 6pm and 7am. */
export function initTheme() {
  applyTheme();
  setInterval(() => {
    if (getChoice() === 'auto') applyTheme('auto');
  }, 60 * 1000);
}
