import { useState } from 'preact/hooks';
import { useApp, Icon, Empty, Seg } from '../ui.jsx';
import { useCol, useOpenTasks } from '../lib/hooks.js';
import { taskContact } from '../lib/model.js';
import { today, addDays, lower, plural } from '../lib/util.js';
import { TaskList, TaskSheet, taskSort, teamName, sendBundle, notSeen } from './tasks.jsx';

const DONE_DAYS = 90;
const isFlagged = (t) => !!(t.flag && t.flag.open);
const isLate = (t, d) => !!(t.deadline && t.deadline < d && t.status !== 'done');

/**
 * Every task in one place, for the owner, co-owner and Setman (read only).
 * Open tasks always; finished ones from the last 90 days when "Done" is chosen.
 */
export function AllTasks() {
  const { settings, members, full, email } = useApp();
  const unseen = (x) => notSeen(x, email, members);
  const [open, ok] = useOpenTasks();
  const [filter, setFilter] = useState('open');
  const [by, setBy] = useState('person');
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState(null);
  const t = today();
  const cut = Math.floor((Date.now() - DONE_DAYS * 864e5) / 864e5) * 864e5; // steady for the day, so the query is not re-sent
  const [recent] = useCol(filter === 'done' ? 'tasks' : null, [['updatedAt', '>=', cut]]);
  const [progs] = useCol(full ? 'programmes' : null, [['start', '>=', addDays(t, -60)]]);

  const counts = {
    open: open.length,
    needs: open.filter((x) => isFlagged(x) || isLate(x, t)).length,
    unseen: open.filter(unseen).length
  };
  const pool = filter === 'done' ? recent.filter((x) => x.status === 'done').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    : filter === 'needs' ? open.filter((x) => isFlagged(x) || isLate(x, t))
    : filter === 'unseen' ? open.filter(unseen)
    : open;
  const term = lower(q.trim());
  const text = (x) => lower([x.title, x.assigneeName, teamName(settings, x.teamId), x.programmeName].join(' '));
  const list = (term ? pool.filter((x) => text(x).includes(term)) : pool).slice().sort(filter === 'done' ? () => 0 : taskSort);

  const label = (x) => by === 'team' ? teamName(settings, x.teamId) || 'No team'
    : by === 'event' ? x.programmeName || 'Not tied to an event'
    : x.assigneeName || (x.teamId ? teamName(settings, x.teamId) + ' team' : 'Nobody yet');
  const groups = {};
  list.forEach((x) => { const k = label(x); (groups[k] = groups[k] || []).push(x); });
  const last = ['No team', 'Not tied to an event', 'Nobody yet'];
  const dateOf = (ts) => ts.reduce((m, x) => (x.programmeDate && x.programmeDate < m ? x.programmeDate : m), '9999');
  const keys = Object.keys(groups).sort((a, b) => (last.includes(a) - last.includes(b))
    || (by === 'event' ? dateOf(groups[a]).localeCompare(dateOf(groups[b])) : 0) || a.localeCompare(b));

  const FILTERS = [['open', 'Open', counts.open], ['needs', 'Needs you', counts.needs], ['unseen', 'Not seen yet', counts.unseen], ['done', 'Done', null]];
  const tap = full ? setSheet : () => {};
  const sheetProgs = (progs || []).filter((p) => !p.end || p.end >= addDays(t, -30)).sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  return (
    <div>
      {!full && <a class="lnk" href="#/more">← More</a>}
      <h1 style={full ? '' : 'margin-top:6px'}>{full ? 'Tasks' : 'All tasks'}</h1>
      <p class="mute" style="margin:0">{full ? 'Every task you have given, in one place.' : 'Every task, read only.'}</p>
      <div class="stats">
        <div class="stat"><b>{counts.open}</b><span>Open</span></div>
        <div class={'stat' + (open.some(isFlagged) ? ' bad' : '')}><b>{open.filter(isFlagged).length}</b><span>Problems flagged</span></div>
        <div class={'stat' + (open.some((x) => isLate(x, t)) ? ' bad' : '')}><b>{open.filter((x) => isLate(x, t)).length}</b><span>Overdue</span></div>
        <div class="stat"><b>{counts.unseen}</b><span>Not seen yet</span></div>
      </div>
      <div class="chips" style="margin-top:12px">
        {FILTERS.map(([k, l, n]) => <button class={'chip' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{l}{n != null ? ' ' + n : ''}</button>)}
      </div>
      <div style="margin:10px 0"><input placeholder="Search a task, person, team or event" value={q} onInput={(e) => setQ(e.target.value)} /></div>
      <Seg value={by} onChange={setBy} options={[['person', 'By person'], ['team', 'By team'], ['event', 'By event']]} />
      {filter === 'done' && <p class="tiny mute" style={'margin:8px 0 0'}>Finished in the last {DONE_DAYS} days, newest first.</p>}
      {!ok && <p class="small mute" style="margin-top:14px">Loading…</p>}
      {ok && !list.length && (
        <div style="margin-top:12px">
          {term ? <Empty title="Nothing matches">Try a different word, or clear the search.</Empty>
            : filter === 'done' ? <Empty title="Nothing finished lately">Tasks marked done in the last {DONE_DAYS} days show here.</Empty>
            : filter === 'needs' ? <Empty title="All clear">No flagged or overdue tasks.</Empty>
            : filter === 'unseen' ? <Empty title="Everyone has seen their tasks">A task shows here until the person opens it.</Empty>
            : <Empty title="No open tasks">{full ? 'Tap + to give someone a task.' : 'Nothing open right now.'}</Empty>}
        </div>
      )}
      {keys.map((k) => {
        const ts = groups[k];
        const openN = ts.filter((x) => x.status !== 'done').length;
        const who = by === 'person' && full && openN ? taskContact(ts[0], settings, members) : null;
        return (
          <div>
            <div class="sec"><h2 style="font-size:1.02rem">{k}</h2><span class="count">{filter === 'done' ? plural(ts.length, 'task') : openN + ' open'}</span>
              {who && <button class="btn sm wa" onClick={() => sendBundle({ name: who.name || k, phone: who.phone }, ts.filter((x) => x.status !== 'done'))}><Icon n="wa" />Send all</button>}<span class="sp" />{/* on the left, clear of the + button */}
            </div>
            <TaskList tasks={ts} showEvent={by !== 'event'} onOpen={tap} track />
          </div>
        );
      })}
      {full && <button class="fab" aria-label="New task" onClick={() => setSheet('new')}><Icon n="plus" /></button>}
      {sheet && <TaskSheet task={sheet === 'new' ? null : [...open, ...recent].find((x) => x.id === sheet.id) || sheet} programmes={sheetProgs} onClose={() => setSheet(null)} />}
    </div>
  );
}
