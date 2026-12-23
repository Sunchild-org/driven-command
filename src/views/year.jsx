import { useState } from 'preact/hooks';
import { useApp, Icon, Sheet, Select, Empty, YearBadge, Seg, toast } from '../ui.jsx';
import { useCol, useGroup, go } from '../lib/hooks.js';
import { P, duplicateProgramme } from '../lib/model.js';
import { YEAR_STATUS } from '../lib/defaults.js';
import { monthName, range, today, plural, pad, daysBetween, lower } from '../lib/util.js';
import { NewProgramme, typeName, EVENT_VIEWS, openEventView } from './programmes.jsx';

export function YearPlan() {
  const { full, director, settings } = useApp();
  const [progs, ok] = useCol('programmes', director ? [['published', '==', true]] : []);
  const now = new Date().getFullYear();
  const years = [...new Set([now, now + 1, ...progs.map((p) => p.year).filter(Boolean)])].sort();
  /* Directors stay on this year while it still has events ahead; owners, planning ahead, jump to next year from November. */
  const [picked, setYear] = useState(null);
  const ahead = progs.some((p) => p.start && p.start >= today() && +p.start.slice(0, 4) === now);
  const year = picked || (director ? (ahead || new Date().getMonth() < 10 ? now : now + 1) : new Date().getMonth() >= 10 ? now + 1 : now);
  const [st, setSt] = useState('all');
  const [adding, setAdding] = useState(null);
  const [copying, setCopying] = useState(false);
  const inYear = progs.filter((p) => (p.year || (p.start ? +p.start.slice(0, 4) : 0)) === year);
  const list = inYear.filter((p) => st === 'all' || p.status === st).sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999'));
  const byMonth = Array.from({ length: 12 }, (_, m) => list.filter((p) => p.start && +p.start.slice(5, 7) === m + 1));
  const undated = list.filter((p) => !p.start);
  const counts = Object.fromEntries(YEAR_STATUS.map(([k]) => [k, inYear.filter((p) => p.status === k).length]));
  const t = today();
  return (
    <div>
      <div class="row"><h1 class="grow">Events</h1></div>
      <p class="mute small" style="margin:0 0 12px">{director ? 'Approved events you may be serving in.' : 'Every programme, from first idea to final report.'}</p>
      <Seg value="year" onChange={openEventView} options={EVENT_VIEWS} />
      <div class="row" style="margin:12px 0 4px;align-items:center">
        <p class="mute small grow" style="margin:0">{director ? 'Approved events for the year, so your team can plan ahead.' : `${plural(inYear.length, 'event')} in ${year}. Directors see everything except ideas.`}</p>
        <select style="width:auto;min-height:40px" value={year} onChange={(e) => setYear(+e.target.value)} aria-label="Year">{years.map((y) => <option value={y}>{y}</option>)}</select>
      </div>
      {!director && (
        <div class="chips">
          <button class={'chip' + (st === 'all' ? ' on' : '')} onClick={() => setSt('all')}>All {inYear.length}</button>
          {YEAR_STATUS.map(([k, l]) => counts[k] > 0 && <button class={'chip' + (st === k ? ' on' : '')} onClick={() => setSt(k)}>{l} {counts[k]}</button>)}
        </div>
      )}
      {full && <div class="btns"><button class="btn sm" onClick={() => setCopying(true)}><Icon n="copy" />Copy a past year</button></div>}
      {!ok ? <p class="mute">Loading…</p> : !inYear.length ? (
        <Empty title={`Nothing planned for ${year} yet`}>{full ? 'Add events month by month, or copy a past year as a starting point.' : 'Check back after the year is planned.'}</Empty>
      ) : null}
      {inYear.length > 0 && byMonth.map((ms, m) => (
        (ms.length > 0 || full) && (
          <div>
            <div class="month">{monthName(m)}{full && <button class="lnk" style="padding:0" onClick={() => setAdding(`${year}-${pad(m + 1)}-01`)}>+ Add</button>}</div>
            {ms.map((p) => <EventRow p={p} past={(p.end || p.start) < t} settings={settings} />)}
          </div>
        )
      ))}
      {undated.length > 0 && (<><div class="month">No date yet</div>{undated.map((p) => <EventRow p={p} settings={settings} />)}</>)}
      {full && <button class="fab" aria-label="New event" onClick={() => setAdding(`${year}-01-01`)}><Icon n="plus" /></button>}
      {adding && <NewProgramme start={adding} onClose={() => setAdding(null)} />}
      {copying && <CopyYear progs={progs} to={year} onClose={() => setCopying(false)} />}
    </div>
  );
}

function EventRow({ p, past, settings }) {
  const d = p.start ? +p.start.slice(8, 10) : '';
  return (
    <button class="card tap" style={'margin-top:8px;' + (past ? 'opacity:.7' : '')} onClick={() => go('programmes/' + p.id)}>
      <div class="row">
        <span class="datebox"><b>{d || '?'}</b><span>{p.start ? monthName(+p.start.slice(5, 7) - 1).slice(0, 3) : ''}</span></span>
        <span class="grow"><span class="b6">{p.name || 'Untitled'}</span>
          <div class="small mute">{[typeName(settings, p.typeId), p.format, p.end && p.end !== p.start ? range(p) : ''].filter(Boolean).join(' · ')}</div>
          {p.theme && <div class="small" style="font-style:italic">{p.theme}</div>}</span>
        <YearBadge s={p.status} />
      </div>
    </button>
  );
}

function CopyYear({ progs, to, onClose }) {
  const { settings } = useApp();
  const years = [...new Set(progs.map((p) => p.year).filter((y) => y && y !== to))].sort().reverse();
  const [from, setFrom] = useState(years[0] || '');
  const [busy, setBusy] = useState(false);
  const [privs] = useGroup('private');
  /* an event is already in the target year if one there has the same name (after the year is swapped) and type: copying twice never doubles the plan */
  const newName = (p) => p.name.replace(String(from), String(to));
  const already = (p) => progs.some((x) => (x.year || (x.start ? +x.start.slice(0, 4) : 0)) === +to && lower(x.name) === lower(newName(p)) && (x.typeId || '') === (p.typeId || ''));
  const all = progs.filter((p) => p.year === +from);
  const src = all.filter((p) => !already(p));
  const go2 = async () => {
    setBusy(true);
    for (const p of src) {
      const shift = p.start ? daysBetween(p.start, String(to) + p.start.slice(4)) : 0;
      await duplicateProgramme(settings, p, privs.find((x) => x._path === P.priv(p.id)), alignWeekday(p.start, shift), { name: p.name.replace(String(from), String(to)), year: +to });
    }
    setBusy(false); toast(plural(src.length, 'event') + ' copied into ' + to + ' as ideas'); onClose();
  };
  return (
    <Sheet title={'Copy a past year into ' + to} onClose={onClose}>
      {!years.length ? <p class="mute">There's no other year to copy from yet.</p> : (<>
        <Select label="Copy from" value={from} onSave={setFrom} options={years.map((y) => [String(y), String(y)])} />
        {all.length > src.length && <div class="note">{plural(all.length - src.length, 'event')} from {from} {all.length - src.length === 1 ? 'is' : 'are'} already in {to} and will be skipped.</div>}
        <p class="small">{plural(src.length, 'event')} will be copied as <b>ideas</b>, on the same weekday a year later, with fresh checklists. Adjust dates and themes, then approve them.</p>
        <button class="btn pri block" disabled={busy || !src.length} onClick={go2}>{busy ? 'Copying…' : 'Copy ' + plural(src.length, 'event')}</button>
      </>)}
    </Sheet>
  );
}

/** Shift by whole years but land on the same weekday (a Saturday event stays a Saturday). */
function alignWeekday(start, shift) {
  if (!start) return 0;
  const a = new Date(start + 'T00:00'), b = new Date(a);
  b.setDate(b.getDate() + shift);
  let diff = a.getDay() - b.getDay();
  if (diff > 3) diff -= 7;
  if (diff < -3) diff += 7;
  return shift + diff;
}
