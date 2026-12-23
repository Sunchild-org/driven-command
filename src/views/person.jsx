import { useState } from 'preact/hooks';
import { useApp, Text } from '../ui.jsx';
import { settleNames } from '../lib/people.js';
import { splitNames } from '../lib/util.js';

/**
 * A box for a person's name (or several, with commas). When you leave it, a short name becomes the full one if only
 * one person fits. If two people fit ("Ada"), it asks which, because alerts can only go to one of them.
 * `known` is true when the email is already saved with the name, so there is nothing to ask.
 */
export function PersonText({ value, onSave, known, ...rest }) {
  const { everyone } = useApp();
  const [typing, setTyping] = useState(false);
  const { unclear } = settleNames(value, everyone);
  const isBox = (e) => e.target.tagName === 'INPUT'; // not the name buttons below it
  const enter = (e) => { if (isBox(e)) setTyping(true); };
  const leave = (e) => {
    if (!isBox(e)) return;
    setTyping(false);
    const { text } = settleNames(e.target.value, everyone);
    if (text !== e.target.value) onSave(text);
  };
  const choose = (person) => onSave(splitNames(value).map((n) => (n === unclear.name ? person.name : n)).join(', '));
  return (
    <div class="person" onFocusIn={enter} onFocusOut={leave}>
      <Text list="people-list" value={value} onSave={onSave} {...rest} />
      {unclear && !known && !typing && (
        <div class="which" role="group" aria-label={'Which ' + unclear.name}>
          <b>Which {unclear.name}?</b>
          {unclear.fits.map((p) => <button type="button" class="chip" onClick={() => choose(p)}>{p.name}</button>)}
        </div>
      )}
    </div>
  );
}
