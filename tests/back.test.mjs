// The back button: every page that is not in the bottom bar has one, and it goes where the person came from.
import { nextTrail, backFrom } from '../src/lib/routes.js';
let failed = 0;
const t = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(got))); if (!ok) failed++; };
const at = (path) => { const [words, q] = path.split('?'); const [page, inner = ''] = words.split('/'); return { page, inner, href: '#/' + path + (q === undefined ? '' : '') }; };
const walk = (...paths) => backFrom(paths.reduce((trail, path) => nextTrail(trail, at(path)), []), 'Today');
const to = (label, href) => ({ href, label });

['today', 'programmes', 'rhythms', 'tasks', 'more', 'year'].forEach((p) => t('no back button on ' + p, walk(p), null));
['settings', 'teams', 'library', 'overview', 'alerts', 'account'].forEach((p) => t(p + ' opened directly goes to More', walk(p), to('More', '#/more')));
t('a settings page opened directly goes to Settings', walk('settings/people'), to('Settings', '#/settings'));
t('an event opened directly goes to Events', walk('programmes/e1'), to('Events', '#/programmes'));
t('an event opened from Today goes back to Today', walk('today', 'programmes/e1'), to('Today', '#/today'));
t('the Past list is kept', walk('programmes?f=past', 'programmes/e1'), to('Events', '#/programmes?f=past'));
t('changing tabs inside an event does not change the way back', walk('today', 'programmes/e1?s=during', 'programmes/e1?s=after'), to('Today', '#/today'));
t('two pages in', walk('more', 'settings', 'settings/people'), to('Settings', '#/settings'));
t('and back one', walk('more', 'settings', 'settings/people', 'settings'), to('More', '#/more'));
t('no going round in circles', walk('more', 'alerts', 'settings/people', 'alerts'), to('More', '#/more'));
t('a tap on the bottom bar starts again', walk('more', 'settings', 'programmes', 'programmes/e1'), to('Events', '#/programmes'));
t('Account from the picture at the top', walk('rhythms', 'account'), to('Prayer', '#/rhythms'));
t('a page that does not exist', walk('nonsense'), to('Today', '#/'));
process.exit(failed ? 1 : 0);
