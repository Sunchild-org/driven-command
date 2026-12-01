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
