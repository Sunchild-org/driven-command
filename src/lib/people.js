import { lower, clean, teamPeople, isMeIn, splitNames } from './util.js';

/**
 * Everyone who can be given a task or a session: people with access plus team contacts from Settings.
 * Each has the name shown everywhere and `names`, every other name they are listed under (same email).
 */
export function people(settings, members) {
  const out = [];
  const byKey = new Map();
  const add = (name, email, phone, teamId, tag) => {
    const key = lower(email) || lower(name);
    if (!key) return;
    const known = byKey.get(key);
    if (known) {
      if (clean(name) && !known.names.includes(clean(name))) known.names.push(clean(name));
      if (!known.phone && phone) known.phone = phone;
      return;
    }
    const person = { name: clean(name) || email, names: [clean(name) || email], email: lower(email), phone: phone || '', teamId: teamId || '', tag };
    byKey.set(key, person);
    out.push(person);
  };
  members.forEach((m) => add(m.name, m.email, m.phone, (m.teamIds || [])[0], 'Has access'));
  settings.teams.forEach((t) => {
    teamPeople(t).forEach((p) => {
      if (p.name || p.email) add(p.name, p.email, p.phone, t.id, t.name + (p.title ? ' ' + lower(p.title) : ''));
    });
  });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Everyone a typed name could mean: the exact name if someone has it, else everyone it fits ("Ada" fits Ada Obi and Ada Bello). */
export function whoFits(name, everyone) {
  const want = lower(name);
  if (!want) return [];
  const exact = everyone.filter((p) => p.names.some((n) => lower(n) === want));
  return exact.length ? exact : everyone.filter((p) => isMeIn(name, p.names));
}

/** The one person meant: by the saved email first, else by name. Null when nobody fits, or when more than one does. */
export function personFor(name, email, everyone) {
  const byEmail = email && everyone.find((p) => p.email === lower(email));
  if (byEmail) return byEmail;
  const fits = whoFits(name, everyone);
  return fits.length === 1 ? fits[0] : null;
}

/**
 * Is this session (or lead slot) mine? By email when it has one or when the name means one known person;
 * a name nobody can settle still shows to everyone it fits, so nothing goes unseen.
 */
export function isMySession(session, email, names, everyone) {
  const person = personFor(session.who, session.email, everyone);
  if (person && person.email) return person.email === email;
  return isMeIn(session.who, names);
}

/** Typed names put in full where only one person fits ("Ada, Julius" becomes "Ada Obi, Julius Eze"), and the first name that fits several. */
export function settleNames(text, everyone) {
  let unclear = null;
  let changed = false;
  const full = splitNames(text).map((name) => {
    const fits = whoFits(name, everyone);
    if (fits.length > 1 && !unclear) unclear = { name, fits };
    if (fits.length !== 1 || fits[0].names.some((n) => lower(n) === lower(name))) return name;
    changed = true;
    return fits[0].name;
  });
  return { text: changed ? full.join(', ') : clean(text), unclear };
}
