// Data layer. One small API with two engines:
//  - Firestore (real use): offline-first cache, writes queue on the phone and sync when the network returns.
//  - Local (demo mode): everything in this browser's storage, same API, so the whole app can be tried without Firebase.
import { DEMO, FIREBASE_CONFIG } from '../config.js';

let engine = null;
const statusSubs = new Set();
const errorSubs = new Set();
const status = { online: navigator.onLine, pending: 0 };
const emitStatus = () => statusSubs.forEach((f) => f({ ...status }));
addEventListener('online', () => { status.online = true; emitStatus(); });
addEventListener('offline', () => { status.online = false; emitStatus(); });
export const onStatus = (f) => { statusSubs.add(f); f({ ...status }); return () => statusSubs.delete(f); };
export const onError = (f) => { errorSubs.add(f); return () => errorSubs.delete(f); };
const reportError = (e, what) => {
  console.error(what, e);
  errorSubs.forEach((f) => f({ e, what }));
};
const track = (p, what) => {
  status.pending++;
  emitStatus();
  /* true once the server has it; false when it was refused (the reason is shown on screen) */
  return Promise.resolve(p)
    .then(() => true)
    .catch((e) => { reportError(e, what); return false; })
    .finally(() => { status.pending--; emitStatus(); });
};

/* ---------------- dotted-path helpers (shared) ---------------- */
const setPath = (obj, path, val) => {
  // val === DELETE removes the key (local engine); Firestore passes its own deleteField sentinel through.
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
    o = o[parts[i]];
  }
  if (val === DELETE) delete o[parts[parts.length - 1]];
  else o[parts[parts.length - 1]] = val;
};
export const DELETE = { __delete: true };
const getField = (obj, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), obj);
const match = (data, filters) =>
  filters.every(([f, op, v]) => {
    const x = getField(data, f);
    if (op === '==') return x === v;
    if (op === '!=') return x !== v;
    if (op === 'in') return v.includes(x);
    if (op === 'array-contains') return Array.isArray(x) && x.includes(v);
    if (op === '>=') return x >= v;
    if (op === '<=') return x <= v;
    return true;
  });
const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));

/* ---------------- local engine ---------------- */
function localEngine() {
  const KEY = 'driven-command-demo-v1';
  let store = {};
  try { store = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
  const subs = new Set();
  let t = null;
  const persist = () => {
    clearTimeout(t);
    t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { reportError(e, 'Saving on this device'); } }, 150);
  };
  const notify = () => queueMicrotask(() => subs.forEach((s) => s.run()));
  const isChildOf = (path, col) => path.startsWith(col + '/') && !path.slice(col.length + 1).includes('/');
  const api = {
    watchDoc(path, cb) {
      const s = { run: () => cb(store[path] ? { id: path.split('/').pop(), ...clone(store[path]) } : null) };
      subs.add(s); s.run();
      return () => subs.delete(s);
    },
    watchCol(col, filters, cb) {
      const s = { run: () => cb(Object.keys(store).filter((p) => isChildOf(p, col) && match(store[p], filters)).map((p) => ({ id: p.split('/').pop(), ...clone(store[p]) }))) };
      subs.add(s); s.run();
      return () => subs.delete(s);
    },
    watchGroup(name, filters, cb) {
      const s = {
        run: () => cb(Object.keys(store).filter((p) => { const a = p.split('/'); return a.length >= 2 && a[a.length - 2] === name && match(store[p], filters); })
          .map((p) => ({ id: p.split('/').pop(), _path: p, ...clone(store[p]) })))
      };
      subs.add(s); s.run();
      return () => subs.delete(s);
    },
    async list(col, filters) { return Object.keys(store).filter((p) => isChildOf(p, col) && match(store[p], filters)).map((p) => ({ id: p.split('/').pop(), ...clone(store[p]) })); },
    async getFresh(path) { return api.get(path); },
    async get(path) { return store[path] ? { id: path.split('/').pop(), ...clone(store[path]) } : null; },
    async set(path, data) { store[path] = clone(data); persist(); notify(); },
    async patch(path, data) {
      const cur = store[path] ? clone(store[path]) : {};
      for (const k in data) setPath(cur, k, data[k] === DELETE ? DELETE : clone(data[k]));
      store[path] = cur; persist(); notify();
    },
    async replace(path, data) { store[path] = { ...(store[path] || {}), ...clone(data) }; persist(); notify(); },
    async replaceParts(path, parts) {
      const cur = clone(store[path] || {});
      for (const k in parts) setPath(cur, k, clone(parts[k]));
      store[path] = cur; persist(); notify();
    },
    async addCover(path, cover, place) {
      const spot = place({ id: path.split('/').pop(), ...clone(store[path]) }, cover);
      if (!spot.taken) await api.patch(path, { ['covers.' + spot.key]: { ...cover, at: spot.at } });
      return spot;
    },
    async del(path) {
      Object.keys(store).forEach((p) => { if (p === path || p.startsWith(path + '/')) delete store[p]; });
      persist(); notify();
    },
    async batch(ops) {
      for (const o of ops) {
        if (o.op === 'set') store[o.path] = clone(o.data);
        else if (o.op === 'patch') { const cur = store[o.path] ? clone(store[o.path]) : {}; for (const k in o.data) setPath(cur, k, o.data[k] === DELETE ? DELETE : clone(o.data[k])); store[o.path] = cur; }
        else if (o.op === 'del') delete store[o.path];
      }
      persist(); notify();
    },
    wipe() { store = {}; try { localStorage.removeItem(KEY); } catch (e) {} notify(); }
  };
  return api;
}

/* ---------------- Firestore engine ---------------- */
async function firestoreEngine() {
  const { initializeApp } = await import('firebase/app');
  const fs = await import('firebase/firestore');
  const app = initializeApp(FIREBASE_CONFIG);
  let db;
  try {
    db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  } catch (e) {
    db = fs.getFirestore(app);
  }
  const toQ = (ref, filters) => (filters.length ? fs.query(ref, ...filters.map(([f, op, v]) => fs.where(f, op, v))) : ref);
  const snapDocs = (sn) => sn.docs.map((d) => ({ id: d.id, _path: d.ref.path, ...d.data() }));
  const strip = (o) => {
    // Firestore rejects undefined; drop it.
    if (Array.isArray(o)) return o.map(strip);
    if (o && typeof o === 'object' && o !== DELETE) { const r = {}; for (const k in o) if (o[k] !== undefined) r[k] = strip(o[k]); return r; }
    return o;
  };
  // Dotted keys ("a.b") become nested maps; setDoc with merge then merges maps deeply and replaces arrays.
  const patchData = (data) => { const r = {}; for (const k in data) if (data[k] !== undefined) setPath(r, k, data[k] === DELETE ? fs.deleteField() : strip(data[k])); return r; };
  return {
    app,
    watchDoc(path, cb) {
      /* "not there" from the phone's own copy may only mean "not downloaded yet", so that answer is marked and the server's follows */
      let last = '';
      return fs.onSnapshot(fs.doc(db, path), { includeMetadataChanges: true }, (d) => {
        const data = d.exists() ? { id: d.id, ...d.data() } : null;
        const { fromCache } = d.metadata;
        const now = JSON.stringify([data, fromCache]);
        if (now === last) return;
        last = now;
        cb(data, { unsure: !data && fromCache, fromCache });
      }, (e) => { reportError(e, 'Reading ' + path); cb(null, { unsure: true, fromCache: true, error: e }); });
    },
    watchCol(col, filters, cb, needAll) {
      const fail = (e) => { reportError(e, 'Reading ' + col); cb([], { unsure: true, error: e }); };
      /* `needAll`: also say when the list is complete, not only the part this phone had saved */
      return fs.onSnapshot(toQ(fs.collection(db, col), filters), { includeMetadataChanges: !!needAll }, (sn) => cb(snapDocs(sn), { unsure: sn.metadata.fromCache }), fail);
    },
    watchGroup(name, filters, cb) {
      return fs.onSnapshot(toQ(fs.collectionGroup(db, name), filters), (sn) => cb(snapDocs(sn)), (e) => { reportError(e, 'Reading ' + name); cb([], e); });
    },
    /** Straight from the server, all of it. These fail with no connection instead of giving the part this phone has. */
    async list(col, filters) { return snapDocs(await fs.getDocsFromServer(toQ(fs.collection(db, col), filters))); },
    async getFresh(path) { const d = await fs.getDocFromServer(fs.doc(db, path)); return d.exists() ? { id: d.id, ...d.data() } : null; },
    /** Changes made before the app was closed that have not reached the server yet. */
    unsent() { return fs.waitForPendingWrites(db).catch(() => {}); },
    async get(path) { const d = await fs.getDoc(fs.doc(db, path)); return d.exists() ? { id: d.id, ...d.data() } : null; },
    set(path, data) { return fs.setDoc(fs.doc(db, path), strip(data)); },
    patch(path, data) { return fs.setDoc(fs.doc(db, path), patchData(data), { merge: true }); },
    /** Like patch, but each field sent takes the place of the old one, so an emptied map really becomes empty. */
    replace(path, data) { const d = strip(data); return fs.setDoc(fs.doc(db, path), d, { mergeFields: Object.keys(d) }); },
    /** The same for parts of a document: { 'live.started.i1': '17:02' } changes that one start and leaves the others alone. */
    replaceParts(path, parts) {
      const d = {};
      for (const k in parts) setPath(d, k, strip(parts[k]));
      return fs.setDoc(fs.doc(db, path), d, { mergeFields: Object.keys(parts) });
    },
    /** Add a cover only if the slot is still free. It asks the server, so two people can never both be told they have it. `place` decides (see placeCover). */
    addCover(path, cover, place) {
      const ref = fs.doc(db, path);
      return fs.runTransaction(db, async (tx) => {
        const now = await tx.get(ref);
        if (!now.exists()) throw new Error('gone');
        const spot = place({ id: ref.id, ...now.data() }, cover);
        if (!spot.taken) tx.set(ref, { covers: { [spot.key]: strip({ ...cover, at: spot.at }) } }, { merge: true });
        return spot;
      });
    },
    del(path) { return fs.deleteDoc(fs.doc(db, path)); },
    batch(ops) {
      const b = fs.writeBatch(db);
      for (const o of ops) {
        const ref = fs.doc(db, o.path);
        if (o.op === 'set') b.set(ref, strip(o.data));
        else if (o.op === 'patch') b.set(ref, patchData(o.data), { merge: true });
        else if (o.op === 'del') b.delete(ref);
      }
      return b.commit();
    },
    /** Remove the copy of the data kept on this phone. Waits briefly for unsent changes first. */
    async wipe() {
      await Promise.race([fs.waitForPendingWrites(db), new Promise((r) => setTimeout(r, 4000))]).catch(() => {});
      await fs.terminate(db);
      await fs.clearIndexedDbPersistence(db).catch(() => {});
    }
  };
}

export async function initDb() {
  if (engine) return engine;
  engine = DEMO ? localEngine() : await firestoreEngine();
  return engine;
}
/** Counts changes left from last time, so "Synced" is never shown while they wait. Each person has their own queue, so ask after sign-in. */
export const countUnsent = () => { if (engine.unsent) track(engine.unsent(), 'Saving'); };
export const getEngine = () => engine;

// Public API. Writes never block the screen: they apply locally at once and sync in the background.
/*
  A screen sees its own change at once. The database answers a moment later, and in that moment a second tap
  (typing an amount, then "+ Add row") would otherwise work from the old list and wipe the first change.
*/
const open = new Map(); // path -> the screens showing it
export const watchDoc = (p, cb) => {
  const screen = { data: null, info: {}, cb };
  if (!open.has(p)) open.set(p, new Set());
  open.get(p).add(screen);
  const stop = engine.watchDoc(p, (d, info) => { screen.data = d; screen.info = info || {}; cb(d, info); });
  return () => { open.get(p).delete(screen); stop(); };
};
const deepMerge = (a, b) => {
  if (!b || typeof b !== 'object' || Array.isArray(b) || b === DELETE || !a || typeof a !== 'object' || Array.isArray(a)) return clone(b);
  const out = { ...a };
  for (const k in b) { if (b[k] === DELETE) delete out[k]; else if (b[k] !== undefined) out[k] = deepMerge(a[k], b[k]); }
  return Object.keys(b).length ? out : {};
};
const showNow = (p, change) => (open.get(p) || []).forEach((screen) => {
  if (!screen.data) return;
  const next = clone(screen.data);
  change(next);
  screen.data = next;
  screen.cb(next, screen.info);
});
export const watchCol = (c, f, cb, needAll) => engine.watchCol(c, f || [], cb, needAll);
export const watchGroup = (n, f, cb) => engine.watchGroup(n, f || [], cb);
export const getDoc = (p) => engine.get(p);
export const setDoc = (p, d) => track(engine.set(p, d), 'Saving');
export const getFresh = (p) => engine.getFresh(p);
export const listDocs = (c, f) => engine.list(c, f || []);
export const patchDoc = (p, d) => {
  const saving = track(engine.patch(p, d), 'Saving');
  showNow(p, (doc) => { for (const k in d) if (d[k] !== undefined) setPath(doc, k, d[k] === DELETE ? DELETE : deepMerge(getField(doc, k), d[k])); });
  return saving;
};
export const replaceDoc = (p, d) => {
  const saving = track(engine.replace(p, d), 'Saving');
  showNow(p, (doc) => Object.assign(doc, clone(d)));
  return saving;
};
/** Not tracked: whoever calls it needs to know when it fails. */
export const addCover = (p, cover, place) => engine.addCover(p, cover, place);
export const replaceParts = (p, parts) => {
  if (!Object.keys(parts).length) return Promise.resolve(true);
  const saving = track(engine.replaceParts(p, parts), 'Saving');
  showNow(p, (doc) => { for (const k in parts) setPath(doc, k, clone(parts[k])); });
  return saving;
};
/** Many changes at once, for restoring or importing a file. It waits for the server and throws when anything is refused. */
export const batchOrFail = (ops) => {
  const parts = [];
  for (let i = 0; i < ops.length; i += 400) parts.push(engine.batch(ops.slice(i, i + 400)));
  return Promise.all(parts);
};
export const delDoc = (p) => track(engine.del(p), 'Deleting');
export const batch = (ops) => track(engine.batch(ops), 'Saving');
export { setPath, getField };
