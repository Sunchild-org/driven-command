/* Reading pasted lists: a run order, and names with amounts. Pure (no database), so they can be tested. */
import { clean, pad, toMin } from './util.js';

const TIME = '(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm|a\\.m\\.?|p\\.m\\.?|noon)?';
const TO = '\\s*(?:-|–|—|to)\\s*';
const RANGE = new RegExp('^' + TIME + TO + TIME + '(?=$|[\\s:,\\-–—)])', 'i');
const ONE = new RegExp('^' + TIME + '(?=$|[\\s:,\\-–—)])', 'i');
const RANGE_LAST = new RegExp('[\\s(,\\-–—]' + TIME + TO + TIME + '\\)?$', 'i');
const ONE_LAST = new RegExp('[\\s(,\\-–—]' + TIME + '\\)?$', 'i');

const half = (word) => (!word ? '' : /^(p|noon)/i.test(word) ? 'pm' : 'am');

/** { h, m, ap } from the three parts of a matched time, or null when it cannot be a time of day. */
function timeOf(h, m, word) {
  const t = { h: +h, m: +(m || 0), ap: half(word) };
  if (t.h > 24 || t.m > 59 || (t.ap && (t.h > 12 || t.h < 1))) return null;
  return t;
}
const asText = ({ h, m, ap }) => {
  const hour = ap === 'pm' && h < 12 ? h + 12 : ap === 'am' && h === 12 ? 0 : h % 24;
  return pad(hour) + ':' + pad(m);
};

/** A bare number is only a time when something says so: minutes, am or pm. "3 songs" is not one. */
const isTime = (match, from) => !!(match[from + 1] || match[from + 2]);

/** "14:00 - 3 songs" is one time and an item that starts with a number. "5pm-7" and "5pm to 7" are two times. */
const endIsItem = (match) => !isTime(match, 4) && /\s[-–—]|[-–—]\s/.test(match[0].trim());

/** "11-1pm" starts at 11 in the morning; "5-7pm" starts in the evening. */
function withHalf(start, end) {
  if (start.ap || !end.ap || start.h > 12) return start;
  const same = { ...start, ap: end.ap };
  return toMin(asText(same)) < toMin(asText(end)) ? same : { ...start, ap: end.ap === 'pm' ? 'am' : 'pm' };
}

function findTimes(line) {
  const range = RANGE.exec(line) || RANGE_LAST.exec(line);
  if (range && (isTime(range, 1) || isTime(range, 4)) && !endIsItem(range)) {
    const start = timeOf(range[1], range[2], range[3]), end = timeOf(range[4], range[5], range[6]);
    if (start && end) return { start: withHalf(start, end), end, rest: line.replace(range[0], ' ') };
  }
  const one = ONE.exec(line) || ONE_LAST.exec(line);
  if (one && isTime(one, 1)) {
    const start = timeOf(one[1], one[2], one[3]);
    if (start) return { start, end: null, rest: line.replace(one[0], ' ') };
  }
  return { start: null, end: null, rest: line };
}

/**
 * A pasted run order, one item per line: "10:00-10:30 Opening prayer - Bro. Tunde".
 * After midday people write 1:40 and mean the afternoon, so an early hour that would go back in time is read as pm.
 */
export function parseRunOrder(text) {
  let before = null;
  return String(text || '').split('\n')
    .map((l) => clean(l.replace(/[*_]/g, '').replace(/^\s*(?:[•·‣▪-]\s*|\d{1,2}[.)]\s+)/, '')))
    .filter((l) => /[a-z0-9]/i.test(l))
    .map((line) => {
      const { start, end, rest } = findTimes(line);
      const later = (t, after) => {
        if (!t) return '';
        const plain = asText(t);
        const isEarly = !t.ap && t.h >= 1 && t.h <= 7;
        return isEarly && after != null && toMin(plain) < after && toMin(plain) + 720 >= after ? asText({ ...t, ap: 'pm' }) : plain;
      };
      const time = later(start, before);
      if (time) before = toMin(time);
      const ends = later(end, time ? toMin(time) : null);
      const words = rest.replace(/^[\s:,\-–—|)]+|[\s:,\-–—|(]+$/g, '');
      const [item, ...who] = words.split(/\s+[-–—|]\s+|\s*\|\s*/);
      return { time, end: ends, item: clean(item), who: clean(who.join(', ')) };
    })
    .filter((r) => r.item);
}

const AMOUNT = '(?:₦|\\$|£|NGN\\s?|N(?=\\d))?\\s?(\\d[\\d,]*(?:\\.\\d+)?)\\s?(k)?';
const LAST = new RegExp('^(.*?)[\\s,;:\\-–—]*' + AMOUNT + '(?:\\s*naira)?\\s*$', 'i');
const ANY = new RegExp(AMOUNT + '(?![\\w,.]*\\d)', 'gi');

/** "Bro. Femi 5,000", "Femi 5k", "5000 Femi" or "Femi N5000 paid". Lines with no clear amount come back in `unread`. */
export function parseAmounts(text) {
  const rows = [], unread = [];
  String(text || '').split('\n').map((l) => clean(l)).filter(Boolean).forEach((line) => {
    const value = (number, k) => String(+number.replace(/,/g, '') * (k ? 1000 : 1));
    const last = LAST.exec(line);
    if (last && /[a-z]/i.test(last[1])) { rows.push({ name: clean(last[1]), amount: value(last[2], last[3]) }); return; }
    const numbers = line.match(/\d[\d,.]*/g) || [];
    const one = numbers.length === 1 ? [...line.matchAll(ANY)][0] : null;
    const name = one ? clean(line.replace(one[0], ' ').replace(/^[\s,;:\-–—.)]+|[\s,;:\-–—(]+$/g, '')) : '';
    if (one && /[a-z]/i.test(name)) rows.push({ name, amount: value(one[1], one[2]) });
    else unread.push(line);
  });
  return { rows, unread };
}
