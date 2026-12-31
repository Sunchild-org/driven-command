// Settings with parts missing must never break a page, and must not hide what is really missing.
import { completeSettings, defaultSettings } from '../src/lib/defaults.js';
let failed = 0;
const t = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const lists = ['formats', 'teams', 'types', 'structure', 'reviewAreas', 'templates'];
const full = defaultSettings();
t('nothing saved yet stays that way', completeSettings(null) === null);
t('complete settings are not changed', JSON.stringify(completeSettings(full)) === JSON.stringify(full));
t('every missing list is filled', lists.every((key) => Array.isArray(completeSettings({ ...full, [key]: null })[key])));
t('teams are never made up', completeSettings({ ...full, teams: undefined }).teams.length === 0);
const { checklistVersion, ...old } = full;
t('old checklists are still offered the newer ones', !('checklistVersion' in completeSettings(old)));
process.exit(failed ? 1 : 0);
