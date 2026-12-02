/**
 * When a task made from a checklist item or an issue fix is finished, tick that item
 * (or mark the fix in place) by itself, so nobody has to do it twice.
 * Each item is ticked once: `synced` is set, so if you untick it later it stays unticked.
 * Pure, so it can be tested: returns { eventId: { checklist?, issues? } } for the events that need a change.
 */
export function syncPlan(doneTasks, privs) {
  const out = {};
  const ids = [...new Set(doneTasks.filter((t) => t.programmeId).map((t) => t.programmeId))];
  ids.forEach((pid) => {
    const pv = privs[pid];
    if (!pv) return;
    const mine = new Set(doneTasks.filter((t) => t.programmeId === pid).map((t) => t.id));
    const upd = {};
    let ck = false;
    const checklist = (pv.checklist || []).map((ph) => ({ ...ph, items: (ph.items || []).map((it) => {
      if (it.taskId && mine.has(it.taskId) && !it.d && !it.synced) { ck = true; return { ...it, d: true, synced: true }; }
      return it;
    }) }));
    if (ck) upd.checklist = checklist;
    let iss = false;
    const issues = (pv.issues || []).map((x) => {
      if (x.taskId && mine.has(x.taskId) && !x.done && !x.synced) { iss = true; return { ...x, done: true, synced: true }; }
      return x;
    });
    if (iss) upd.issues = issues;
    if (ck || iss) out[pid] = upd;
  });
  return out;
}

/* ---------- repeating tasks ---------- */
export const REPEATS = [['', 'Does not repeat'], ['weekly', 'Every week'], ['2weeks', 'Every 2 weeks'], ['monthly', 'Every month']];
export const repeatLabel = (r) => ({ weekly: 'Weekly', '2weeks': 'Every 2 weeks', monthly: 'Monthly' })[r] || '';

const isoOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function step(date, repeat, n = 1) {
  const d = new Date(date + 'T00:00');
  if (repeat === 'monthly') {
    const day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
  } else d.setDate(d.getDate() + (repeat === '2weeks' ? 14 : 7) * n);
  return isoOf(d);
}

/**
 * The next copy of a finished repeating task, or null.
 * Its deadline is the next one after the old deadline that is not in the past (a task finished
 * late does not start its next round already overdue). Monthly keeps the day of the month
 * (the 31st becomes the last day in shorter months, then goes back to the 31st).
 * The id is fixed by the series and the deadline, so two phones doing this at once write the same task.
 */
export function nextRepeat(task, today) {
  if (!task || task.status !== 'done' || !REPEATS.some(([k]) => k && k === task.repeat) || task.nextId) return null;
  const anchor = task.repeatFrom || task.deadline || today;
  let n = 1, due = step(anchor, task.repeat, n);
  const prev = task.deadline || today;
  while (due <= prev || due < today) { n += 1; due = step(anchor, task.repeat, n); if (n > 600) break; }
  const series = task.seriesId || task.id;
  const keep = ['title', 'teamId', 'assigneeEmail', 'assigneeName', 'programmeId', 'programmeName', 'programmeDate', 'createdBy', 'repeat'];
  const data = {};
  keep.forEach((k) => { if (task[k] !== undefined) data[k] = task[k]; });
  Object.assign(data, { seriesId: series, repeatFrom: anchor, deadline: due, status: 'todo', notes: [], flag: null, seenAt: 0, createdAt: Date.now(), updatedAt: Date.now() });
  return { id: series + '_' + due.replace(/-/g, ''), data };
}
