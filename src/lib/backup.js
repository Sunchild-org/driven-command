// Export, import, and the one-time import from the old Driven Operations Hub.
import { watchCol, getDoc, batch } from './db.js';
import { P, isPublished } from './model.js';
import { buildChecklist } from './defaults.js';
import { uid, num, clean, lower } from './util.js';

const once = (col, filters = []) => new Promise((res) => { let un = null, done = false; un = watchCol(col, filters, (d) => { if (done) return; done = true; res(d || []); setTimeout(() => un && un(), 0); }); });

export async function exportAll() {
  const out = { kind: 'driven-command-backup', version: 1, at: new Date().toISOString(), docs: {} };
  const put = (path, d) => { if (!d) return; const { id, _path, ...rest } = d; out.docs[path] = rest; };
  put(P.settings, await getDoc(P.settings));
  put(P.library, await getDoc(P.library));
  for (const m of await once('members')) put(P.member(m.id), m);
  for (const t of await once('tasks')) put(P.task(t.id), t);
  for (const s of await once('prayers')) put(P.prayer(s.id), s);
  for (const u of await once('unavailable')) put(P.unav(u.id), u);
  for (const p of await once('programmes')) {
    put(P.prog(p.id), p);
    put(P.priv(p.id), await getDoc(P.priv(p.id)));
    put(P.fin(p.id), await getDoc(P.fin(p.id)));
    for (const n of await once(P.notes(p.id))) put(P.note(p.id, n.id), n);
  }
  return out;
}

/** Restore a Driven Command backup. Never touches members/owner records unless asked. */
export async function importBackup(data, { includeMembers = false } = {}) {
  if (!data || data.kind !== 'driven-command-backup') throw new Error("That file isn't a Driven Command backup.");
  const ops = Object.entries(data.docs)
    .filter(([path]) => includeMembers || !path.startsWith('members/'))
    .filter(([path]) => path !== P.boot)
    .map(([path, d]) => ({ op: 'set', path, data: d }));
  for (let i = 0; i < ops.length; i += 400) await batch(ops.slice(i, i + 400));
  return ops.length;
}


/**
 * Turn the old Hub's day-by-day sessions into the new plan:
 *  - the pattern most days share becomes the "usual day" (run order),
 *  - who led each day goes into the Leaders grid,
 *  - a day with a different pattern (e.g. a Prayerthon) becomes a special day.
 * Each Day log session also gets a `pid` so Live mode can match it to the plan.
 */
function planFromOldDays(o) {
  const tidy = (x) => clean(x).replace(/[.\s]+$/, '');
  const multi = !!o.date && !!o.end && o.end > o.date;
  const days = (o.days || []).map((d, di) => ({ di, date: d.d || '', label: d.l || '', items: (d.s || []).map((x, si) => ({ si, time: x.ps || '', end: x.pe || '', item: tidy(x.t), who: tidy(x.who) })).filter((x) => x.item) }));
  const filled = days.filter((d) => d.items.length);
  const pids = (o.days || []).map((d) => (d.s || []).map(() => uid()));
  const out = { runOrder: [], specialDays: [], leaders: {}, pids };
  if (!filled.length) return out;
  const sig = (d) => d.items.map((x) => x.time + '-' + x.end + '|' + lower(x.item)).join(';');
  let best = filled[0], bestN = 0;
  filled.forEach((d) => { const n = filled.filter((x) => sig(x) === sig(d)).length; if (n > bestN) { best = d; bestN = n; } });
  const usualIds = best.items.map(() => uid());
  out.runOrder = best.items.map((x, i) => ({ id: usualIds[i], time: x.time, end: x.end, item: x.item, who: multi ? '' : x.who }));
  filled.forEach((d) => {
    if (!multi) { d.items.forEach((x, i) => { out.pids[d.di][x.si] = usualIds[i]; }); return; }
    if (sig(d) === sig(best)) {
      d.items.forEach((x, i) => {
        out.pids[d.di][x.si] = usualIds[i];
        if (x.who) { out.leaders[d.date] = { ...(out.leaders[d.date] || {}), [usualIds[i]]: x.who }; }
      });
    } else {
      const items = d.items.map((x) => { const id = uid(); out.pids[d.di][x.si] = id; return { id, time: x.time, end: x.end, item: x.item, who: x.who }; });
      out.specialDays.push({ id: uid(), date: d.date, label: d.label, items });
    }
  });
  return out;
}

/** Convert the old Hub's export (driven-ops-backup-*.json) into Driven Command records. */
export function convertOldHub(data, settings) {
  const progs = Array.isArray(data && data.programmes) ? data.programmes : data && data.name !== undefined && data.cl ? [data] : null;
  if (!progs) throw new Error("That file doesn't look like an Operations Hub backup.");
  const oldUnits = (data.cfg && data.cfg.units) || [];
  // map old unit ids to new teams by name, adding any teams that don't exist yet
  const teams = [...settings.teams];
  const unitMap = {};
  oldUnits.forEach((u) => {
    let t = teams.find((x) => lower(x.name) === lower(u.n));
    if (!t) { t = { id: uid(), name: u.n, director: { name: '', phone: '', email: '' }, assistant: { name: '', phone: '', email: '' }, group: '' }; teams.push(t); }
    unitMap[u.id] = t.id;
  });
  const stMap = { 'Not started': 'todo', 'In progress': 'doing', Done: 'done', Blocked: 'blocked' };
  const ops = [];
  const typeFor = (p) => {
    const days = p.date && p.end ? Math.round((new Date(p.end) - new Date(p.date)) / 864e5) + 1 : 1;
    const want = days >= 7 ? 'series' : days > 1 ? 'camp' : p.format === 'Online' ? 'online-day' : 'physical-day';
    return (settings.types.find((t) => t.id === want) || settings.types[0] || {}).id || '';
  };
  progs.forEach((o) => {
    const id = uid();
    const plan = planFromOldDays(o);
    const start = o.date || '', end = o.end || o.date || '';
    const status = o.rv && o.rv.done ? 'reviewed' : start && (end || start) < new Date().toISOString().slice(0, 10) ? 'done' : 'approved';
    const main = {
      name: o.name || 'Imported programme', typeId: typeFor(o), format: o.format || 'Online', start, end, theme: o.theme || '', status, published: isPublished(status),
      lead: o.lead || '', objective: o.obj || '', expected: o.att || '', venueName: (o.venue && o.venue.name) || '', venueLoc: (o.venue && o.venue.loc) || '',
      runOrder: plan.runOrder, specialDays: plan.specialDays, leaders: plan.leaders, meet: { host: '', moderator: '', leads: '', recording: false, chat: '' }, year: start ? +start.slice(0, 4) : new Date().getFullYear(),
      createdAt: o.created || Date.now(), updatedAt: Date.now(), importedFrom: 'operations-hub'
    };
    const checklist = (o.cl && o.cl.length ? o.cl : []).map((ph, i) => {
      const tpl = (settings.types[0] && settings.types[0].checklist[i]) || {};
      return { id: uid(), name: ph.p || 'Phase', offset: tpl.offset != null ? tpl.offset : 0, anchor: tpl.anchor || 'start', items: (ph.i || []).map((it) => ({ id: uid(), t: it.t || String(it), d: !!it.d })) };
    });
    const rv = o.rv || {};
    const v = o.venue || {};
    const priv = {
      checklist: checklist.length ? checklist : buildChecklist(settings.types.find((t) => t.id === main.typeId), main.format),
      briefings: Object.fromEntries(Object.entries(o.br || {}).filter(([k]) => unitMap[k]).map(([k, b]) => [unitMap[k], { done: !!(b && b.sent), date: '', by: (b && b.by) || '', needs: (b && b.need) || '' }])),
      days: (o.days || []).map((d, di) => ({ id: uid(), label: d.l || 'Day', date: d.d || '', sessions: (d.s || []).map((s, si) => ({ id: uid(), pid: plan.pids[di][si], title: s.t || '', who: s.who || '', ps: s.ps || '', pe: s.pe || '', as: s.as || '', ae: s.ae || '', note: s.n || '' })) })),
      attendance: (o.ad || []).filter((a) => num(a.n)).map((a, i) => ({ id: uid(), label: a.l || 'Day ' + (i + 1), date: '', total: String(num(a.n)), peak: '', source: 'Imported from Operations Hub', note: a.note || '' })),
      issues: (rv.issues || []).filter((x) => x.issue || x.fix).map((x) => ({ id: uid(), issue: x.issue || '', cause: x.cause || '', fix: x.fix || '', owner: x.owner || '', deadline: x.deadline || '', repeat: !!x.repeat, done: !!x.done, at: Date.now() })),
      review: { start: rv.start || '', end: rv.end || '', late: rv.late || '', ratings: Object.fromEntries(Object.entries(rv.rate || {}).filter(([, n]) => n).map(([k, n]) => { const area = ((data.cfg && data.cfg.areas) || []).find((a) => a.id === k); const na = area && settings.reviewAreas.find((x) => lower(x.name) === lower(area.n)); return [na ? na.id : k, +n]; })),
        summary: o.sum || '', keep: rv.keep || '', change: rv.chg || '', workload: rv.wl || '', feedback: rv.fb || '', tpl: rv.tpl || '', by: rv.by || '', shared: rv.shared || '', done: !!rv.done },
      venue: { acc: v.acc || '', backup: v.bk || '', setupDone: v.sd || '', firstSession: v.fs || '', setup: v.su || '', lessons: v.les || '', contact: v.vc || '' },
      series: [], notes: [o.notes, o.anote].filter(Boolean).join('\n\n'),
      legacy: JSON.stringify(o)
    };
    const f = o.fin || {};
    const amt = (x) => String(num(x && (x.a != null ? x.a : x.amount)));
    const fin = {
      opening: f.open || '', interest: f.int || '', note: f.note || '',
      inflow: (f.c || []).filter((x) => num(x.a)).map((x) => ({ id: uid(), from: x.n || x.w || '', type: x.ty || 'Individual', date: x.d || '', amount: amt(x) })),
      payments: (f.p || []).filter((x) => num(x.a)).map((x) => ({ id: uid(), to: x.pu || x.n || x.w || '', teamId: unitMap[x.t] || '', category: x.cat || '', date: x.d || '', amount: amt(x) })),
      charges: (f.ch || []).filter((x) => num(x.a)).map((x) => ({ id: uid(), item: x.n || x.w || x.i || 'Charge', amount: amt(x) })),
      teamSpend: {}, budget: [], recon: f.bank ? { bal: f.bank } : {}
    };
    Object.entries(f.ti || {}).forEach(([k, items]) => { const t = unitMap[k]; if (!t) return; fin.teamSpend[t] = { ...(fin.teamSpend[t] || {}), items: (items || []).filter((x) => num(x.a) || x.i).map((x) => ({ id: uid(), item: x.i || '', amount: amt(x) })) }; });
    (f.r || []).forEach((x) => { const t = unitMap[x.t]; if (!t || !num(x.a)) return; fin.teamSpend[t] = { ...(fin.teamSpend[t] || {}), returned: String(num((fin.teamSpend[t] || {}).returned) + num(x.a)) }; });
    ops.push({ op: 'set', path: P.prog(id), data: main }, { op: 'set', path: P.priv(id), data: priv });
    if (fin.inflow.length || fin.payments.length || fin.charges.length || fin.opening || Object.keys(fin.teamSpend).length) ops.push({ op: 'set', path: P.fin(id), data: fin });
    (o.tasks || []).filter((t) => clean(t.task)).forEach((t) => {
      ops.push({ op: 'set', path: P.task(uid()), data: { title: clean(t.task), programmeId: id, programmeName: main.name, programmeDate: start, assigneeEmail: '', assigneeName: t.owner || '', teamId: unitMap[t.unit] || '', deadline: t.deadline || '', status: stMap[t.status] || 'todo', notes: [], flag: null, seenAt: Date.now(), createdAt: Date.now(), updatedAt: Date.now() } });
    });
  });
  return { ops, teams, count: progs.length, tasks: ops.filter((o) => o.path.startsWith('tasks/')).length };
}

export async function runOps(ops) {
  for (let i = 0; i < ops.length; i += 400) await batch(ops.slice(i, i + 400));
}
