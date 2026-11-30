import { lower, clean, teamPeople } from './util.js';

/** Everyone who can be given a task: people with access plus team contacts from Settings. */
export function people(settings, members) {
  const out = [], seen = new Set();
  const add = (name, email, phone, teamId, tag) => {
    const key = lower(email) || lower(name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ name: clean(name) || email, email: lower(email), phone: phone || '', teamId: teamId || '', tag });
  };
  members.forEach((m) => add(m.name, m.email, m.phone, (m.teamIds || [])[0], 'Has access'));
  settings.teams.forEach((t) => {
    teamPeople(t).forEach((p) => { if (p.name || p.email) add(p.name, p.email, p.phone, t.id, t.name + (p.title ? ' ' + lower(p.title) : '')); });
  });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
