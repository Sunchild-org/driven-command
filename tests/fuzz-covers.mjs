import { placeCover, withPrayerCovers, withCover, undoOnRota, isSuperseded, holderOf, slotId } from '../src/lib/util.js';
let seed = 9; const R = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648; const P = ['Ada','Ben','Cy','Dan Obi','Eve']; const em = (n) => n.toLowerCase().replace(' ', '') + '@x';
let steps = 0, bad = 0; const D = '2027-01-01';
for (let k = 0; k < 20000 && bad < 5; k++) {
  const kind = R() < .4 ? 'host' : 'lead'; let doc = { id: 'p', date: D, start: '17:00', end: '23:00', host: 'Ada', leads: [{ id: 'a', name: 'Ada', email: em('Ada'), start: '17:00', end: '20:00' }, { id: 'b', name: 'Eve', email: em('Eve'), start: '20:00', end: '23:00' }], covers: {} };
  const itemId = kind === 'host' ? 'phost' : 'pia'; const line = ['Ada']; const trail = [];
  const who = () => { const s = withPrayerCovers(doc); return kind === 'host' ? s.host : s.leads[0].name; };
  for (let j = 0; j < 7; j++) { steps++;
    if (R() < .7 || line.length === 1) { // the holder can't; someone else takes it (sometimes on a phone whose clock is behind, sometimes a stale second taker)
      const from = line[line.length - 1], to = P[Math.floor(R() * 5)]; if (to === from) continue;
      const c = { from, fromEmail: em(from), name: to, email: em(to), at: R() < .3 ? 1 : 1000 * j, date: D, itemId };
      const spot = placeCover(doc, c); if (spot.taken) { bad++; console.log('refused a real cover', trail, from, to, spot); break; }
      doc = { ...doc, covers: { ...doc.covers, [spot.key]: { ...c, at: spot.at } } }; line.push(to); trail.push(from + '>' + to);
      const again = placeCover(doc, { ...c, name: 'Late', email: 'late@x', at: 1e9 }); if (!again.taken) { bad++; console.log('two people got it', trail); break; }
    } else { // the owner undoes the one shown (the cover that is not superseded)
      const shown = Object.entries(doc.covers).filter(([, c]) => !isSuperseded(doc.covers, c)); if (shown.length !== 1) { bad++; console.log('owner sees', shown.length, 'covers', trail); break; }
      const key = shown[0][0]; const patch = undoOnRota(doc, key); const covers = { ...doc.covers }; delete covers[key]; doc = { ...doc, ...patch, covers }; line.pop(); trail.push('undo');
    }
    if (who() !== line[line.length - 1]) { bad++; console.log('rota shows', who(), 'should be', line[line.length - 1], trail); break; }
    if (withPrayerCovers(doc).leads[1].name !== 'Eve') { bad++; console.log('the other slot changed', trail); break; }
    if (kind === 'lead' && withCover('Ada', doc.covers, D, 'pia') !== line[line.length - 1]) { bad++; console.log('event text differs', trail); break; }
  }
}
console.log('cover steps', steps, 'wrong', bad);
