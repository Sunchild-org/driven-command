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
await no('leadership cannot read prayer rota while switch off', getDoc(doc(l, 'prayers/s1')));
await no('leadership blocked while switch off', getDoc(doc(l, 'programmes/p1')));
await no('stranger reads nothing', getDoc(doc(s, 'settings/main')));
await no('stranger cannot claim owner after bootstrap', setDoc(doc(s, 'members/stranger@x.com'), { email: 'stranger@x.com', role: 'owner' }));
await no('director cannot make themselves owner', updateDoc(doc(d, 'members/dir@x.com'), { role: 'owner' }));
await env.cleanup();
