import { parseFocus, focusText } from '../src/lib/focus.js';
import { addDays } from '../src/lib/util.js';

let bad = 0;
const is = (name, got, want) => {
  const ok = got === want;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ':\n   ' + got + '\n   instead of\n   ' + want));
  bad += !ok;
};
/* a session every day from 2 to 30 January, except the 4th; today is 2 January */
const dates = Array.from({ length: 29 }, (_, i) => addDays('2027-01-02', i)).filter((d) => d !== '2027-01-04');
const say = (text, from = '2027-01-02') => {
  const r = parseFocus(text, dates, from);
  return [...r.byDate].map(([d, f]) => +d.slice(8) + '=' + f).join(' | ') +
    (r.unread.length ? ' !' + r.unread.map((u) => u.why).join(' !') : '') +
    (r.past.length ? ' past:' + r.past.length : '') + (r.empty.length ? ' none:' + r.empty.length : '') + (r.titles.length ? ' title:' + r.titles.length : '');
};
is('one date a line', say('5 Jan: Thanksgiving\n6 Jan: Families'), '5=Thanksgiving | 6=Families');
is('other ways to write it', say('Tue 5th January – Thanksgiving\n*6/1/27* Families\n• Jan 7: The Church\n2027-01-08 Nations\n9 Jan (Saturday): Youth'), '5=Thanksgiving | 6=Families | 7=The Church | 8=Nations | 9=Youth');
is('a heading on top', say('PRAYER FOCUS FOR JANUARY\n\n5 Jan: Thanksgiving'), '5=Thanksgiving title:1');
is('a run of days', say('5 - 8 Jan: Families'), '5=Families | 6=Families | 7=Families | 8=Families');
is('a run, month first', say('Jan 5-7: Families'), '5=Families | 6=Families | 7=Families');
is('a run, both with months', say('Tue 5 Jan to Thu 7 Jan - Families'), '5=Families | 6=Families | 7=Families');
is('weeks', say('Week 1 (5th - 6th Jan): Families\nWeek 2: 11 Jan till 12 Jan: Nations'), '5=Families | 6=Families | 11=Nations | 12=Nations');
is('a run over a day with no session', say('3 - 5 Jan: Mercy'), '3=Mercy | 5=Mercy');
is('the focus under its date', say('5 Jan\nThanksgiving\nPsalm 100:1-5\n\n6 Jan\nFocus: Families'), '5=Thanksgiving · Psalm 100:1-5 | 6=Families');
is('points with numbers stay points', say('5 Jan: Nations\n1. Nigeria\n2. Ghana'), '5=Nations · 1. Nigeria · 2. Ghana');
is('its own dashes, times and numbers stay', say('5 Jan: 24/7 prayer – from midnight till noon, Acts 1:14'), '5=24/7 prayer – from midnight till noon, Acts 1:14');
is('a number at the start of the focus', say('5 Jan - 5 things to be thankful for'), '5=5 things to be thankful for');
is('only day numbers', say('5: Thanksgiving\n6: Families'), '5=Thanksgiving | 6=Families');
is('a day that is past', say('1 Jan: Opening\n2 Jan: Mercy'), '2=Mercy past:1');
is('a past day keeps its lines to itself', say('1 Jan\nOpening\nPsalm 1\n2 Jan: Mercy'), '2=Mercy past:1');
is('a run that began before today', say('1 - 3 Jan: Opening'), '2=Opening | 3=Opening');
is('a day with no session', say('4 Jan: Headstart\n5 Jan: Mercy'), '5=Mercy none:1');
is('the wrong weekday', say('Mon 5 Jan: Mercy'), ' !5 Jan is a Tuesday');
is('a date twice', say('5 Jan: Mercy\n5 Jan: Grace'), '5=Mercy !this date is already on a line above');
is('a date with nothing', say('5 Jan\n6 Jan: Grace'), '6=Grace !no focus is written for this date');
is('no such date', say('31 Feb: Grace'), ' !this date does not exist');
is('Day 5', say('Day 5: Grace'), ' !write the date, such as "5 Jan"');
is('a table from Excel', say('5 Jan\tThanksgiving\n6 Jan\tFamilies'), '5=Thanksgiving | 6=Families');
is('in December, January is next year', say('5 Jan: New year', '2026-12-28'), '5=New year');
is('nothing', say(''), '');
is('the word Focus is not said twice', focusText('Prayer focus: Mercy'), 'Mercy');
is('a plain note', focusText('Bring your Bible'), 'Bring your Bible');
process.exit(bad);
