import { lower, clean, teamPeople, isMeIn, splitNames, nameTokens, titlesIn } from './util.js';

/**
 * Everyone who can be given a task or a session: people with access plus team contacts from Settings.
 * Each has the name shown everywhere and `names`, every other name they are listed under (same email).
 */
export function people(settings, members) {
  const out = [];
  const byKey = new Map();
  /* a Teams contact saved with no Gmail, or with one that has no access, is the one member with exactly that name, not a second person */
  const memberCalled = (name) => {
    const same = members.filter((m) => lower(m.name) === lower(name));
    return same.length === 1 ? lower(same[0].email) : '';
  };
  const add = (name, email, phone, teamId, tag) => {
    const isMember = members.some((m) => lower(m.email) === lower(email));
    const key = (isMember && lower(email)) || memberCalled(name) || lower(email) || lower(name);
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
 * Is this session (or lead slot) mine? A slot saved with an email belongs to that person only (or, when that Gmail is not known
 * any more, to whoever has exactly that name). Without one, it goes by the name when that means one known person; a name nobody
 * can settle still shows to everyone it fits, so nothing goes unseen.
 */
export function isMySession(session, email, names, everyone) {
  if (session.email) {
    const saved = lower(session.email);
    if (saved === lower(email)) return true;
    return !everyone.some((p) => p.email === saved) && names.some((n) => lower(n) === lower(session.who));
  }
  const person = personFor(session.who, session.email, everyone);
  if (person && person.email) return person.email === email;
  return isMeIn(session.who, names);
}

/**
 * Is it safe to write this person's full name in place of what was typed? Only when everything typed is part of their name:
 * "Ada" may become "Ada Obi", but "Ada Bello" is never shortened to "Ada", nor "Mrs Ade" turned into "Pst. Ade".
 */
function isShortFor(typed, person) {
  const want = nameTokens(typed), title = titlesIn(typed);
  return want.length > 0 && person.names.some((n) => {
    const has = nameTokens(n), theirs = titlesIn(n);
    return want.every((w) => has.includes(w)) && (!title.length || !theirs.length || title.some((t) => theirs.includes(t)));
  });
}
/** What to save for one typed name: the person's own name and email when it is certainly them, else the name as typed. */
export function nameToSave(typed, everyone) {
  const p = personFor(typed, '', everyone);
  const isThem = p && (isShortFor(typed, p) || p.names.some((n) => lower(n) === lower(typed)));
  return isThem ? { name: p.name, email: p.email } : { name: typed, email: '' };
}

/** Typed names put in full where only one person fits ("Ada, Julius" becomes "Ada Obi, Julius Eze"), and the first name that fits several. */
export function settleNames(text, everyone) {
  let unclear = null;
  let changed = false;
  const full = splitNames(text).map((name) => {
    const fits = whoFits(name, everyone);
    if (fits.length > 1 && !unclear) unclear = { name, fits };
    if (fits.length !== 1 || fits[0].names.some((n) => lower(n) === lower(name)) || !isShortFor(name, fits[0])) return name;
    changed = true;
    return fits[0].name;
  });
  return { text: changed ? full.join(', ') : clean(text), unclear };
}

/** Teams with every empty Gmail filled from the one member with exactly that name. Null when there is nothing to fill. */
export function withGmails(teams, members) {
  let filled = false;
  const fill = (p) => {
    if (clean(p.email) || !clean(p.name)) return p;
    const same = members.filter((m) => m.active !== false && lower(m.name) === lower(p.name));
    if (same.length !== 1) return p;
    filled = true;
    return { ...p, email: lower(same[0].email) };
  };
  const out = teams.map((t) => ({ ...t, people: teamPeople(t).map(fill) }));
  return filled ? out : null;
}
