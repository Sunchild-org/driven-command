globalThis.location = { hash: '', search: '', origin: 'https://x', pathname: '/' }; globalThis.addEventListener = () => {}; globalThis.document = { addEventListener() {} };
const { sessionMessage } = await import('../src/lib/model.js');
let bad = 0; const t = (n, ok) => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + n); };
const s = { templates: [] };
const m1 = sessionMessage(s, { name: 'Bolatito A', event: 'Launchpad', date: '2026-11-30', time: '10:00pm', questions: '' });
t('no leftover placeholders when there are no questions', !/[{}]/.test(m1)); console.log(m1);
const m2 = sessionMessage(s, { name: 'Bolatito', event: 'Launchpad', date: '2026-11-30', time: '', questions: 'Who is Jesus?' });
t('questions are included', m2.includes('Who is Jesus?') && !/[{}]/.test(m2));
process.exit(bad ? 1 : 0);
