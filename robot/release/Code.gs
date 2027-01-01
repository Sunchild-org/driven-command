// Driven Command calendar robot. Version: 1 January 2027, light.

(() => {
  // src/lib/util.js
  var pad = (n) => String(n).padStart(2, "0");
  var iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  var today = () => iso(/* @__PURE__ */ new Date());
  var parseDate = (s) => s ? /* @__PURE__ */ new Date(s + "T00:00") : null;
  var addDays = (s, n) => {
    const d = parseDate(s);
    if (!d) return "";
    d.setDate(d.getDate() + n);
    return iso(d);
  };
  var daysBetween = (a, b) => {
    const x = parseDate(a), y = parseDate(b);
    if (!x || !y) return null;
    return Math.round((y - x) / 864e5);
  };
  var toMin = (s) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(s || "");
    return m ? +m[1] * 60 + +m[2] : null;
  };
  var clean = (s) => String(s || "").trim().replace(/\s+/g, " ");
  var lower = (s) => clean(s).toLowerCase();
  var filled = (p) => p && (p.name || p.email || p.phone);
  var teamPeople = (t) => {
    if (!t) return [];
    if (Array.isArray(t.people)) return t.people;
    return [["director", "Director"], ["assistant", "Assistant director"]].filter(([k]) => filled(t[k])).map(([k, title]) => ({ id: "legacy-" + k, title, name: t[k].name || "", phone: t[k].phone || "", email: t[k].email || "" }));
  };
  var splitNames = (who) => String(who || "").split(/,|&|\+|;|\/|\band\b/i).map((x) => x.trim()).filter(Boolean);
  var HONORIFICS = ["sir", "ma", "mr", "mrs", "miss", "bro", "sis", "pastor", "pst", "dr", "prof", "min", "minister"];
  var nameTokens = (x) => lower(x).replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !HONORIFICS.includes(w));
  var isMeIn = (who, name) => {
    const segs = splitNames(who).map(nameTokens).filter((t) => t.length);
    return (Array.isArray(name) ? name : [name]).some((n) => {
      const mine = nameTokens(n);
      return mine.length > 0 && segs.some((t) => t.every((w) => mine.includes(w)) || mine.every((w) => t.includes(w)));
    });
  };
  var coverKey = (date, itemId, from) => date + "_" + itemId + "_" + lower(from).replace(/[^a-z0-9]/g, "");
  var withCover = (who, covers, date, itemId) => {
    if (!covers || !who) return who;
    const names = splitNames(who);
    const out = names.map((n) => {
      const c = covers[coverKey(date, itemId, n)];
      return c && c.name ? c.name : n;
    });
    return out.some((n, i) => n !== names[i]) ? out.filter((n, i) => out.indexOf(n) === i).join(", ") : who;
  };
  var tookOver = (docs, email, session) => docs.some((d) => Object.values(d.covers || {}).some((c) => lower(c.email) === lower(email) && c.date === session.date && isForSession(c, session)));
  var slotId = (lead, i) => lead && lead.id ? "i" + lead.id : "l" + i;
  var isForSession = (saved, session) => saved.itemId === session.itemId || !!session.oldItemId && saved.itemId === session.oldItemId;
  var withPrayerCovers = (s) => {
    if (!s || !s.covers) return s;
    const leads = (s.leads || []).map((l, i) => {
      const c = s.covers[coverKey(s.date, s.id + slotId(l, i), l.name)] || s.covers[coverKey(s.date, s.id + "l" + i, l.name)];
      return c ? { ...l, name: c.name, email: c.email || "" } : l;
    });
    const hc = s.host ? s.covers[coverKey(s.date, s.id + "host", s.host)] : null;
    return { ...s, leads, host: hc ? hc.name : s.host, hostEmail: hc ? lower(hc.email) : "" };
  };

  // src/lib/plan.js
  var eventDates = (p, cap = 60) => {
    if (!p || !p.start) return [];
    const n = Math.min((daysBetween(p.start, p.end || p.start) || 0) + 1, cap);
    return Array.from({ length: n }, (_, i) => addDays(p.start, i));
  };
  function prayerItems(sessions, date) {
    return (sessions || []).filter((s) => s.date === date).sort((a, b) => (a.start || "").localeCompare(b.start || "")).flatMap((s) => {
      const title = clean(s.title) || "Prayer";
      const leads = (s.leads || []).filter((l) => clean(l.name));
      if (!leads.length) return [{ id: "pr-" + s.id, time: s.start || "", end: s.end || "", item: title, who: clean(s.host) || clean(s.moderator) || "", usualWho: "", prayer: true, sid: s.id }];
      return leads.map((l, i) => ({ id: "pr-" + s.id + "-" + (l.id || i), time: l.start || s.start || "", end: l.end || "", item: title, who: l.name, usualWho: l.name, prayer: true, sid: s.id }));
    });
  }
  var after4 = (t) => {
    const m = toMin(t);
    return m == null ? 1e9 : m < 240 ? m + 1440 : m;
  };
  function mergePrayer(items, pr) {
    const starts = new Set(pr.map((x) => x.time));
    const keep = items.filter((r) => !(/prayer/i.test(r.item) && starts.has(r.time)));
    return [...keep, ...pr].map((r, i) => ({ r, i })).sort((a, b) => after4(a.r.time) - after4(b.r.time) || a.i - b.i).map((x) => x.r);
  }
  function planFor(prog, priv, date) {
    const lead = prog.leaders && prog.leaders[date] || {};
    const special = (prog.specialDays || []).find((s) => s.date === date);
    const usual = (prog.runOrder || []).filter((r) => clean(r.item));
    let base, src;
    if (special && (special.items || []).some((r) => clean(r.item))) {
      base = special.items;
      src = "special";
    } else if (usual.length) {
      base = usual;
      src = "usual";
    } else {
      const d = (priv && priv.days || []).find((x) => x.date === date);
      base = d ? d.sessions.filter((s) => clean(s.title)).map((s) => ({ id: s.pid || s.id, time: s.ps, end: s.pe, item: s.title, who: s.who })) : [];
      src = "daylog";
    }
    let items = base.filter((r) => clean(r.item)).map((r) => ({ ...r, who: withCover(lead[r.id] ? lead[r.id] : r.who || "", prog.covers, date, r.id), usualWho: r.who || "" }));
    const pr = prayerItems(prog.linkedPrayer, date);
    if (pr.length) items = mergePrayer(items, pr);
    const title = clean(prog.dayTitles && prog.dayTitles[date] || special && special.label || "");
    return { items, src, special, title };
  }
  function todayItems(prog, priv, date) {
    const p = planFor(prog, priv, date);
    const lv = priv && priv.live && priv.live.date === date ? priv.live : prog && prog.board && prog.board.date === date ? prog.board : null;
    if (lv && Array.isArray(lv.items)) return { ...p, items: lv.items.filter((r) => clean(r.item)).map((r) => ({ ...r, who: withCover(r.who, prog.covers, date, r.id) })), adjusted: true };
    return { ...p, adjusted: false };
  }
  function clockMins(items) {
    let prev = null, add = 0;
    return items.map((r) => {
      const m = toMin(r.time);
      if (m == null) return null;
      if (prev != null && m + add < prev) add += 1440;
      prev = m + add;
      return prev;
    });
  }

  // src/lib/sessions.js
  var atTime = (date, mins) => {
    const [y, m, d] = date.split("-").map(Number);
    return new Date(y, m - 1, d, 0, mins);
  };
  var minsOf = (t) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(t || "");
    return m ? +m[1] * 60 + +m[2] : null;
  };
  function sessionsFrom(progs, prayers, days = 2) {
    const t = today(), out = [];
    progs.forEach((p) => {
      if (!p.start || p.status === "idea") return;
      eventDates(p).filter((d) => d >= addDays(t, -1) && d <= addDays(t, days)).forEach((d) => {
        const items = todayItems(p, { live: p.board }, d).items;
        const cm = clockMins(items);
        items.forEach((r, i) => {
          if (!clean(r.who) || cm[i] == null) return;
          splitNames(r.who).forEach((w) => out.push({
            key: p.id + "|" + d + "|" + r.id + "|" + lower(w),
            kind: "event",
            ref: "programmes/" + p.id,
            who: w,
            email: "",
            title: p.name === r.item ? p.name : p.name + ": " + r.item,
            event: p.name,
            item: r.item,
            progId: p.id,
            itemId: r.id,
            date: d,
            time: r.time,
            end: r.end,
            at: atTime(d, cm[i]),
            day: iso(atTime(d, cm[i]))
          }));
        });
      });
    });
    (prayers || []).filter((s) => s.date >= addDays(t, -1) && s.date <= addDays(t, days)).forEach((s) => {
      const base = minsOf(s.start) || 0;
      const title = clean(s.title) || "Prayer";
      const slot = (name, email, start, end, tag, oldTag) => {
        if (!clean(name)) return;
        let m = minsOf(start);
        if (m == null) m = base;
        if (m < base) m += 1440;
        const isHost = tag === "host";
        const key = "pr|" + s.id + "|" + lower(name) + "|";
        out.push({
          key: key + tag,
          oldKey: key + oldTag,
          kind: "prayer",
          isHost,
          ref: "prayers/" + s.id,
          who: name,
          email: lower(email),
          title: title + (isHost ? " (host)" : ""),
          event: title,
          item: title,
          progId: s.programmeId || "",
          itemId: s.id + tag,
          oldItemId: s.id + oldTag,
          date: s.date,
          time: start || s.start,
          end,
          at: atTime(s.date, m),
          day: iso(atTime(s.date, m)),
          isTurn: !isHost && m > base
          // starts after the session itself: their turn, not the beginning
        });
      };
      (s.leads || []).forEach((l, i) => slot(l.name, l.email, l.start, l.end, slotId(l, i), "l" + i));
      slot(s.host, s.hostEmail, s.start, s.end, "host", "host");
    });
    return withoutDoubles(out).sort((a, b) => a.at - b.at);
  }
  function withoutDoubles(list) {
    const slots = list.filter((s) => s.kind === "prayer" && !s.isHost);
    return list.filter((s) => s.kind !== "event" || !slots.some((x) => x.at.getTime() === s.at.getTime() && (isMeIn(s.who, x.who) || isMeIn(x.who, s.who))));
  }
  var endOf = (s) => {
    const em = minsOf(s.end), sm = minsOf(s.time);
    const len = em != null && sm != null ? (em - sm + 1440) % 1440 : 0;
    return new Date(s.at.getTime() + (len > 0 && len <= 600 ? len : 45) * 6e4);
  };
  function eveningBefore(ms, hour, min = 0) {
    const d = new Date(ms);
    if (d.getHours() < 12) d.setDate(d.getDate() - 1);
    d.setHours(hour, min, 0, 0);
    return d.getTime();
  }
  function coverOpensAt(at) {
    const hourBefore = at - 36e5;
    const h = new Date(hourBefore).getHours();
    return h >= 23 || h < 6 ? eveningBefore(hourBefore, 20) : hourBefore;
  }

  // src/lib/people.js
  function people(settings, members) {
    const out = [];
    const byKey = /* @__PURE__ */ new Map();
    const add = (name, email, phone, teamId, tag) => {
      const key = lower(email) || lower(name);
      if (!key) return;
      const known = byKey.get(key);
      if (known) {
        if (clean(name) && !known.names.includes(clean(name))) known.names.push(clean(name));
        if (!known.phone && phone) known.phone = phone;
        return;
      }
      const person = { name: clean(name) || email, names: [clean(name) || email], email: lower(email), phone: phone || "", teamId: teamId || "", tag };
      byKey.set(key, person);
      out.push(person);
    };
    members.forEach((m) => add(m.name, m.email, m.phone, (m.teamIds || [])[0], "Has access"));
    settings.teams.forEach((t) => {
      teamPeople(t).forEach((p) => {
        if (p.name || p.email) add(p.name, p.email, p.phone, t.id, t.name + (p.title ? " " + lower(p.title) : ""));
      });
    });
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  function whoFits(name, everyone) {
    const want = lower(name);
    if (!want) return [];
    const exact = everyone.filter((p) => p.names.some((n) => lower(n) === want));
    return exact.length ? exact : everyone.filter((p) => isMeIn(name, p.names));
  }
  function personFor(name, email, everyone) {
    const byEmail = email && everyone.find((p) => p.email === lower(email));
    if (byEmail) return byEmail;
    const fits = whoFits(name, everyone);
    return fits.length === 1 ? fits[0] : null;
  }

  // robot/core.js
  var APP = "https://sunchild-org.github.io/driven-command/";
  function decodeValue(v) {
    if (v == null) return null;
    if ("stringValue" in v) return v.stringValue;
    if ("integerValue" in v) return Number(v.integerValue);
    if ("doubleValue" in v) return v.doubleValue;
    if ("booleanValue" in v) return v.booleanValue;
    if ("nullValue" in v) return null;
    if ("timestampValue" in v) return v.timestampValue;
    if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue);
    if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
    return null;
  }
  var decodeFields = (f) => {
    const o = {};
    Object.keys(f || {}).forEach((k) => {
      o[k] = decodeValue(f[k]);
    });
    return o;
  };
  var decodeDoc = (d) => ({ id: String(d.name || "").split("/").pop(), ...decodeFields(d.fields) });
  function wantedInvites({ settings, members, progs, prayers }, now = Date.now(), hours = 12) {
    const ppl = people(settings || { teams: [] }, members || []);
    const paused = new Set((members || []).filter((m) => m.active === false).map((m) => lower(m.email)));
    const published = (progs || []).filter((p) => p.published === true);
    const out = [], skipped = [];
    sessionsFrom(published, (prayers || []).map(withPrayerCovers), 2).forEach((s) => {
      if (s.at.getTime() < now - 30 * 6e4) return;
      if (s.at.getTime() > now + hours * 36e5) return;
      const p = personFor(s.who, s.email, ppl);
      if (!p || !clean(p.email) || paused.has(p.email)) {
        skipped.push(s.who);
        return;
      }
      out.push({
        key: s.key + "|" + p.email,
        oldKey: (s.oldKey || s.key) + "|" + p.email,
        email: p.email,
        who: s.who,
        title: s.title,
        start: s.at.getTime(),
        end: endOf(s).getTime(),
        description: "You are " + (s.isHost ? "hosting" : "leading") + " this session. Planned in Driven Command: " + APP + "\nTimes can change. This invite updates itself when the plan does."
      });
    });
    return { wanted: out, skipped: [...new Set(skipped)] };
  }
  function planSync(existing, wanted, now = Date.now()) {
    const have = new Map(existing.map((e) => [e.key, e]));
    const eventFor = (w) => have.get(w.key) || have.get(w.oldKey);
    const kept2 = new Set(wanted.map(eventFor).filter(Boolean));
    const create = wanted.filter((w) => !eventFor(w));
    const update = wanted.map((w) => ({ w, e: eventFor(w) })).filter(({ w, e }) => e && (e.start !== w.start || e.end !== w.end || e.title !== w.title)).map(({ w, e }) => ({ ...w, eventId: e.eventId }));
    const remove = existing.filter((e) => !kept2.has(e) && e.start > now);
    return { create, update, remove };
  }
  var hasChanges = (plan) => plan.create.length + plan.update.length + plan.remove.length > 0;

  // robot/alerts.js
  var HOST_EARLY_MIN = 15;
  var QUIET_FROM_HOUR = 23;
  var QUIET_TO_HOUR = 6;
  var MIN = 6e4;
  var HOUR = 60 * MIN;
  var DAY = 24 * HOUR;
  var CHANGE_WINDOW = 3 * DAY;
  var AFTER_MIDNIGHT = 5;
  var pad2 = (n) => String(n).padStart(2, "0");
  function clock(ms) {
    const d = new Date(ms);
    const h = d.getHours();
    const m = d.getMinutes();
    const suffix = h < 12 ? "am" : "pm";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ":" + pad2(m) + " " + suffix;
  }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var startOfDay = (ms) => {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  };
  function dayWord(ms, now) {
    const days = Math.round((startOfDay(ms) - startOfDay(now)) / DAY);
    if (days === 0) return new Date(ms).getHours() >= 18 ? "tonight" : "today";
    if (days === 1) return "tomorrow";
    return WEEKDAYS[new Date(ms).getDay()];
  }
  function when(ms, now) {
    const day = dayWord(ms, now);
    if (day === "tomorrow" && new Date(ms).getHours() < AFTER_MIDNIGHT) return clock(ms) + ", after midnight tonight";
    const isNear = day === "today" || day === "tonight" || day === "tomorrow";
    return isNear ? clock(ms) + " " + day : day + " at " + clock(ms);
  }
  var isChaseQuiet = (ms) => {
    const h = new Date(ms).getHours();
    return h >= 22 || h < 6;
  };
  var chaseTime = (ms, hour, min = 0) => isChaseQuiet(ms) ? eveningBefore(ms, hour, min) : ms;
  function askTime(at) {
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
    const reach = (name, email) => {
      const person = personFor(name, email, everyone);
      if (!person) return { email: "", unclear: whoFits(name, everyone).length > 1 };
      return { email: hasAccess.has(person.email) ? person.email : "", unclear: false };
    };
    const emailsOf = (test) => members.filter(test).map((m) => lower(m.email)).filter(Boolean);
    const managers = emailsOf((m) => m.role === "owner" || m.role === "coowner");
    const techLeads = emailsOf((m) => m.techLead === true);
    const coverers = emailsOf((m) => m.role === "director" || m.role === "leadership");
    const all = emailsOf(() => true);
    const progs = (data.progs || []).filter((p) => p.published === true);
    const prayers = (data.prayers || []).map(withPrayerCovers);
    const confirmations = data.confirmations || [];
    const coverDocs = [...data.progs || [], ...data.prayers || []];
    const sessions = sessionsFrom(progs, prayers, 8).filter((s) => s.at.getTime() > now - HOUR).map((s) => {
      const { email, unclear } = reach(s.who, s.email);
      const answer = email ? confirmations.find((c) => lower(c.email) === email && c.date === s.date && isForSession(c, s)) : null;
      const covering = !!email && tookOver(coverDocs, email, s);
      return {
        ...s,
        at: s.at.getTime(),
        email,
        unclear,
        isHost: s.isHost === true,
        status: answer ? answer.status : covering ? "ready" : ""
      };
    });
    const covers = [];
    coverDocs.forEach((doc) => {
      Object.entries(doc.covers || {}).forEach(([key, c]) => covers.push({ ...c, key }));
    });
    const tasks = data.tasks || [];
    const setmen = emailsOf((m) => m.role === "leadership");
    return { now, settings, members, managers, techLeads, coverers, setmen, all, progs, tasks, reach, sessions, covers, confirmations, rawPrayers: data.prayers || [] };
  }
  var timed = (kind, s) => ({ id: kind + "|" + s.key + "|" + s.at, old: kind + "|" + (s.oldKey || s.key) });
  var askOf = (s) => ({ id: "ask|" + s.key, old: "ask|" + (s.oldKey || s.key) });
  var without = (list, ...emails) => list.filter((e) => e && !emails.includes(e));
  var doing = (s) => (s.isHost ? "hosting " : "leading ") + s.event;
  function sessionAlerts(ctx) {
    const out = [];
    ctx.sessions.forEach((s) => {
      if (!s.email || s.status === "cant" || s.at <= ctx.now - 5 * MIN) return;
      const base = { to: [s.email], sessionAt: s.at, url: "#/" };
      const join = s.at - HOST_EARLY_MIN * MIN;
      const time = when(s.at, ctx.now);
      if (s.status !== "ready") {
        const chase = { ...base, until: s.at - HOUR, chase: true, line: doing(s) + " at " + time };
        const name = s.isHost ? "hosting " + s.event : s.title;
        out.push({
          ...chase,
          ...askOf(s),
          kind: "ask",
          from: askTime(s.at),
          title: "Please confirm: " + name,
          body: s.isHost ? "You are hosting at " + time + ". Please open the call by " + clock(join) + " and confirm your availability in Driven Command." : "You are leading at " + time + ". Please confirm your availability in Driven Command."
        });
        out.push({
          ...chase,
          ...timed("nudge", s),
          kind: "nudge",
          from: chaseTime(s.at - 3 * HOUR, 21),
          afterAsk: askOf(s).id,
          afterAskOld: askOf(s).old,
          title: "Reminder: " + name,
          body: "You have not yet confirmed. You are " + (s.isHost ? "hosting" : "leading") + " at " + time + ". Please confirm, or let us know if you cannot make it."
        });
      }
      if (s.isHost) {
        out.push({
          ...base,
          ...timed("join", s),
          from: join - 15 * MIN,
          until: join + 5 * MIN,
          title: "Please open the call at " + clock(join),
          body: "You are hosting " + s.event + " at " + clock(s.at) + ". Please have the call ready before the leads arrive."
        });
        return;
      }
      out.push({
        ...base,
        ...timed("h1", s),
        from: s.at - HOUR,
        until: s.at - 10 * MIN,
        title: s.isTurn ? "Your turn is at " + clock(s.at) : s.title + " begins at " + clock(s.at),
        body: (s.isTurn ? s.title + ". " : "You are leading. ") + "Please make sure your data and battery are sufficient."
      });
      out.push({
        ...base,
        ...timed("m10", s),
        from: s.at - 10 * MIN,
        until: s.at + 5 * MIN,
        title: "You are on at " + clock(s.at),
        body: s.title + ". Please be ready to begin."
      });
    });
    return out;
  }
  var forEach = (emails, alert) => [...new Set(emails)].map((email) => ({
    ...alert,
    id: alert.id + "|" + email,
    to: [email],
    ...alert.afterAsk ? { afterAsk: alert.afterAsk + "|" + email } : {}
  }));
  function escalations(ctx) {
    const touched = new Map(ctx.rawPrayers.map((p) => ["prayers/" + p.id, Number(p.updatedAt || p.createdAt) || 0]));
    return ctx.sessions.filter((s) => s.status === "" && s.at > ctx.now).flatMap((s) => {
      const to = without([...ctx.managers, ...s.isHost ? ctx.techLeads : []], s.email);
      const role = s.isHost ? "hosting" : "leading";
      const advice = s.email ? "You may wish to follow up." : s.unclear ? "That name fits more than one person, so nobody was alerted. Please choose the full name on the rota." : "They cannot receive alerts. Please add their email under People.";
      const base = {
        sessionAt: s.at,
        url: "#/reminders",
        until: s.at,
        chase: true,
        line: s.who + (s.isHost ? " (host)" : "") + " at " + when(s.at, ctx.now)
      };
      const justSet = (touched.get(s.ref) || 0) + 15 * MIN;
      return [
        ...forEach(to, {
          ...base,
          ...timed("esc", s),
          kind: "esc",
          from: Math.max(chaseTime(s.at - 2 * HOUR, 21, 30), justSet),
          title: "Awaiting confirmation: " + s.who,
          body: s.who + " has not yet confirmed " + role + " " + s.event + " at " + when(s.at, ctx.now) + ". " + advice
        }),
        /* `afterAsk`: only when the first notice went out at least an hour ago */
        ...forEach(to, {
          ...base,
          id: "late|" + s.key + "|" + s.at,
          kind: "late",
          afterAsk: timed("esc", s).id,
          afterAskOld: timed("esc", s).old,
          from: Math.max(s.at - 45 * MIN, justSet),
          title: "Still not confirmed: " + s.who,
          body: s.who + " is " + role + " " + s.event + " at " + clock(s.at) + ". " + (s.email ? "Please call them, or find someone to cover." : advice)
        })
      ];
    });
  }
  function missingHosts(ctx) {
    return ctx.rawPrayers.map(withPrayerCovers).filter((p) => !clean(p.host) && minsOf(p.start) != null).map((p) => ({ p, at: atTime(p.date, minsOf(p.start)).getTime() })).filter(({ at }) => at > ctx.now).flatMap(({ p, at }) => forEach([...ctx.techLeads, ...ctx.managers], {
      id: "nohost|" + p.id + "|" + at,
      old: "nohost|" + p.id,
      kind: "nohost",
      chase: true,
      sessionAt: at,
      url: "#/rhythms",
      from: chaseTime(at - 3 * HOUR, 20),
      until: at,
      line: (clean(p.title) || "Prayer") + " at " + when(at, ctx.now),
      title: "Host needed: " + (clean(p.title) || "Prayer"),
      body: "The session at " + when(at, ctx.now) + " has no host assigned. Please assign one under Prayer."
    }));
  }
  function cantMakeIt(ctx) {
    const out = [];
    ctx.confirmations.filter((c) => c.status === "cant").forEach((c) => {
      const isTheirs = (x) => x.email ? x.email === lower(c.email) : isMeIn(x.who, [c.name]);
      const s = ctx.sessions.find((x) => x.date === c.date && isForSession(c, x) && isTheirs(x));
      if (!s || s.at <= ctx.now) return;
      const who = clean(c.name) || "Someone";
      const verb = s.isHost ? "host" : "lead";
      out.push({
        id: "cant|" + c.id + "|mgr",
        to: without(ctx.managers, lower(c.email)),
        sessionAt: s.at,
        url: "#/reminders",
        from: Number(c.at) || ctx.now,
        until: s.at,
        title: "Cover needed: " + s.title,
        body: who + " is unable to " + verb + " at " + when(s.at, ctx.now) + ". Please arrange cover."
      });
      out.push({
        id: "nocover|" + c.id + "|" + s.at,
        to: without(ctx.managers, lower(c.email)),
        sessionAt: s.at,
        url: "#/reminders",
        from: Math.max(s.at - 30 * MIN, (Number(c.at) || 0) + 10 * MIN),
        until: s.at,
        title: "Still no cover: " + s.title,
        body: "Nobody has taken over from " + who + " yet. The session is at " + clock(s.at) + ". Please call someone, or take it yourself."
      });
      out.push({
        id: "cant|" + c.id + "|all",
        to: without(ctx.coverers, lower(c.email)),
        sessionAt: s.at,
        url: "#/",
        from: coverOpensAt(s.at),
        until: s.at,
        title: "Cover needed: " + s.title,
        body: who + " is unable to " + verb + " at " + when(s.at, ctx.now) + `. If you are available, tap "I'll take it" in Driven Command. The first to accept will ` + verb + "."
      });
    });
    return out;
  }
  function coverTime(c) {
    if (!c.date) return 0;
    const mins = minsOf(c.time);
    return atTime(c.date, mins == null ? 23 * 60 + 59 : mins).getTime();
  }
  function coverAlerts(ctx) {
    const out = [];
    ctx.covers.forEach((c) => {
      const at = coverTime(c);
      const isHosting = / \(host\)$/.test(c.item || "");
      const verb = isHosting ? " will host " : " will lead ";
      const item = clean(c.item).replace(/ \(host\)$/, "");
      const isRecent = Number(c.at) > ctx.now - 6 * HOUR;
      if (!c.date || at <= ctx.now || !isRecent) return;
      out.push({
        id: "cover|" + c.key + "|from",
        to: without([lower(c.fromEmail)], lower(c.email)),
        sessionAt: at,
        url: "#/",
        from: Number(c.at),
        until: at,
        title: c.name + " is covering for you",
        body: c.name + verb + (item || "your session") + " at " + when(at, ctx.now) + ". You are no longer needed for this session."
      });
      out.push({
        id: "cover|" + c.key + "|mgr",
        to: without(ctx.managers, lower(c.email), lower(c.fromEmail)),
        sessionAt: at,
        url: "#/reminders",
        from: Number(c.at),
        until: at,
        title: "Cover confirmed: " + (item || "a session"),
        body: c.name + verb + "in place of " + c.from + " at " + when(at, ctx.now) + "."
      });
    });
    return out;
  }
  function weeklyPreview(ctx) {
    const d = new Date(ctx.now);
    if (d.getDay() !== 0) return [];
    const from = new Date(d).setHours(18, 0, 0, 0);
    const until = new Date(d).setHours(21, 0, 0, 0);
    const monday = startOfDay(ctx.now) + DAY;
    const nextMonday = monday + 7 * DAY;
    const week = ctx.sessions.filter((s) => s.email && s.at >= monday && s.at < nextMonday);
    const byEmail = {};
    week.forEach((s) => {
      (byEmail[s.email] = byEmail[s.email] || []).push(s);
    });
    return Object.entries(byEmail).map(([email, list]) => ({
      id: "week|" + email + "|" + monday,
      to: [email],
      sessionAt: monday,
      url: "#/",
      quietAlways: true,
      from,
      until,
      title: "Your schedule this week (" + list.length + ")",
      body: list.slice(0, 5).map((s) => (s.isHost ? s.event + " (host)" : s.title) + ", " + when(s.at, ctx.now)).join("; ") + (list.length > 5 ? "; and more" : "") + ". If you cannot make any of these, please let us know in Driven Command."
    }));
  }
  function eventStart(p, date) {
    const mins = clockMins(todayItems(p, { live: p.board }, date).items).find((m) => m != null);
    return mins == null ? null : atTime(date, mins).getTime();
  }
  function venueOf(p) {
    if (p.format === "Online") return "";
    const place = [clean(p.venueName), clean(p.venueLoc)].filter(Boolean).join(", ");
    return place ? " at " + place : "";
  }
  function eventAlerts(ctx) {
    const out = [];
    ctx.progs.forEach((p) => {
      const dates = eventDates(p);
      const first = dates[0];
      if (!first || p.status === "idea") return;
      const dayStart = atTime(first, 0).getTime();
      if (dayStart + DAY <= ctx.now) return;
      const name = clean(p.name) || "Our event";
      const start = eventStart(p, first);
      const physical = p.format !== "Online";
      const callMins = physical ? minsOf(p.callTime) : null;
      const call2 = callMins == null ? null : atTime(first, callMins).getTime();
      const url = "#/programmes/" + p.id;
      const base = { to: ctx.all, url, sessionAt: start || dayStart + 12 * HOUR };
      const lastDay = dates[dates.length - 1];
      const parts = [start ? "Starts at " + clock(start) + venueOf(p) : "Takes place tomorrow" + venueOf(p)];
      if (call2) parts.push("Team call time: " + clock(call2));
      if (lastDay !== first) parts.push("Runs until " + WEEKDAYS[atTime(lastDay, 0).getDay()]);
      out.push({
        ...base,
        id: "ev|eve|" + p.id + "|" + first,
        from: dayStart - 5 * HOUR,
        until: dayStart - HOUR,
        title: "Tomorrow: " + name,
        body: parts.join(". ") + ". Please plan ahead."
      });
      if (call2) {
        out.push({
          ...base,
          id: "ev|call|" + p.id + "|" + first,
          sessionAt: call2,
          from: call2 - HOUR,
          until: call2,
          title: "Team call at " + clock(call2) + ": " + name,
          body: "Please arrive" + venueOf(p) + " by " + clock(call2) + "."
        });
      }
      if (start && !call2) {
        out.push({
          ...base,
          id: "ev|soon|" + p.id + "|" + first,
          sessionAt: start,
          from: start - 30 * MIN,
          until: start + 5 * MIN,
          title: name + " starts at " + clock(start),
          body: physical ? "Please be in place and ready" + venueOf(p) + "." : "Please join on time."
        });
      }
      if (Number(p.openItems) > 0) {
        const nineAm = dayStart - 2 * DAY + 9 * HOUR;
        out.push({
          id: "ev|list|" + p.id + "|" + first,
          to: ctx.managers,
          url,
          sessionAt: dayStart,
          from: nineAm,
          until: dayStart,
          title: "Checklist: " + name,
          body: name + " is in 2 days. " + p.openItems + (p.openItems === 1 ? " checklist item is" : " checklist items are") + " still open."
        });
      }
    });
    return out;
  }
  function taskPeople(t, members) {
    if (t.assigneeEmail) return [lower(t.assigneeEmail)];
    if (!t.teamId) return [];
    return members.filter((m) => (m.teamIds || []).includes(t.teamId)).map((m) => lower(m.email)).filter(Boolean);
  }
  function dueWords(deadline, now) {
    if (!deadline) return "";
    const noon = atTime(deadline, 12 * 60).getTime();
    const days = Math.round((startOfDay(noon) - startOfDay(now)) / DAY);
    if (days < 0) return "overdue";
    if (days > 6) return "due " + new Date(noon).getDate() + " " + MONTHS[new Date(noon).getMonth()];
    return "due " + (days === 0 ? "today" : dayWord(noon, now));
  }
  function taskAlerts(ctx) {
    const out = [];
    ctx.tasks.forEach((t) => {
      if (t.status === "done") return;
      const title = clean(t.title) || "A task";
      const event = clean(t.programmeName) ? " for " + clean(t.programmeName) : "";
      const to = taskPeople(t, ctx.members);
      const created = Number(t.createdAt) || 0;
      const opened = Number(t.seenAt) >= created;
      const base = { to, url: "#/tasks" };
      const due = dueWords(t.deadline, ctx.now);
      if (to.length && !opened && created) {
        out.push({
          ...base,
          id: "task|new|" + t.id + "|" + created,
          sessionAt: created + DAY,
          from: created,
          until: created + DAY,
          title: "New task: " + title,
          body: "You have been assigned a task" + event + (due ? ", " + due : "") + ". Please open Driven Command to view the details."
        });
        out.push({
          ...base,
          id: "task|unseen|" + t.id + "|" + created,
          sessionAt: created + 2 * DAY,
          from: created + DAY,
          until: created + 2 * DAY,
          title: "Reminder: " + title,
          body: "This task" + event + " has not been opened yet. Please take a look when you can."
        });
      }
      if (to.length && t.deadline) {
        const dueDay = atTime(t.deadline, 0).getTime();
        out.push({
          ...base,
          id: "task|due|" + t.id + "|" + t.deadline,
          sessionAt: dueDay + 12 * HOUR,
          from: dueDay + 8 * HOUR,
          until: dueDay + 22 * HOUR,
          title: "Due today: " + title,
          body: "This task" + event + " is due today. Please mark it done in Driven Command once complete."
        });
        out.push({
          ...base,
          id: "task|late|" + t.id + "|" + t.deadline,
          sessionAt: dueDay + DAY + 12 * HOUR,
          from: dueDay + DAY + 9 * HOUR,
          until: dueDay + DAY + 22 * HOUR,
          title: "Overdue: " + title,
          body: "This task" + event + " was due yesterday. Please update it, or raise a problem if you are stuck."
        });
      }
      const flag = t.flag;
      if (flag && flag.open && Number(flag.at) > ctx.now - 6 * HOUR) {
        out.push({
          id: "task|flag|" + t.id + "|" + flag.at,
          to: without(ctx.managers, lower(flag.by)),
          url: "#/tasks",
          sessionAt: ctx.now,
          from: Number(flag.at),
          until: Number(flag.at) + 6 * HOUR,
          title: "Problem raised: " + title,
          body: clean(flag.text).slice(0, 140) || "A problem was raised on this task. Please take a look."
        });
      }
    });
    return out;
  }
  var plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
  var dayIso = (ms) => iso(new Date(ms));
  function dailyBrief(ctx) {
    const date = dayIso(ctx.now);
    const sevenAm = startOfDay(ctx.now) + 7 * HOUR;
    const base = { url: "#/", sessionAt: sevenAm + 3 * HOUR, from: sevenAm, until: sevenAm + 3 * HOUR };
    const dayEnd = startOfDay(ctx.now) + DAY + AFTER_MIDNIGHT * HOUR;
    const sessions = ctx.sessions.filter((s) => s.at > ctx.now && s.at < dayEnd);
    const timeOf = (s) => dayIso(s.at) === date ? clock(s.at) : when(s.at, ctx.now);
    const openTasks = ctx.tasks.filter((t) => t.status !== "done");
    const out = [];
    const mine = (email) => {
      const parts = [];
      const own = sessions.filter((s) => s.email === email && s.status !== "cant");
      if (own.length) parts.push("You are " + own.map((s) => doing(s) + " at " + timeOf(s)).join("; "));
      const myTasks = openTasks.filter((t) => taskPeople(t, ctx.members).includes(email));
      const dueToday = myTasks.filter((t) => t.deadline === date).length;
      const overdue2 = myTasks.filter((t) => t.deadline && t.deadline < date).length;
      if (dueToday) parts.push(plural(dueToday, "task") + " due today");
      if (overdue2) parts.push(plural(overdue2, "task") + " overdue");
      return parts;
    };
    const unconfirmed = sessions.filter((s) => s.status === "" && askTime(s.at) <= ctx.now).length;
    const noHost = ctx.rawPrayers.filter((p) => p.date === date && !clean(p.host) && minsOf(p.start) != null).length;
    const events = ctx.progs.filter((p) => eventDates(p).includes(date)).map((p) => clean(p.name)).filter(Boolean);
    const due = openTasks.filter((t) => t.deadline === date).length;
    const overdue = openTasks.filter((t) => t.deadline && t.deadline < date).length;
    const problems = openTasks.filter((t) => t.flag && t.flag.open).length;
    const whole = [];
    const led = sessions.filter((s) => !s.isHost).length;
    if (led) {
      const notes = [
        unconfirmed ? plural(unconfirmed, "person").replace("persons", "people") + " not yet confirmed" : "",
        noHost ? plural(noHost, "session") + " without a host" : ""
      ].filter(Boolean);
      whole.push(plural(led, "session") + (notes.length ? " (" + notes.join(", ") + ")" : ""));
    }
    if (events.length) whole.push((events.length === 1 ? "Event: " : "Events: ") + events.join(", "));
    if (due || overdue) whole.push("Tasks: " + [due ? due + " due today" : "", overdue ? overdue + " overdue" : ""].filter(Boolean).join(", "));
    if (problems) whole.push(plural(problems, "open problem"));
    ctx.managers.forEach((email) => {
      const parts = [...mine(email), ...whole];
      if (!parts.length) return;
      out.push({ ...base, id: "brief|" + email + "|" + date, to: [email], title: "Good morning. Today's brief", body: parts.join(". ") + "." });
    });
    without(ctx.all, ...ctx.managers).forEach((email) => {
      const parts = mine(email);
      if (!parts.length) return;
      out.push({ ...base, id: "brief|" + email + "|" + date, to: [email], title: "Good morning. Your day", body: parts.join(". ") + "." });
    });
    return out;
  }
  function mondaySummary(ctx) {
    const d = new Date(ctx.now);
    if (d.getDay() !== 1 || !ctx.setmen.length) return [];
    const monday = dayIso(ctx.now);
    const sunday = addDays(monday, 6);
    const eightAm = startOfDay(ctx.now) + 8 * HOUR;
    const week = ctx.sessions.filter((s) => s.date >= monday && s.date <= sunday && !s.isHost);
    const noHost = ctx.rawPrayers.filter((p) => p.date >= monday && p.date <= sunday && !clean(p.host) && minsOf(p.start) != null).length;
    const events = ctx.progs.filter((p) => p.start && p.start <= sunday && (p.end || p.start) >= monday).map((p) => clean(p.name)).filter(Boolean);
    const open = ctx.tasks.filter((t) => t.status !== "done");
    const overdue = open.filter((t) => t.deadline && t.deadline < monday).length;
    const parts = [plural(week.length, "session") + " planned" + (noHost ? ", " + noHost + " still without a host" : "")];
    if (events.length) parts.push((events.length === 1 ? "Event: " : "Events: ") + events.join(", "));
    parts.push("Tasks: " + open.length + " open" + (overdue ? ", " + overdue + " overdue" : ""));
    return [{
      id: "monday|" + monday,
      to: ctx.setmen,
      url: "#/",
      sessionAt: eightAm + 3 * HOUR,
      from: eightAm,
      until: eightAm + 3 * HOUR,
      title: "The week ahead",
      body: parts.join(". ") + "."
    }];
  }
  function weeklyThanks(ctx) {
    const d = new Date(ctx.now);
    if (d.getDay() !== 6) return [];
    const saturday = dayIso(ctx.now);
    const monday = addDays(saturday, -5);
    const fivePm = startOfDay(ctx.now) + 17 * HOUR;
    const count = {};
    const served = (who, email) => {
      const person = ctx.reach(who, email);
      if (person.email) count[person.email] = (count[person.email] || 0) + 1;
    };
    ctx.rawPrayers.map(withPrayerCovers).filter((p) => p.date >= monday && p.date <= saturday && atTime(p.date, minsOf(p.start) || 0).getTime() <= ctx.now).forEach((p) => {
      (p.leads || []).forEach((l) => clean(l.name) && served(l.name, l.email));
      if (clean(p.host)) served(p.host, p.hostEmail);
    });
    ctx.progs.forEach((p) => {
      eventDates(p).filter((date) => date >= monday && date <= saturday).forEach((date) => {
        todayItems(p, { live: p.board }, date).items.filter((it) => !it.prayer && clean(it.who)).forEach((it) => splitNames(it.who).forEach((name) => served(name)));
      });
    });
    return Object.entries(count).map(([email, n]) => ({
      id: "thanks|" + email + "|" + saturday,
      to: [email],
      url: "#/",
      sessionAt: fivePm + HOUR,
      from: fivePm,
      until: fivePm + 3 * HOUR,
      title: "Thank you for serving this week",
      body: "You served in " + plural(n, "session") + " this week. Your faithfulness keeps Driven Ecclesia running. God bless you."
    }));
  }
  function snapshot(ctx) {
    const snap = { time: ctx.now, people: {} };
    ctx.sessions.filter((s) => s.email && s.at > ctx.now && s.at <= ctx.now + CHANGE_WINDOW).forEach((s) => {
      const mine = snap.people[s.email] = snap.people[s.email] || {};
      mine[s.key] = { at: s.at, title: s.isHost ? s.event + " (host)" : s.title, date: s.date, itemId: s.itemId, oldItemId: s.oldItemId, ask: askTime(s.at) };
    });
    return snap;
  }
  function keepUntold(snap, oldSnap, alerts, isTold) {
    const kept2 = { ...snap, since: {} };
    if (!oldSnap || !oldSnap.people) return kept2;
    alerts.filter((a) => a.id.startsWith("chg|") && !isTold(a)).forEach((a) => {
      const email = a.to[0];
      kept2.people[email] = oldSnap.people[email] || {};
      kept2.since[email] = oldSnap.since && oldSnap.since[email] || oldSnap.time;
    });
    return kept2;
  }
  function changeAlerts(ctx, oldSnap, newSnap) {
    if (!oldSnap || !oldSnap.people) return [];
    const out = [];
    const coveredFrom = (email, x) => ctx.covers.some((c) => lower(c.fromEmail) === email && c.date === x.date && isForSession(c, x));
    const coveredBy = (email, x) => ctx.covers.some((c) => lower(c.email) === email && c.date === x.date && isForSession(c, x));
    const stillAhead = (at) => at > ctx.now + 10 * MIN;
    const emails = /* @__PURE__ */ new Set([...Object.keys(oldSnap.people), ...Object.keys(newSnap.people)]);
    const seenAt = (email) => oldSnap.since && oldSnap.since[email] || oldSnap.time;
    const idOf = (email, key, what) => "chg|" + email + "|" + key + "|" + what + "|" + seenAt(email);
    emails.forEach((email) => {
      const before = oldSnap.people[email] || {};
      const after = newSnap.people[email] || {};
      const added = Object.keys(after).filter((key) => !before[key]);
      const gone = Object.keys(before).filter((key) => !after[key]);
      const moved = Object.keys(after).filter((key) => before[key]).map((key) => ({ key, old: before[key], x: after[key] }));
      gone.slice().forEach((oldKey) => {
        const old = before[oldKey];
        const same = added.filter((key2) => after[key2].title === old.title && after[key2].date === old.date);
        const key = same.find((k) => after[k].at === old.at) || same[0];
        if (!key) return;
        added.splice(added.indexOf(key), 1);
        gone.splice(gone.indexOf(oldKey), 1);
        moved.push({ key, old, x: after[key] });
      });
      added.forEach((key) => {
        const x = after[key];
        const wouldHaveSeen = x.at <= seenAt(email) + CHANGE_WINDOW;
        if (!wouldHaveSeen || coveredBy(email, x) || !stillAhead(x.at)) return;
        out.push({
          id: idOf(email, key, "add"),
          to: [email],
          sessionAt: x.at,
          url: "#/",
          from: ctx.now,
          until: x.at,
          alsoMark: x.ask <= ctx.now ? ["ask|" + key] : [],
          title: "New assignment: " + x.title,
          body: "You are scheduled for " + when(x.at, ctx.now) + ". Please confirm your availability in Driven Command."
        });
      });
      moved.filter(({ old, x }) => old.at !== x.at && stillAhead(x.at)).forEach(({ key, old, x }) => {
        out.push({
          id: idOf(email, key, "move " + x.at),
          to: [email],
          sessionAt: x.at,
          url: "#/",
          from: ctx.now,
          until: x.at,
          title: "Time changed: " + x.title,
          body: "Now at " + when(x.at, ctx.now) + " (previously " + when(old.at, ctx.now) + ")."
        });
      });
      gone.forEach((key) => {
        const x = before[key];
        if (!stillAhead(x.at) || coveredFrom(email, x)) return;
        out.push({
          id: idOf(email, key, "off"),
          to: [email],
          sessionAt: x.at,
          url: "#/",
          from: ctx.now,
          until: x.at,
          title: "Schedule update: " + x.title,
          body: "You are no longer scheduled for " + when(x.at, ctx.now) + ". Please check Driven Command for the latest plan."
        });
      });
    });
    return out;
  }
  function planAlerts(data, now = Date.now(), oldSnap = null) {
    const ctx = makeContext(data, now);
    const snap = snapshot(ctx);
    const alerts = [
      ...sessionAlerts(ctx),
      ...escalations(ctx),
      ...missingHosts(ctx),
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
  var isQuiet = (now) => {
    const h = new Date(now).getHours();
    return h >= QUIET_FROM_HOUR || h < QUIET_TO_HOUR;
  };
  var listOf = (alerts) => alerts.slice(0, 6).map((a) => a.line).join("; ") + (alerts.length > 6 ? "; and " + (alerts.length - 6) + " more" : "");
  var BUNDLES = {
    ask: {
      within: 0,
      title: (n) => "Please confirm your " + n + " sessions",
      body: (l) => "You are " + listOf(l) + ". Please confirm each one in Driven Command."
    },
    nudge: {
      within: 12 * HOUR,
      title: (n) => "Reminder: " + n + " sessions to confirm",
      body: (l) => "You are " + listOf(l) + ". Please confirm, or let us know if you cannot make it."
    },
    esc: {
      within: 12 * HOUR,
      title: (n) => n + " not confirmed yet",
      body: (l) => listOf(l) + ". You may wish to follow up."
    },
    late: {
      within: 2 * HOUR,
      title: (n) => n + " still not confirmed",
      body: (l) => listOf(l) + ". Please call them, or find someone to cover."
    },
    nohost: {
      within: 24 * HOUR,
      title: (n) => "Host needed for " + n + " sessions",
      body: (l) => listOf(l) + ". Please assign hosts under Prayer."
    }
  };
  var mayComeEarly = (a) => a.kind ? BUNDLES[a.kind].within : 0;
  function bundled(due, waiting, now) {
    const out = due.filter((a) => !a.kind);
    const groups = /* @__PURE__ */ new Map();
    due.filter((a) => a.kind).forEach((a) => {
      const key = a.kind + "|" + a.to[0];
      groups.set(key, [...groups.get(key) || [], a]);
    });
    groups.forEach((list, key) => {
      const { within, title, body } = BUNDLES[list[0].kind];
      const early = waiting.filter((a) => a.kind + "|" + a.to[0] === key && a.from > now && a.sessionAt - now <= within);
      const all = [...list, ...early].sort((a, b) => a.sessionAt - b.sessionAt);
      if (all.length === 1) {
        out.push(all[0]);
        return;
      }
      const alsoMark = all.slice(1).map((a) => a.id);
      out.push({ ...all[0], alsoMark, title: title(all.length), body: body(all) });
    });
    return out;
  }
  function dueNow(alerts, now, sent = {}) {
    const isOpen = (a) => {
      if (sent[a.id] || now > a.until) return false;
      if (a.chase && isChaseQuiet(now)) return false;
      if (isQuiet(now) && (a.quietAlways || a.sessionAt - now > 8 * HOUR)) return false;
      if (a.afterAsk) {
        const askedAt = sent[a.afterAsk];
        if (!askedAt || askedAt > now - HOUR) return false;
      }
      return true;
    };
    const open = alerts.filter(isOpen);
    const due = open.filter((a) => now >= a.from);
    const covered = new Set(due.flatMap((a) => a.alsoMark || []));
    return bundled(due.filter((a) => !covered.has(a.id)), open.filter((a) => a.kind && !covered.has(a.id)), now);
  }
  function testAlerts(tokens, tested = {}, now = Date.now()) {
    return (tokens || []).filter((t) => t.token && Number(t.testAt) > (tested[t.id] || 0) && Number(t.testAt) > now - HOUR).map((t) => ({
      id: "test|" + t.id + "|" + t.testAt,
      tokens: [t.token],
      tokenId: t.id,
      testAt: Number(t.testAt),
      from: Number(t.testAt),
      until: Number(t.testAt) + HOUR,
      url: "#/",
      title: "Alerts are on",
      body: "This phone will now receive Driven Command alerts. You may close the app."
    }));
  }

  // robot/glue.js
  var MIN2 = 6e4;
  var DAY2 = 24 * 60 * MIN2;
  var MAX_CAL_CHANGES = 40;
  var MAX_PUSHES = 150;
  var KEEP_SENT_DAYS = 10;
  var QUICK_RETRIES = 5;
  var FULL_EVERY_MS = 9.5 * MIN2;
  var RETRY_FULL_MS = 1.8 * MIN2;
  var LOOKAHEAD_MS = 60 * MIN2;
  var BUSY_MS = 9e4;
  var CAL_BUSY_MS = 6 * MIN2;
  var WAKE_COST_MS = 700;
  var SAVER_MINUTES = 60;
  var SAVER_LOOK_MS = 2.5 * MIN2;
  var BRAKE_MINUTES = 75;
  var CUT_OFF_MS = 6 * MIN2;
  var CHECK_HOURS = [6, 18];
  var TELL_FROM_HOUR = 6;
  var TELL_TO_HOUR = 22;
  var APP2 = "https://sunchild-org.github.io/driven-command/";
  var LOOK_FROM_HOUR = 5;
  var PROPS = () => PropertiesService.getScriptProperties();
  var CACHE = () => CacheService.getScriptCache();
  var account = null;
  var signIn = "";
  function serviceAccount() {
    if (account) return account;
    const text = PROPS().getProperty("SERVICE_ACCOUNT");
    if (!text) throw new Error("SERVICE_ACCOUNT is not set. See the setup steps.");
    account = JSON.parse(text);
    return account;
  }
  function accessToken() {
    if (!signIn) signIn = CACHE().get("google-token-2") || newAccessToken();
    return signIn;
  }
  function newAccessToken() {
    const key = serviceAccount();
    const now = Math.floor(Date.now() / 1e3);
    const b64 = (o) => Utilities.base64EncodeWebSafe(JSON.stringify(o)).replace(/=+$/, "");
    const claims = {
      iss: key.client_email,
      scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600
    };
    const unsigned = b64({ alg: "RS256", typ: "JWT" }) + "." + b64(claims);
    const signature = Utilities.base64EncodeWebSafe(Utilities.computeRsaSha256Signature(unsigned, key.private_key)).replace(/=+$/, "");
    const res = UrlFetchApp.fetch("https://oauth2.googleapis.com/token", {
      method: "post",
      payload: { grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: unsigned + "." + signature },
      muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) throw new Error("Could not sign in to Firebase: " + res.getContentText().slice(0, 200));
    const fresh = JSON.parse(res.getContentText()).access_token;
    CACHE().put("google-token-2", fresh, 3e3);
    return fresh;
  }
  var projectId = () => serviceAccount().project_id;
  var firestore = () => "https://firestore.googleapis.com/v1/projects/" + projectId() + "/databases/(default)/documents";
  function call(url, options) {
    const res = UrlFetchApp.fetch(url, Object.assign({ headers: { Authorization: "Bearer " + accessToken() }, muteHttpExceptions: true }, options || {}));
    if (res.getResponseCode() >= 300) throw new Error("Firebase said " + res.getResponseCode() + ": " + res.getContentText().slice(0, 200));
    return JSON.parse(res.getContentText());
  }
  var getDoc = (path) => decodeDoc(call(firestore() + "/" + path));
  var isoDay = (d) => Utilities.formatDate(d, Session.getScriptTimeZone(), "yyyy-MM-dd");
  var daysAgo = (n) => isoDay(new Date(Date.now() - n * DAY2));
  function listCol(col) {
    const out = [];
    let page = "";
    do {
      const res = call(firestore() + "/" + col + "?pageSize=300" + (page ? "&pageToken=" + page : ""));
      (res.documents || []).forEach((d) => out.push(decodeDoc(d)));
      page = res.nextPageToken || "";
    } while (page);
    return out;
  }
  var typed = (v) => typeof v === "number" ? { integerValue: String(Math.round(v)) } : { stringValue: v };
  function queryRequest(col, where, extra) {
    const filters = where.map(([field, op, value]) => ({ fieldFilter: { field: { fieldPath: field }, op, value: typed(value) } }));
    const query = Object.assign({
      from: [{ collectionId: col }],
      where: filters.length === 1 ? filters[0] : { compositeFilter: { op: "AND", filters } }
    }, extra || {});
    return {
      url: firestore() + ":runQuery",
      method: "post",
      contentType: "application/json",
      muteHttpExceptions: true,
      headers: { Authorization: "Bearer " + accessToken() },
      payload: JSON.stringify({ structuredQuery: query })
    };
  }
  function runQueries(requests) {
    return UrlFetchApp.fetchAll(requests).map((res) => {
      if (res.getResponseCode() >= 300) throw new Error("Firebase said " + res.getResponseCode() + ": " + res.getContentText().slice(0, 200));
      return JSON.parse(res.getContentText()).filter((x) => x.document).map((x) => decodeDoc(x.document));
    });
  }
  var PART = 8e3;
  function putBig(set, name, value) {
    const text = JSON.stringify(value);
    const parts = Math.ceil(text.length / PART) || 1;
    const entries = { [name + ":n"]: String(parts) };
    for (let i = 0; i < parts; i++) entries[name + ":" + i] = text.slice(i * PART, (i + 1) * PART);
    set(entries);
  }
  function getBig(get, name) {
    const n = Number(get(name + ":n"));
    if (!n) return null;
    let text = "";
    for (let i = 0; i < n; i++) {
      const part = get(name + ":" + i);
      if (part == null) return null;
      text += part;
    }
    return JSON.parse(text);
  }
  function countOpenItems(progs) {
    const soon = isoDay(new Date(Date.now() + 3 * DAY2));
    progs.filter((p) => p.published === true && p.start >= daysAgo(0) && p.start <= soon).forEach((p) => {
      try {
        const priv = getDoc("programmes/" + p.id + "/private/main");
        p.openItems = (priv.checklist || []).reduce((n, phase) => n + (phase.items || []).filter((i) => !i.d).length, 0);
      } catch (e) {
        p.openItems = 0;
      }
    });
  }
  function kept(name, minutes, read) {
    const cache = CACHE();
    const hit = getBig((k) => cache.get(k), name);
    if (hit) return hit;
    const fresh = { at: Date.now(), value: read() };
    putBig((entries) => cache.putAll(entries, minutes * 60), name, fresh);
    return fresh;
  }
  function withChanges(list, changed) {
    const byId = new Map(list.map((d) => [d.id, d]));
    changed.forEach((d) => byId.set(d.id, Object.assign({}, d, byId.has(d.id) ? { openItems: byId.get(d.id).openItems } : {})));
    return [...byId.values()];
  }
  var rota = (from, to) => queryRequest("prayers", [["date", "GREATER_THAN_OR_EQUAL", from], ["date", "LESS_THAN_OR_EQUAL", to]]);
  function readData() {
    const people2 = kept("people", 15, () => ({ settings: getDoc("settings/main"), members: listCol("members") }));
    const progs = kept("progs", 15, () => {
      const [list] = runQueries([queryRequest("programmes", [["start", "GREATER_THAN_OR_EQUAL", daysAgo(60)]])]);
      countOpenItems(list);
      return list;
    });
    const tasks = kept("tasks", 30, () => runQueries([queryRequest("tasks", [["status", "NOT_EQUAL", "done"]])])[0]);
    const tokens = kept("tokens", 30, () => listCol("pushTokens"));
    const week = kept("week", 30, () => runQueries([rota(daysAgo(6), daysAgo(-9))])[0]);
    const nearFrom = daysAgo(1);
    const nearTo = daysAgo(-3);
    const nearIds = (docs) => new Set(docs.map((p) => p.id));
    const since = (list) => list.at - 10 * MIN2;
    const [near, confirmations, newProgs, newTasks, newTokens, tests] = runQueries([
      rota(nearFrom, nearTo),
      queryRequest("confirmations", [["date", "GREATER_THAN_OR_EQUAL", daysAgo(1)]]),
      queryRequest("programmes", [["updatedAt", "GREATER_THAN", since(progs)]]),
      queryRequest("tasks", [["updatedAt", "GREATER_THAN", since(tasks)]]),
      queryRequest("pushTokens", [["at", "GREATER_THAN", since(tokens)]]),
      queryRequest("pushTokens", [["testAt", "GREATER_THAN", Date.now() - 60 * MIN2]])
    ]);
    return {
      settings: people2.value.settings,
      members: people2.value.members,
      progs: withChanges(progs.value, newProgs).filter((p) => p.start >= daysAgo(60)),
      tasks: withChanges(tasks.value, newTasks).filter((t) => t.status !== "done"),
      tokens: withChanges(tokens.value, newTokens.concat(tests)),
      prayers: near.concat(week.value.filter((p) => (p.date < nearFrom || p.date > nearTo) && !nearIds(near).has(p.id))),
      confirmations
    };
  }
  var WATCHED = { prayers: "updatedAt", programmes: "updatedAt", tasks: "updatedAt", confirmations: "at", pushTokens: "at" };
  function somethingNew(tick, now, log) {
    const seen = tick.seen || {};
    const names = Object.keys(WATCHED);
    let found;
    try {
      found = runQueries(names.map((col) => {
        const field = WATCHED[col];
        return queryRequest(col, [[field, "GREATER_THAN", seen[col] || tick.full], [field, "LESS_THAN_OR_EQUAL", now + MIN2]], {
          select: { fields: [{ fieldPath: field }] },
          orderBy: [{ field: { fieldPath: field }, direction: "DESCENDING" }],
          limit: 1
        });
      }));
    } catch (e) {
      log.push("Could not look for changes: " + e.message);
      return false;
    }
    const changed = names.filter((col, i) => found[i].length > 0);
    names.forEach((col, i) => {
      if (found[i].length) seen[col] = Number(found[i][0][WATCHED[col]]);
    });
    tick.seen = seen;
    if (changed.length) log.push("Something new in: " + changed.join(", "));
    return changed.length > 0;
  }
  var openCalendar = () => CalendarApp.getCalendarsByName("Driven sessions")[0] || CalendarApp.createCalendar("Driven sessions");
  var loadInvites = () => getBig((k) => PROPS().getProperty(k), "invites");
  var saveInvites = (list) => putBig((entries) => PROPS().setProperties(entries), "invites", list);
  function readCalendar(cal) {
    const from = new Date(Date.now() - 36 * 36e5);
    const to = new Date(Date.now() + 3 * DAY2);
    return cal.getEvents(from, to).map((e) => ({ e, key: e.getTag("dckey") })).filter((x) => x.key).map(({ e, key }) => ({ eventId: e.getId(), key, start: e.getStartTime().getTime(), end: e.getEndTime().getTime(), title: e.getTitle() }));
  }
  function syncCalendar(data, dry, log) {
    const today2 = isoDay(/* @__PURE__ */ new Date());
    const saved = loadInvites();
    const { wanted, skipped } = wantedInvites(data);
    const isChecked = !!saved && saved.day === today2;
    if (isChecked && !hasChanges(planSync(saved.list, wanted))) {
      log.push("Calendar: " + wanted.length + " in the next 12 hours, nothing to change");
      return;
    }
    const cal = openCalendar();
    let list = isChecked ? saved.list : readCalendar(cal);
    const plan = planSync(list, wanted);
    log.push("Calendar: wanted " + wanted.length + ", on calendar " + list.length + " \xB7 create " + plan.create.length + ", update " + plan.update.length + ", cancel " + plan.remove.length);
    if (skipped.length) log.push("  no email for: " + skipped.join(", "));
    if (dry) {
      plan.create.slice(0, 10).forEach((w) => log.push("  would invite " + w.email + " to " + w.title));
      return;
    }
    const keep = (day) => saveInvites({ day, list });
    if (hasChanges(plan)) keep("");
    let isSure = true;
    const eventOf = (id) => {
      const event = cal.getEventById(id);
      if (!event) isSure = false;
      return event;
    };
    let n = 0;
    const room = () => n++ < MAX_CAL_CHANGES;
    plan.remove.forEach((old) => {
      if (!room()) return;
      const event = eventOf(old.eventId);
      if (event) event.deleteEvent();
      list = list.filter((x) => x !== old);
    });
    plan.update.forEach((w) => {
      if (!room()) return;
      const event = eventOf(w.eventId);
      if (!event) return;
      event.setTime(new Date(w.start), new Date(w.end));
      event.setTitle(w.title);
      list = list.map((x) => x.eventId === w.eventId ? Object.assign({}, x, { start: w.start, end: w.end, title: w.title }) : x);
    });
    plan.create.forEach((w) => {
      if (!room()) return;
      const event = cal.createEvent(w.title, new Date(w.start), new Date(w.end), { description: w.description, guests: w.email, sendInvites: true });
      event.setTag("dckey", w.key);
      list = list.concat({ eventId: event.getId(), key: w.key, start: w.start, end: w.end, title: w.title });
    });
    if (n > MAX_CAL_CHANGES) log.push("  more calendar changes are waiting; they go on the next run");
    keep(isSure ? today2 : "");
  }
  var hash = (text) => Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, text)).slice(0, 16);
  function loadMemory(alerts) {
    const all = PROPS().getProperties();
    const sentAt = (id, old) => Number(all["a:" + hash(id)] || old && all["a:" + hash(old)] || 0);
    const sent = {};
    const partial = {};
    alerts.forEach((a) => {
      const at = sentAt(a.id, a.old);
      if (at) sent[a.id] = at;
      if (a.afterAsk) {
        const asked = sentAt(a.afterAsk, a.afterAskOld);
        if (asked) sent[a.afterAsk] = asked;
      }
      const p = all["p:" + hash(a.id)];
      if (p) partial[a.id] = JSON.parse(p);
    });
    const tested = {};
    const dead = {};
    Object.keys(all).forEach((k) => {
      if (k.indexOf("t:") === 0) tested[k.slice(2)] = Number(all[k]);
      if (k.indexOf("x:") === 0) dead[k.slice(2)] = all[k];
    });
    return { all, sent, partial, tested, dead };
  }
  var tagOf = (id) => id.split("|").slice(1, 5).join("|");
  function pushRequest(token, alert, now) {
    const ttl = Math.max(60, Math.round((alert.until - now) / 1e3));
    return {
      url: "https://fcm.googleapis.com/v1/projects/" + projectId() + "/messages:send",
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + accessToken() },
      muteHttpExceptions: true,
      payload: JSON.stringify({
        message: {
          token,
          webpush: {
            headers: { TTL: String(ttl), Urgency: "high" },
            data: { title: alert.title, body: alert.body, url: alert.url || "#/", tag: tagOf(alert.id) }
          }
        }
      })
    };
  }
  function joined(alerts, phone, now) {
    if (alerts.length === 1) return alerts[0];
    const list = alerts.slice().sort((a, b) => (a.sessionAt || 0) - (b.sessionAt || 0));
    const inFull = list.length <= 2;
    return {
      id: "joined|" + phone.id + "|" + now,
      until: Math.max.apply(null, list.map((a) => a.until)),
      url: list.every((a) => a.url === list[0].url) ? list[0].url : "#/",
      title: list.length + " alerts for you",
      body: list.map((a) => inFull ? a.title + "\n" + a.body : "\u2022 " + a.title).join(inFull ? "\n\n" : "\n")
    };
  }
  function pushesFor(jobs, now) {
    const groups = /* @__PURE__ */ new Map();
    jobs.forEach((job) => {
      const key = job.phone.id + (job.alert.tokenId ? "|" + job.alert.id : "");
      groups.set(key, (groups.get(key) || []).concat(job));
    });
    return Array.from(groups.values()).map((list) => ({
      phone: list[0].phone,
      alert: joined(list.map((job) => job.alert), list[0].phone, now),
      jobs: list
    }));
  }
  function pushAll(jobs, now) {
    const out = [];
    for (let i = 0; i < jobs.length; i += 50) {
      const chunk = jobs.slice(i, i + 50);
      try {
        UrlFetchApp.fetchAll(chunk.map((j) => pushRequest(j.phone.token, j.alert, now))).forEach((res) => out.push({ code: res.getResponseCode(), text: res.getContentText() }));
      } catch (e) {
        while (out.length < i + chunk.length) out.push({ code: 0, text: e.message });
      }
    }
    return out;
  }
  function verdict({ code, text }) {
    if (code === 200) return "ok";
    if (code === 404 || /UNREGISTERED/.test(text)) return "gone";
    if (code === 400) return /registration token/i.test(text) ? "gone" : "refused";
    return "retry";
  }
  function deliver(due, phonesOf, memory, now, log) {
    const props = PROPS();
    const reached = (alert) => (memory.partial[alert.id] || { ok: [] }).ok;
    const all = [];
    due.forEach((alert) => phonesOf(alert).filter((phone) => !reached(alert).includes(phone.id)).forEach((phone) => all.push({ alert, phone })));
    const jobs = all.slice(0, MAX_PUSHES);
    const pushes = pushesFor(jobs, now);
    const answers = pushAll(pushes, now);
    if (answers.some((a) => a.code === 401)) {
      CACHE().remove("google-token-2");
      signIn = "";
    }
    const updates = {};
    const results = new Map(due.map((alert) => [alert.id, { phones: 0, ok: [], waiting: [], problems: [] }]));
    all.forEach(({ alert }) => {
      results.get(alert.id).phones++;
    });
    pushes.forEach((push, i) => {
      const v = verdict(answers[i]);
      if (v === "gone") {
        updates["x:" + push.phone.id] = push.phone.token;
        memory.dead[push.phone.id] = push.phone.token;
      }
      push.jobs.forEach(({ alert, phone }) => {
        const r = results.get(alert.id);
        if (v === "ok") r.ok.push(phone.id);
        if (v === "retry") r.waiting.push(phone.id);
        if (v === "gone" && !memory.partial[alert.id]) r.waiting.push(phone.id);
        if (v !== "ok") r.problems.push(v + " (" + answers[i].code + ") " + answers[i].text.replace(/\s+/g, " ").slice(0, 120));
      });
    });
    all.slice(MAX_PUSHES).forEach(({ alert, phone }) => results.get(alert.id).waiting.push(phone.id));
    const finished = /* @__PURE__ */ new Set();
    let again = false;
    due.forEach((alert) => {
      const r = results.get(alert.id);
      const name = "p:" + hash(alert.id);
      const mustWait = alert.to && !r.phones && !reached(alert).length && phonesOf.hasStopped(alert);
      if (mustWait) {
        if (!memory.partial[alert.id]) log.push("  " + alert.title + " \u2192 " + alert.to.join(", ") + ": waiting, their phone has stopped receiving");
        updates[name] = JSON.stringify({ t: now, n: QUICK_RETRIES + 1, ok: [] });
        return;
      }
      if (r.waiting.length) {
        const tries = ((memory.partial[alert.id] || {}).n || 0) + 1;
        updates[name] = JSON.stringify({ t: now, n: tries, ok: reached(alert).concat(r.ok) });
        if (tries <= QUICK_RETRIES) again = true;
      } else {
        finished.add(alert.id);
        if (memory.partial[alert.id]) props.deleteProperty(name);
        if (alert.tokenId) updates["t:" + alert.tokenId] = String(alert.testAt);
        else updates["a:" + hash(alert.id)] = String(now);
        (alert.alsoMark || []).forEach((id) => {
          updates["a:" + hash(id)] = String(now);
        });
      }
      const who = (alert.to || ["the phone that asked"]).join(", ");
      log.push("  " + alert.title + " \u2192 " + who + ": " + (r.phones ? r.ok.length + " of " + r.phones + (r.phones === 1 ? " phone" : " phones") : reached(alert).length ? "done" : "no phone with alerts on") + (r.waiting.length ? ", trying the rest again" : ""));
      r.problems.forEach((p) => log.push("      " + p));
    });
    props.setProperties(updates);
    return { finished, again };
  }
  var savedAlert = (a) => ({
    id: a.id,
    old: a.old,
    to: a.to,
    from: a.from,
    until: a.until,
    sessionAt: a.sessionAt,
    quietAlways: a.quietAlways,
    afterAsk: a.afterAsk,
    afterAskOld: a.afterAskOld,
    alsoMark: a.alsoMark,
    url: a.url,
    title: a.title,
    body: a.body,
    kind: a.kind,
    chase: a.chase,
    line: a.line
  });
  var readSaved = () => getBig((k) => PROPS().getProperty(k), "due") || { alerts: [], tokens: [] };
  var phonesFrom = (tokens, dead) => {
    const isFor = (alert, t) => alert.tokens ? alert.tokens.includes(t.token) : (alert.to || []).includes(String(t.email).toLowerCase());
    const phonesOf = (alert) => tokens.filter((t) => dead[t.id] !== t.token && isFor(alert, t));
    phonesOf.hasStopped = (alert) => tokens.some((t) => dead[t.id] === t.token && isFor(alert, t));
    return phonesOf;
  };
  var nextTime = (alerts, again, now) => again ? now + 1 : alerts.reduce((m, a) => a.from > now && (!m || a.from < m) ? a.from : m, 0);
  function checkPhones(tokens, memory, now, log) {
    const live = tokens.filter((t) => memory.dead[t.id] !== t.token);
    const probe = { title: "check", body: "", until: now + MIN2, id: "check" };
    const requests = live.map((t) => {
      const req = pushRequest(t.token, probe, now);
      req.payload = JSON.stringify(Object.assign({ validate_only: true }, JSON.parse(req.payload)));
      return req;
    });
    const gone = {};
    for (let i = 0; i < requests.length; i += 50) {
      let answers = [];
      try {
        answers = UrlFetchApp.fetchAll(requests.slice(i, i + 50));
      } catch (e) {
        log.push("Phone check stopped: " + e.message);
      }
      answers.forEach((res, k) => {
        const t = live[i + k];
        if (verdict({ code: res.getResponseCode(), text: res.getContentText() }) === "gone") gone["x:" + t.id] = memory.dead[t.id] = t.token;
      });
    }
    PROPS().setProperties(gone);
    log.push("Phone check: " + (live.length - Object.keys(gone).length) + " of " + live.length + " working");
  }
  function emailAbout(to, subject, body, log) {
    try {
      MailApp.sendEmail({ to, subject, body, name: "Driven Command" });
      log.push("  emailed " + to + ": " + subject);
      return true;
    } catch (e) {
      log.push("  could not email " + to + ": " + e.message);
      return false;
    }
  }
  function tellStopped(tokens, memory, active, now, log) {
    const hour = new Date(now).getHours();
    if (hour < TELL_FROM_HOUR || hour >= TELL_TO_HOUR) return;
    const isDead = (t) => memory.dead[t.id] === t.token;
    const works = new Set(tokens.filter((t) => !isDead(t)).map((t) => String(t.email).toLowerCase()));
    const told = {};
    const stopped = /* @__PURE__ */ new Map();
    tokens.filter((t) => isDead(t) && memory.all["m:" + t.id] !== t.token).forEach((t) => {
      told["m:" + t.id] = t.token;
      const email = String(t.email).toLowerCase();
      if (!works.has(email)) stopped.set(email, t);
    });
    if (!Object.keys(told).length) return;
    PROPS().setProperties(told);
    if (!stopped.size) return;
    const nameOf = (email) => active.get(email).name || email;
    const emailed = /* @__PURE__ */ new Set();
    stopped.forEach((t, email) => {
      const how = t.platform === "iphone" ? 'Open Driven Command from its icon on your Home Screen. Tap More, then Alerts, then "Reset alerts on this phone".' : "Tap this link on your phone. It repairs itself, then sends you a test alert:\n" + APP2 + "#/alerts?fix=1";
      if (emailAbout(email, "Your Driven Command alerts have stopped", "Hello " + nameOf(email).split(" ")[0] + ",\n\nYour phone is no longer receiving Driven Command alerts, so you could miss a session.\n\n" + how + "\n\nThank you.", log)) emailed.add(email);
    });
    const managers = [...active.values()].filter((m) => m.role === "owner" || m.role === "coowner").map((m) => String(m.email).toLowerCase());
    managers.forEach((manager) => {
      const others = [...stopped.keys()].filter((email) => email !== manager);
      if (!others.length) return;
      const names = others.map(nameOf).join(", ");
      const alert = {
        id: "stopped|" + manager + "|" + now,
        to: [manager],
        from: now,
        until: now + DAY2,
        sessionAt: now,
        url: "#/settings/people",
        title: others.length === 1 ? names + " is not receiving alerts" : others.length + " people are not receiving alerts",
        body: (others.length === 1 ? "Their phone" : names + ": their phones") + " stopped receiving alerts. " + (others.every((email) => emailed.has(email)) ? "They have been emailed how to fix it." : "Please ask them to open Driven Command.")
      };
      if (works.has(manager)) deliver([alert], phonesFrom(tokens, memory.dead), memory, now, log);
      else emailAbout(manager, alert.title, alert.body + "\n\n" + APP2, log);
    });
  }
  function sendAlerts(data, dry, log, isTimeToCheck) {
    const now = Date.now();
    const props = PROPS();
    const oldSnap = getBig((k) => props.getProperty(k), "snap");
    const plan = planAlerts(data, now, oldSnap);
    const active = new Map((data.members || []).filter((m) => m.active !== false).map((m) => [String(m.email).toLowerCase(), m]));
    const tokens = (data.tokens || []).filter((t) => t.token && active.has(String(t.email).toLowerCase()));
    const memory = loadMemory(plan.alerts);
    const due = dueNow(plan.alerts, now, memory.sent).concat(testAlerts(tokens, memory.tested, now));
    log.push("Alerts: " + due.length + " due now \xB7 " + tokens.length + " phones with alerts on");
    if (plan.unreachable.length) log.push("  on the plan but no email: " + plan.unreachable.join(", "));
    const gone = tokens.filter((t) => memory.dead[t.id] === t.token);
    if (gone.length) log.push("  turn alerts off and on again on the phone of: " + gone.map((t) => t.name || t.email).join(", "));
    if (dry) {
      due.slice(0, 15).forEach((a) => log.push("  would send to " + (a.to || ["test phone"]).join(", ") + ": " + a.title));
      return 0;
    }
    const { finished, again } = deliver(due, phonesFrom(tokens, memory.dead), memory, now, log);
    if (isTimeToCheck) checkPhones(tokens, memory, now, log);
    tellStopped(tokens, memory, active, now, log);
    const isDone = (a) => !!memory.sent[a.id] || finished.has(a.id);
    const upcoming = plan.alerts.filter((a) => !isDone(a) && a.from <= now + Math.max(LOOKAHEAD_MS, mayComeEarly(a)) && a.until > now).map(savedAlert);
    putBig((entries) => props.setProperties(entries), "due", {
      alerts: upcoming,
      tokens: tokens.map((t) => ({ id: t.id, email: t.email, token: t.token }))
    });
    putBig((entries) => props.setProperties(entries), "snap", keepUntold(plan.snap, oldSnap, plan.alerts, isDone));
    forgetOld(memory.all, now);
    return nextTime(upcoming, again, now);
  }
  function sendSaved(now, log) {
    const saved = readSaved();
    const memory = loadMemory(saved.alerts);
    const due = dueNow(saved.alerts, now, memory.sent);
    if (!due.length) return nextTime(saved.alerts, false, now);
    log.push("Saved alerts: " + due.length + " due now");
    const { again } = deliver(due, phonesFrom(saved.tokens, memory.dead), memory, now, log);
    return nextTime(saved.alerts, again, now);
  }
  function forgetOld(all, now) {
    const cut = now - KEEP_SENT_DAYS * DAY2;
    Object.keys(all).forEach((k) => {
      const at = k.indexOf("a:") === 0 ? Number(all[k]) : k.indexOf("p:") === 0 ? JSON.parse(all[k]).t : cut;
      if (at < cut) PROPS().deleteProperty(k);
    });
  }
  var readTick = () => {
    try {
      return JSON.parse(PROPS().getProperty("tick") || "{}");
    } catch (e) {
      return {};
    }
  };
  var writeTick = (tick) => PROPS().setProperty("tick", JSON.stringify(tick));
  var dayOf = (ms) => isoDay(new Date(ms));
  var minutesUsed = (tick) => (tick.ms || 0) / MIN2;
  var seconds = (ms) => (ms / 1e3).toFixed(1) + " s";
  function setWakeEvery(minutes) {
    ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
    ScriptApp.newTrigger("runRobot").timeBased().everyMinutes(minutes).create();
  }
  function startDay(tick, day, log) {
    tick.day = day;
    tick.ms = 0;
    if (!tick.braked) return;
    tick.braked = false;
    setWakeEvery(1);
    log.push("New day: back to waking every minute.");
  }
  function updateMemory() {
    const props = PROPS();
    if (props.getProperty("version") === "3") return;
    Object.keys(props.getProperties()).filter((k) => k.indexOf("x:") === 0).forEach((k) => props.deleteProperty(k));
    props.setProperty("version", "3");
  }
  function checkDue(tick, now) {
    const hour = CHECK_HOURS.filter((h) => new Date(now).getHours() >= h).pop();
    const name = hour == null ? "" : dayOf(now) + " " + hour;
    return name && name !== tick.checked ? name : "";
  }
  function doMinute(tick, started, log) {
    const resting = tick.failed && started - tick.failed < RETRY_FULL_MS;
    const isTime = (!tick.full || started - tick.full >= FULL_EVERY_MS) && !resting;
    const hasSaved = tick.next && started >= tick.next;
    const lookEvery = minutesUsed(tick) < SAVER_MINUTES ? 0 : SAVER_LOOK_MS;
    const mayLook = tick.full && !resting && started - (tick.looked || 0) >= lookEvery && new Date(started).getHours() >= LOOK_FROM_HOUR;
    if (isTime || hasSaved) {
      tick.busy = started;
      writeTick(tick);
    }
    let isFull = isTime;
    if (!isFull && mayLook) {
      tick.looked = started;
      isFull = somethingNew(tick, started, log);
    }
    if (!isFull) {
      if (hasSaved) tick.next = sendSaved(started, log);
      return null;
    }
    if (!tick.busy) {
      tick.busy = started;
      writeTick(tick);
    }
    tick.failed = started;
    let data;
    try {
      data = readData();
      const read = Date.now();
      const check = checkDue(tick, started);
      tick.next = sendAlerts(data, false, log, !!check);
      log.push("Time: reading " + seconds(read - started) + ", alerts " + seconds(Date.now() - read));
      if (check) tick.checked = check;
    } catch (e) {
      if (hasSaved) tick.next = sendSaved(started, log);
      throw e;
    }
    tick.full = started;
    tick.seen = Object.fromEntries(Object.keys(WATCHED).map((col) => [col, Math.max((tick.seen || {})[col] || 0, started)]));
    delete tick.failed;
    return data;
  }
  function doCalendar(data, log) {
    const props = PROPS();
    const started = Date.now();
    const unfinished = Number(props.getProperty("calBusy") || 0);
    if (started - unfinished < CAL_BUSY_MS) return;
    props.setProperty("calBusy", String(started));
    try {
      syncCalendar(data, false, log);
    } catch (e) {
      log.push("Calendar failed: " + e.message);
    }
    props.deleteProperty("calBusy");
    const tick = readTick();
    tick.ms = (tick.ms || 0) + (Date.now() - started) + (unfinished ? CUT_OFF_MS : 0);
    writeTick(tick);
    log.push("Time: calendar " + seconds(Date.now() - started));
  }
  globalThis.runRobot = () => {
    const started = Date.now();
    if (PROPS().getProperty("ENABLED") !== "yes") {
      Logger.log('Robot is switched off (ENABLED is not "yes").');
      return;
    }
    const tick = readTick();
    if (tick.busy && started - tick.busy < BUSY_MS) return;
    const log = [];
    let data = null;
    let problem = null;
    if (tick.day !== dayOf(started)) startDay(tick, dayOf(started), log);
    try {
      updateMemory();
      data = doMinute(tick, started, log);
    } catch (e) {
      problem = e;
      log.push("This run failed: " + e.message + ". Saved alerts still go out; trying again in 2 minutes.");
    }
    delete tick.busy;
    tick.ms = (tick.ms || 0) + (Date.now() - started) + WAKE_COST_MS;
    if (!tick.braked && minutesUsed(tick) >= BRAKE_MINUTES) {
      tick.braked = true;
      setWakeEvery(5);
      log.push("Running-time brake: about " + Math.round(minutesUsed(tick)) + " minutes used today. Waking every 5 minutes until tomorrow.");
    }
    writeTick(tick);
    if (data) doCalendar(data, log);
    if (data) log.push("Running time today: about " + Math.round(minutesUsed(readTick())) + " of 90 minutes");
    if (log.length) Logger.log(log.join("\n"));
    if (problem) throw problem;
  };
  globalThis.testRun = () => {
    const log = [];
    const data = readData();
    sendAlerts(data, true, log);
    const problems = [];
    somethingNew({ full: Date.now() - DAY2 }, Date.now(), problems);
    const failed = problems.find((p) => p.indexOf("Could not") === 0);
    log.push(failed || "The every-minute look for changes works.");
    syncCalendar(data, true, log);
    try {
      log.push("Emails: ready (" + MailApp.getRemainingDailyQuota() + " left today)");
    } catch (e) {
      log.push("Emails: not allowed yet. " + e.message);
    }
    Logger.log(log.join("\n"));
  };
  globalThis.startRobot = () => {
    setWakeEvery(1);
    PROPS().setProperty("ENABLED", "yes");
    PROPS().deleteProperty("tick");
    Logger.log("Robot started: it wakes every minute, sends alerts the minute they come due, and notices changes within a minute or two.");
  };
  globalThis.stopRobot = () => {
    ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
    PROPS().setProperty("ENABLED", "no");
    Logger.log("Robot stopped.");
  };
  globalThis.resetAlerts = () => {
    const keep = ["SERVICE_ACCOUNT", "ENABLED"];
    Object.keys(PROPS().getProperties()).forEach((k) => {
      if (!keep.includes(k)) PROPS().deleteProperty(k);
    });
    ["people", "progs", "tasks", "tokens", "week"].forEach((name) => CACHE().remove(name + ":n"));
    Logger.log("Alert memory cleared.");
  };
})();
function testRun() { globalThis.testRun(); }
function runRobot() { globalThis.runRobot(); }
function startRobot() { globalThis.startRobot(); }
function stopRobot() { globalThis.stopRobot(); }
