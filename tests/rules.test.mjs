// Security rules tests. Run on a computer with Java installed:
//   npm i -D firebase-tools @firebase/rules-unit-testing
//   npx firebase emulators:exec --only firestore "node tests/rules.test.mjs"
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, deleteDoc } from 'firebase/firestore';

const env = await initializeTestEnvironment({ projectId: 'driven-test', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } });
const as = (email) => env.authenticatedContext(email, { email, email_verified: true }).firestore();
const ok = (name, p) => assertSucceeds(p).then(() => console.log('✓', name)).catch((e) => { console.error('✗', name, e.message); process.exitCode = 1; });
const no = (name, p) => assertFails(p).then(() => console.log('✓', name)).catch((e) => { console.error('✗', name, e.message); process.exitCode = 1; });

await env.withSecurityRulesDisabled(async (c) => {
  const db = c.firestore();
  await setDoc(doc(db, 'meta/bootstrap'), { owner: 'owner@x.com' });
  await setDoc(doc(db, 'members/owner@x.com'), { email: 'owner@x.com', role: 'owner' });
  await setDoc(doc(db, 'members/co@x.com'), { email: 'co@x.com', role: 'coowner' });
  await setDoc(doc(db, 'members/dir@x.com'), { email: 'dir@x.com', role: 'director', teamIds: ['t1'] });
  await setDoc(doc(db, 'members/tech@x.com'), { email: 'tech@x.com', role: 'director', teamIds: ['t2'], techLead: true });
  await setDoc(doc(db, 'members/lead@x.com'), { email: 'lead@x.com', role: 'leadership' });
  await setDoc(doc(db, 'settings/main'), { leadershipView: false });
  await setDoc(doc(db, 'programmes/p1'), { name: 'Idea', published: false });
  await setDoc(doc(db, 'programmes/p2'), { name: 'Approved', published: true });
  await setDoc(doc(db, 'programmes/p2/private/main'), { notes: 'x' });
  await setDoc(doc(db, 'programmes/p2/finance/main'), { opening: 1 });
  await setDoc(doc(db, 'tasks/a'), { title: 'Mine', assigneeEmail: 'dir@x.com', teamId: 't1', status: 'todo' });
  await setDoc(doc(db, 'tasks/b'), { title: 'Other', assigneeEmail: 'z@x.com', teamId: 't9', status: 'todo' });
  await setDoc(doc(db, 'prayers/s1'), { date: '2026-12-01', host: '', leads: [] });
  await setDoc(doc(db, 'unavailable/u1'), { email: 'dir@x.com', name: 'Dir', date: '2026-12-02' });
  await setDoc(doc(db, 'unavailable/u2'), { email: 'other@x.com', name: 'Other', date: '2026-12-02' });
});

const o = as('owner@x.com'), d = as('dir@x.com'), t = as('tech@x.com'), l = as('lead@x.com'), s = as('stranger@x.com');
await ok('owner reads finance', getDoc(doc(o, 'programmes/p2/finance/main')));
await no('director cannot read finance', getDoc(doc(d, 'programmes/p2/finance/main')));
await no('director cannot read private', getDoc(doc(d, 'programmes/p2/private/main')));
await ok('director reads approved event', getDoc(doc(d, 'programmes/p2')));
// covering a session someone cannot make: add only, first one wins, nothing else changes
const cov = (k, who) => ({ [k]: { from: 'Ada', name: who, email: who + '@x.com', at: 1, item: 'Closing', date: '2026-12-01', itemId: 'i1' } });
await ok('director may add a cover to an approved event', updateDoc(doc(d, 'programmes/p2'), { covers: cov('k1', 'dir') }));
await no('a second director cannot replace that cover', updateDoc(doc(as('tech@x.com'), 'programmes/p2'), { covers: cov('k1', 'tech') }));
await no('a director cannot change other fields of an event', updateDoc(doc(d, 'programmes/p2'), { name: 'Hacked' }));
await no('a director cannot put someone else down as the cover', updateDoc(doc(d, 'prayers/s1'), { covers: cov('k8', 'tech') }));
await ok('the owner can change their own phone number', updateDoc(doc(o, 'members/owner@x.com'), { phone: '1' }));
await no('the owner cannot take away their own role', updateDoc(doc(o, 'members/owner@x.com'), { role: 'director' }));
await no('the owner cannot pause themselves', updateDoc(doc(o, 'members/owner@x.com'), { active: false }));
const answer = (who, status) => ({ email: who + '@x.com', name: who, progId: 'x', date: '2026-12-01', itemId: 'i1', item: 'Closing', status, at: 1 });
await ok('a director answers', setDoc(doc(d, 'confirmations/c1'), answer('dir', 'cant')));
await ok('and changes their own answer', setDoc(doc(d, 'confirmations/c1'), answer('dir', 'ready')));
await no('nobody writes over that answer', setDoc(doc(t, 'confirmations/c1'), answer('tech', 'cant')));
await no('a director cannot add a cover to an idea', updateDoc(doc(d, 'programmes/p1'), { covers: cov('k2', 'dir') }));
await ok('director may add a cover to a prayer session', updateDoc(doc(d, 'prayers/s1'), { covers: cov('k9', 'dir') }));
await no('a director cannot change who leads a prayer session directly', updateDoc(doc(d, 'prayers/s1'), { host: 'Me' }));
await ok('a director can read the cannot-make-it answers', getDocs(query(collection(d, 'confirmations'), where('status', '==', 'cant'))));
await no('a director cannot read every answer', getDocs(collection(d, 'confirmations')));
await no('director cannot read idea', getDoc(doc(d, 'programmes/p1')));
await ok('director queries published events', getDocs(query(collection(d, 'programmes'), where('published', '==', true))));
await ok('director reads own task', getDoc(doc(d, 'tasks/a')));
await no('director cannot read others task', getDoc(doc(d, 'tasks/b')));
await ok('director queries own tasks', getDocs(query(collection(d, 'tasks'), where('assigneeEmail', '==', 'dir@x.com'))));
await ok('director queries team tasks', getDocs(query(collection(d, 'tasks'), where('teamId', 'in', ['t1']))));
await ok('director marks done', updateDoc(doc(d, 'tasks/a'), { status: 'done', updatedAt: 1, updatedBy: 'dir@x.com' }));
await no('director cannot rename task', updateDoc(doc(d, 'tasks/a'), { title: 'Hacked' }));
await no('director cannot edit settings', updateDoc(doc(d, 'settings/main'), { leadershipView: true }));
await ok('director writes own team note', setDoc(doc(d, 'programmes/p2/notes/t1'), { teamId: 't1', worked: 'ok' }));
await no('director cannot write other team note', setDoc(doc(d, 'programmes/p2/notes/t9'), { teamId: 't9' }));
await ok('tech lead sets host', updateDoc(doc(t, 'prayers/s1'), { host: 'Tolu', updatedAt: 1, updatedBy: 'tech@x.com' }));
await no('tech lead cannot change leads', updateDoc(doc(t, 'prayers/s1'), { leads: [{ name: 'x' }] }));
await no('director (not tech) cannot set host', updateDoc(doc(d, 'prayers/s1'), { host: 'x' }));
await ok('director reads own unavailable dates', getDocs(query(collection(d, 'unavailable'), where('email', '==', 'dir@x.com'))));
await no('director cannot read everyone\'s unavailable dates', getDocs(collection(d, 'unavailable')));
await ok('tech lead reads all unavailable dates', getDocs(collection(t, 'unavailable')));
await ok('owner reads all unavailable dates', getDocs(collection(o, 'unavailable')));
await ok('director adds own unavailable date', setDoc(doc(d, 'unavailable/u3'), { email: 'dir@x.com', name: 'Dir', date: '2026-12-03' }));
await no('director cannot add for someone else', setDoc(doc(d, 'unavailable/u4'), { email: 'other@x.com', name: 'Other', date: '2026-12-03' }));
await ok('director removes own unavailable date', deleteDoc(doc(d, 'unavailable/u1')));
await no('director cannot remove others unavailable date', deleteDoc(doc(d, 'unavailable/u2')));
await no('director cannot edit an unavailable date', updateDoc(doc(d, 'unavailable/u3'), { date: '2026-12-09' }));
await ok('Setman can read the prayer rota', getDoc(doc(l, 'prayers/s1')));
await ok('Setman can read events', getDoc(doc(l, 'programmes/p1')));
await no('Setman cannot edit events', updateDoc(doc(l, 'programmes/p1'), { name: 'x' }));
await no('Setman cannot read finance', getDoc(doc(l, 'programmes/p2/finance/main')));
await no('stranger reads nothing', getDoc(doc(s, 'settings/main')));
await no('stranger cannot claim owner after bootstrap', setDoc(doc(s, 'members/stranger@x.com'), { email: 'stranger@x.com', role: 'owner' }));
await no('director cannot make themselves owner', updateDoc(doc(d, 'members/dir@x.com'), { role: 'owner' }));

// ---- co-owner: runs events and prayer, but not people, settings or deleting events ----
const c = as('co@x.com');
await ok('co-owner reads the people directory', getDoc(doc(c, 'members/dir@x.com')));
await no('co-owner cannot add a member', setDoc(doc(c, 'members/new@x.com'), { email: 'new@x.com', role: 'director' }));
await no('co-owner cannot change a role', updateDoc(doc(c, 'members/dir@x.com'), { role: 'coowner' }));
await no('co-owner cannot change the owner', updateDoc(doc(c, 'members/owner@x.com'), { role: 'director' }));
await no('co-owner cannot remove a member', deleteDoc(doc(c, 'members/dir@x.com')));
await ok('co-owner reads settings', getDoc(doc(c, 'settings/main')));
await no('co-owner cannot change settings', updateDoc(doc(c, 'settings/main'), { leadershipView: true }));
await ok('owner can change settings', updateDoc(doc(o, 'settings/main'), { leadershipView: false }));
await ok('co-owner creates an event', setDoc(doc(c, 'programmes/p3'), { name: 'New', published: false }));
await ok('co-owner edits an event', updateDoc(doc(c, 'programmes/p3'), { name: 'Renamed', board: { date: '2026-12-01', started: {}, ended: '', items: null } }));
await ok('co-owner edits private data', setDoc(doc(c, 'programmes/p3/private/main'), { notes: 'y' }));
await ok('co-owner reads and edits finance', setDoc(doc(c, 'programmes/p2/finance/main'), { opening: 2 }));
await no('co-owner cannot delete an event', deleteDoc(doc(c, 'programmes/p3')));
await no('co-owner cannot delete private data', deleteDoc(doc(c, 'programmes/p3/private/main')));
await ok('owner can delete an event', deleteDoc(doc(o, 'programmes/p3')));
await ok('co-owner edits the prayer rota', updateDoc(doc(c, 'prayers/s1'), { host: 'Ada' }));
await ok('co-owner gives out a task', setDoc(doc(c, 'tasks/c'), { title: 'T', assigneeEmail: 'dir@x.com', status: 'todo' }));

await env.cleanup();
