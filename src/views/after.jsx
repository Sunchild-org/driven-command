import { useState } from 'preact/hooks';
import { useApp, Icon, Text, Select, Toggle, Seg, Empty, Sec, Confirm, toast, arr } from '../ui.jsx';
import { useDoc, useLinkedPrayer } from '../lib/hooks.js';
import { P, savePriv, saveFin, saveProg, checkpoint } from '../lib/model.js';
import { patchDoc } from '../lib/db.js';
import { firstName, uid, today, num, sum, money, range, fmtDate, fmtShort, diffMin, variance, span, hm, openWA, appUrl, fillTpl, download, slug, plural, teamLead } from '../lib/util.js';
import { teamName } from './tasks.jsx';
import { typeName } from './programmes.jsx';
import { dayLogTiming, planFor, isMulti } from '../lib/plan.js';
import { parseAmounts } from '../lib/paste.js';

/* ---------------- review ---------------- */
export function Review({ prog, priv, notes, tasks, readOnly }) {
  const timing = dayLogTiming(priv);
  const { settings } = useApp();
  /* a review keeps the scale it was rated on, even if the scale is changed later */
  const max = priv && priv.review && priv.review.ratingMax ? priv.review.ratingMax : (priv && priv.review && Object.values(priv.review.ratings || {}).some(Boolean) ? 5 : settings.ratingMax || 5);
  const rv = priv.review || {};
  const s = (k) => (v) => savePriv(prog.id, { ['review.' + k]: v });
  const involved = settings.teams.filter((t) => tasks.some((x) => x.teamId === t.id));
  const noteFor = (id) => notes.find((n) => n.id === id || n.teamId === id);
  const missing = involved.filter((t) => !noteFor(t.id));
  const ratings = rv.ratings || {};
  const ask = (t) => {
    const lead = teamLead(t), ph = lead && lead.phone;
    if (!ph) { toast('No WhatsApp number for anyone in ' + t.name + '.', true); return; }
    const tpl = (settings.templates || []).find((x) => x.name === 'Team note request');
    openWA(ph, fillTpl(tpl ? tpl.text : 'Hi {name}, please add your team note for {event}: {link}', { name: firstName(lead.name), event: prog.name, link: appUrl() + '#/programmes/' + prog.id }));
  };
  const markDone = (v) => { s('done')(v); if (v && prog.status !== 'reviewed') saveProg(prog.id, { status: 'reviewed' }); };
  return (
    <div>
      <Sec title="Team notes" count={notes.length + ' of ' + Math.max(involved.length, notes.length)} />
      <p class="small mute" style="margin-top:-4px">Each team lead answers three questions in their own view. Their notes feed your review and the Library.</p>
      {notes.map((n) => (
        <div class="card">
          <b>{n.teamName || teamName(settings, n.teamId)}</b><span class="mute small"> · {n.by}</span>
          {n.worked && <p class="small"><b>Worked:</b> {n.worked}</p>}
          {n.broke && <p class="small"><b>Broke:</b> {n.broke}</p>}
          {n.change && <p class="small"><b>Change:</b> {n.change}</p>}
        </div>
      ))}
      {!readOnly && missing.length > 0 && (
        <div class="list" style="margin-top:10px">
          {missing.map((t) => (
            <div class="li static"><span class="grow"><span class="t">{t.name}</span><div class="s">No note yet</div></span>
              <button class="btn sm wa" onClick={() => ask(t)}><Icon n="wa" />Ask</button></div>
          ))}
        </div>
      )}
      <Sec title="Overall review" />
      {readOnly ? (
        <div class="card">
          {rv.summary && <p>{rv.summary}</p>}
          {rv.keep && <p class="small"><b>Keep doing:</b> {rv.keep}</p>}
          {rv.change && <p class="small"><b>Change:</b> {rv.change}</p>}
          {!rv.summary && !rv.keep && <p class="mute">Not written yet.</p>}
        </div>
      ) : (<>
        {timing && <div class="note"><b>From the Day log:</b> {timing.text}.{timing.worst > 10 ? ' The latest session started ' + timing.worst + ' min late.' : ''} The Report uses these real times. Use the boxes below only if the log is missing.</div>}
        <div class="g2">
          <Select label="Started on time?" value={rv.start} onSave={s('start')} options={[['', 'Choose'], 'Yes', 'No']} />
          <Select label="Ended on time?" value={rv.end} onSave={s('end')} options={[['', 'Choose'], 'Yes', 'No']} />
        </div>
        {(rv.start === 'No' || rv.end === 'No') && <Text label="By how long, and why?" multiline value={rv.late} onSave={s('late')} />}
        <h3>Ratings (1 to {max})</h3>
        <div class="card" style="padding:4px 14px">
          {settings.reviewAreas.map((a) => (
            <div class="rating">
              <span class="name">{a.name}</span>
              <span class="scores">{Array.from({ length: max }, (_, i) => i + 1).map((n) => (
                <button class={'chip' + (+ratings[a.id] === n ? ' on' : '')} onClick={() => { if (!rv.ratingMax) s('ratingMax')(max); s('ratings.' + a.id)(+ratings[a.id] === n ? 0 : n); }} aria-label={a.name + ' ' + n}>{n}</button>
              ))}</span>
            </div>
          ))}
        </div>
        <Text label="Summary: how did it go?" multiline value={rv.summary} onSave={s('summary')} />
        <Text label="Keep doing" multiline value={rv.keep} onSave={s('keep')} hint="One point per line. These go to the Library." />
        <Text label="Change next time" multiline value={rv.change} onSave={s('change')} hint="One point per line. These go to the Library." />
        <Text label="Volunteer workload: fair? anyone overloaded?" multiline value={rv.workload} onSave={s('workload')} />
        <Text label="Key points from attendee feedback" multiline value={rv.feedback} onSave={s('feedback')} />
        <Text label="Updates for the checklist template" multiline value={rv.tpl} onSave={s('tpl')} />
        <div class="g2">
          <Text label="Review by" value={rv.by} onSave={s('by')} />
          <Text label="Shared with leadership on" type="date" value={rv.shared} onSave={s('shared')} />
        </div>
        <p class="small mute">The issues log (in During) holds causes, fixes and owners.</p>
        <Toggle label="Review complete" hint="Marks the event Reviewed in the year plan." on={!!rv.done} onChange={markDone} />
      </>)}
    </div>
  );
}

/** Director-side note for their team. */
export function TeamNoteForm({ prog, teamId }) {
  const { settings, name } = useApp();
  const [n] = useDoc(P.note(prog.id, teamId));
  const team = settings.teams.find((t) => t.id === teamId);
  const s = (k) => (v) => patchDoc(P.note(prog.id, teamId), { teamId, teamName: team ? team.name : '', by: name, at: Date.now(), [k]: v });
  const v = n || {};
  return (
    <div class="card">
      <b>{team ? team.name : 'Your team'}: post-event note</b>
      <p class="small mute">Three quick answers. Operations and the Setman read them, and they go into the event's report.</p>
      <Text label="What worked" multiline value={v.worked} onSave={s('worked')} />
      <Text label="What broke" multiline value={v.broke} onSave={s('broke')} />
      <Text label="What to change next time" multiline value={v.change} onSave={s('change')} />
      {n && <p class="tiny mute">Saved. You can edit it any time.</p>}
    </div>
  );
}

/* ---------------- finance (owner's private cross-check) ---------------- */
export const finTotals = (f) => {
  f = f || {};
  const inflow = sum((f.inflow || []).map((x) => num(x.amount)));
  const paid = sum((f.payments || []).map((x) => num(x.amount)));
  const charges = sum((f.charges || []).map((x) => num(x.amount)));
  const refunds = sum(Object.values(f.teamSpend || {}).map((t) => num(t.returned)));
  const opening = num(f.opening), interest = num(f.interest);
  const inn = inflow + interest + refunds, out = paid + charges;
  const planned = sum((f.budget || []).map((x) => num(x.planned)));
  return { inflow, paid, charges, refunds, opening, interest, inn, out, close: opening + inn - out, planned, has: !!((f.inflow || []).length || (f.payments || []).length || (f.budget || []).length || opening) };
};

export const teamFunds = (f, teamId) => {
  const t = (f.teamSpend || {})[teamId] || {};
  const rec = sum((f.payments || []).filter((p) => p.teamId === teamId).map((p) => num(p.amount)));
  const spent = sum((t.items || []).map((i) => num(i.amount)));
  const returned = num(t.returned);
  const bal = rec - spent - returned;
  let st = '';
  if (rec || spent) st = !(t.items || []).length ? 'No spending report' : spent > rec ? 'Overspent' : Math.abs(bal) < 0.005 ? 'Settled' : 'Unspent balance';
  return { rec, spent, returned, bal, st, items: t.items || [] };
};

export function Finance({ prog }) {
  const { settings } = useApp();
  const [f0, ok, sure] = useDoc(P.fin(prog.id));
  const [tab, setTab] = useState('sum');
  if (!ok || (!f0 && !sure)) return <Empty title="Getting the figures…">They are not on this phone yet. This needs a connection the first time.</Empty>;
  const f = f0 || {};
  const cur = settings.currency || '₦';
  const M = (n) => money(n, cur);
  const T = finTotals(f);
  const save = (k, v) => saveFin(prog.id, { [k]: v });
  const teamOpts = [['', 'Not tied to a team'], ...settings.teams.map((t) => [t.id, t.name])];
  const usedTeams = settings.teams.filter((t) => (f.payments || []).some((p) => p.teamId === t.id) || (f.teamSpend || {})[t.id] || (f.budget || []).some((b) => b.teamId === t.id));
  return (
    <div>
      <div class="note">Only you and co-owners see this. Finance keeps the official records; this is your cross-check.</div>
      <Seg value={tab} onChange={setTab} options={[['sum', 'Summary'], ['budget', 'Budget'], ['in', 'In'], ['out', 'Out'], ['teams', 'Teams'], ['check', 'Check']]} />
      {tab === 'sum' && (<>
        <div class="stats">
          <div class="stat"><b>{M(T.inn)}</b><span>Money in</span></div>
          <div class="stat"><b>{M(T.out)}</b><span>Money out</span></div>
          <div class={'stat' + (T.close < 0 ? ' bad' : '')}><b>{M(T.close)}</b><span>Closing balance</span></div>
          <div class={'stat' + (T.planned && T.out > T.planned ? ' bad' : '')}><b>{T.planned ? Math.round((100 * T.out) / T.planned) + '%' : '-'}</b><span>Of budget used</span></div>
        </div>
        <PlanVsActual f={f} settings={settings} M={M} />
        <div class="g2" style="margin-top:14px">
          <Text label={'Opening balance (' + cur + ')'} inputMode="decimal" value={f.opening} onSave={(v) => save('opening', v)} />
          <Text label={'Interest earned (' + cur + ')'} inputMode="decimal" value={f.interest} onSave={(v) => save('interest', v)} />
        </div>
        <Text label="Notes" multiline value={f.note} onSave={(v) => save('note', v)} />
      </>)}
      {tab === 'budget' && <Rows title="Planned budget" items={f.budget || []} onChange={(v) => save('budget', v)} M={M}
        fields={[['item', 'Item', 'text'], ['teamId', 'Team', teamOpts], ['planned', 'Planned (' + cur + ')', 'amt']]} amountKey="planned" blank={{ item: '', teamId: '', planned: '' }} />}
      {tab === 'in' && <Rows title="Contributions and registrations" items={f.inflow || []} onChange={(v) => save('inflow', v)} M={M}
        fields={[['from', 'From', 'text'], ['type', 'Type', ['Individual', 'Organisation', 'Registration', 'Other']], ['date', 'Date', 'date'], ['amount', 'Amount (' + cur + ')', 'amt']]} amountKey="amount" blank={{ from: '', type: 'Individual', date: today(), amount: '' }} paste />}
      {tab === 'out' && (<>
        <Rows title="Payments" items={f.payments || []} onChange={(v) => save('payments', v)} M={M}
          fields={[['to', 'Paid to or for', 'text'], ['teamId', 'Released to team', teamOpts], ['category', 'Category', 'text'], ['date', 'Date', 'date'], ['amount', 'Amount (' + cur + ')', 'amt']]} amountKey="amount" blank={{ to: '', teamId: '', category: '', date: today(), amount: '' }} />
        <Rows title="Bank charges and deductions" items={f.charges || []} onChange={(v) => save('charges', v)} M={M}
          fields={[['item', 'Charge', 'text'], ['amount', 'Amount (' + cur + ')', 'amt']]} amountKey="amount" blank={{ item: '', amount: '' }} />
      </>)}
      {tab === 'teams' && (<>
        <p class="small mute">Money released to a team (from Payments) against what they report spending, and what they returned.</p>
        {!usedTeams.length && <Empty title="No team funds yet">Release money to a team under Out, and it appears here.</Empty>}
        {usedTeams.map((t) => {
          const tf = teamFunds(f, t.id);
          const ts = (f.teamSpend || {})[t.id] || {};
          const setTS = (v) => save('teamSpend', { ...(f.teamSpend || {}), [t.id]: { ...ts, ...v } });
          return (
            <details class="card">
              <summary class="row" style="cursor:pointer;list-style:none">
                <span class="grow"><b>{t.name}</b><div class="small mute">Received {M(tf.rec)} · spent {M(tf.spent)} · returned {M(tf.returned)}</div></span>
                {tf.st && <span class={'badge ' + (tf.st === 'Settled' ? 'good' : tf.st === 'Unspent balance' ? 'warn' : 'bad')}>{tf.st}</span>}
              </summary>
              <div style="margin-top:10px">
                <Rows title="Spending report" items={ts.items || []} onChange={(v) => setTS({ items: v })} M={M} fields={[['item', 'Item', 'text'], ['amount', 'Amount (' + cur + ')', 'amt']]} amountKey="amount" blank={{ item: '', amount: '' }} compact />
                <Text label={'Returned to Finance (' + cur + ')'} inputMode="decimal" value={ts.returned} onSave={(v) => setTS({ returned: v })} />
                <p class="small"><b>Balance still with the team: {M(tf.bal)}</b></p>
              </div>
            </details>
          );
        })}
      </>)}
      {tab === 'check' && <Reconcile f={f} T={T} M={M} cur={cur} save={save} />}
    </div>
  );
}

function PlanVsActual({ f, settings, M }) {
  const keys = new Map();
  (f.budget || []).forEach((b) => { const k = b.teamId || 'other:' + (b.item || ''); const r = keys.get(k) || { name: b.teamId ? teamName(settings, b.teamId) : b.item || 'Other', plan: 0, act: 0 }; r.plan += num(b.planned); keys.set(k, r); });
  (f.payments || []).forEach((p) => { const k = p.teamId || 'other:' + (p.category || p.to || ''); const r = keys.get(k) || keys.get('other:' + (p.category || '')) || { name: p.teamId ? teamName(settings, p.teamId) : p.category || p.to || 'Other', plan: 0, act: 0 }; r.act += num(p.amount); keys.set(k, r); });
  const rows = [...keys.values()].filter((r) => r.plan || r.act).sort((a, b) => b.plan + b.act - (a.plan + a.act));
  if (!rows.length) return <Empty title="No budget or payments yet">Add a planned budget, then payments, to see planned against actual.</Empty>;
  const max = Math.max(...rows.map((r) => Math.max(r.plan, r.act)));
  return (
    <div class="card">
      <b>Planned against actual</b>
      {rows.map((r) => (
        <div style="margin-top:10px">
          <div class="row small"><span class="grow">{r.name}</span><span class={r.plan && r.act > r.plan ? 'b6' : ''} style={r.plan && r.act > r.plan ? 'color:var(--bad)' : ''}>{M(r.act)}</span><span class="mute"> / {r.plan ? M(r.plan) : 'no budget'}</span></div>
          <div style="position:relative;height:10px;background:var(--soft);border-radius:6px;margin-top:4px;overflow:hidden">
            <i style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: (100 * r.plan) / max + '%', background: 'var(--line)' }} />
            <i style={{ position: 'absolute', left: 0, top: 3, height: 4, width: (100 * r.act) / max + '%', background: r.plan && r.act > r.plan ? 'var(--bad)' : 'var(--gold)', borderRadius: 3 }} />
          </div>
        </div>
      ))}
      <p class="tiny mute" style="margin-top:8px">Grey bar: planned. Line: actual.</p>
    </div>
  );
}

function Reconcile({ f, T, M, cur, save }) {
  const r = f.recon || {};
  const s = (k) => (v) => save('recon', { ...r, [k]: v });
  const row = (label, mine, theirs) => {
    const has = theirs !== '' && theirs != null;
    const d = has ? mine - num(theirs) : null;
    return (
      <tr><td>{label}</td><td class="n">{M(mine)}</td><td class="n">{has ? M(num(theirs)) : '-'}</td>
        <td class="n" style={d ? 'color:var(--bad);font-weight:600' : d === 0 ? 'color:var(--good)' : ''}>{d == null ? '' : d === 0 ? 'Match' : M(d)}</td></tr>
    );
  };
  return (
    <div>
      <p class="small mute">Enter the figures from Finance's report and see where your records differ.</p>
      <div class="g3">
        <Text label={'Finance: in (' + cur + ')'} inputMode="decimal" value={r.in} onSave={s('in')} />
        <Text label={'Finance: out (' + cur + ')'} inputMode="decimal" value={r.out} onSave={s('out')} />
        <Text label={'Finance: balance (' + cur + ')'} inputMode="decimal" value={r.bal} onSave={s('bal')} />
      </div>
      <div class="tw"><table>
        <thead><tr><th>Figure</th><th class="n">Mine</th><th class="n">Finance</th><th class="n">Gap</th></tr></thead>
        <tbody>{row('Money in', T.inn, r.in)}{row('Money out', T.out, r.out)}{row('Closing balance', T.close, r.bal)}</tbody>
      </table></div>
      <Text label="Gaps found and what explains them" multiline value={r.note} onSave={s('note')} />
    </div>
  );
}

/** Editable list of rows with an amount column, phone-friendly. */
function Rows({ title, items, onChange, fields, amountKey, blank, M, paste, compact }) {
  const [bulk, setBulk] = useState(false);
  const [txt, setTxt] = useState('');
  const total = sum(items.map((x) => num(x[amountKey])));
  const add = () => onChange([...items, { id: uid(), ...blank }]);
  const doBulk = () => {
    const { rows, unread } = parseAmounts(txt);
    if (rows.length) onChange([...items, ...rows.map((r) => ({ id: uid(), ...blank, [fields[0][0]]: r.name, [amountKey]: r.amount }))]);
    setTxt(unread.join('\n')); // lines that could not be read stay in the box
    setBulk(unread.length > 0);
    toast(plural(rows.length, 'row') + ' added' + (unread.length ? '. ' + plural(unread.length, 'line') + ' left in the box: write a name and one amount.' : ''), unread.length > 0);
  };
  return (
    <div style={compact ? '' : 'margin-top:16px'}>
      <div class="row"><b class="grow">{title}</b><span class="b6">{M(total)}</span></div>
      {items.map((x, i) => (
        <div class="card flat" style="padding:10px 12px;margin-top:8px">
          <div class={fields.length > 2 ? 'g2' : 'row'} style={fields.length > 2 ? '' : 'align-items:flex-end'}>
            {fields.map(([k, l, t]) => Array.isArray(t)
              ? <Select label={l} value={x[k]} onSave={(v) => onChange(arr.set(items, i, { [k]: v }))} options={t} />
              : <Text label={l} type={t === 'date' ? 'date' : 'text'} inputMode={t === 'amt' ? 'decimal' : undefined} className={t === 'amt' ? 'amt' : ''} value={x[k]} onSave={(v) => onChange(arr.set(items, i, { [k]: v }))} />)}
          </div>
          <Confirm className="btn sm ghost dng" onYes={() => onChange(arr.del(items, i))}>Remove</Confirm>
        </div>
      ))}
      <div class="btns"><button class="btn sm" onClick={add}>+ Add row</button>{paste && <button class="btn sm" onClick={() => setBulk(!bulk)}>Paste many</button>}</div>
      {bulk && (
        <div>
          <p class="small mute">One per line: a name and an amount, e.g. <b>Bro. Femi 5000</b>.</p>
          <textarea rows="5" value={txt} onInput={(e) => setTxt(e.target.value)} />
          <button class="btn pri sm" style="margin-top:6px" onClick={doBulk}>Add these rows</button>
        </div>
      )}
    </div>
  );
}

/* ---------------- report ---------------- */
export function Report({ prog, priv, tasks, notes, readOnly }) {
  const timing = dayLogTiming(priv);
  const { settings, full } = useApp();
  const withPrayer = useLinkedPrayer(prog);
  const runOrder = isMulti(prog) ? prog.runOrder || [] : planFor(withPrayer, null, prog.start).items;
  const [fin] = useDoc(full ? P.fin(prog.id) : null);
  const [withFin, setWithFin] = useState(false);
  const cur = settings.currency || '₦';
  const M = (n) => money(n, cur);
  const cp = checkpoint(prog, priv);
  const att = (priv.attendance || []).filter((a) => num(a.total));
  const rv = priv.review || {};
  const done = tasks.filter((t) => t.status === 'done').length;
  const sessions = (priv.days || []).flatMap((d) => d.sessions.map((s) => ({ ...s, day: d.label, date: d.date })));
  const lateStarts = sessions.filter((s) => !s.skip && (diffMin(s.ps, s.as) || 0) > 5); // the same 5 minutes as "Started on time"
  const ran = sessions.filter((s) => !s.skip && s.as), skippedN = sessions.filter((s) => s.skip).length;
  const assumedN = ran.filter((s) => s.est).length;
  const ratings = settings.reviewAreas.filter((a) => +(rv.ratings || {})[a.id]);
  const T = finTotals(fin);
  const issues = (priv.issues || []).filter((x) => x.issue);
  const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
  const dl = () => {
    const el = document.getElementById('report-doc');
    const css = [...document.styleSheets].map((ss) => { try { return [...ss.cssRules].map((r) => r.cssText).join('\n'); } catch (e) { return ''; } }).join('\n');
    download(slug(prog.name) + '-report.html', 'text/html', `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${prog.name} report</title><link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet"><style>${css} body{padding:20px} main{padding:0}</style></head><body><main>${el.outerHTML}</main></body></html>`);
  };
  const share = () => {
    const t = `${prog.name} (${range(prog)})\n` + (att.length ? `Attendance: up to ${Math.max(...att.map((a) => num(a.total)))}\n` : '') + `Tasks: ${done} of ${tasks.length} done\n` + (rv.summary ? '\n' + rv.summary + '\n' : '') + (lines(rv.keep).length ? '\nKeep doing:\n' + lines(rv.keep).map((x) => '• ' + x).join('\n') : '') + (lines(rv.change).length ? '\n\nChange:\n' + lines(rv.change).map((x) => '• ' + x).join('\n') : '');
    window.open('https://wa.me/?text=' + encodeURIComponent(t), '_blank', 'noopener');
  };
  return (
    <div>
      <div class="btns noprint">
        <button class="btn pri" onClick={() => window.print()}><Icon n="print" />Print or save PDF</button>
        <button class="btn" onClick={dl}><Icon n="download" />Download</button>
        <button class="btn wa" onClick={share}><Icon n="wa" />Share summary</button>
      </div>
      {full && <div class="noprint"><Toggle label="Include finance" hint="Leave off when sharing beyond Operations." on={withFin} onChange={setWithFin} /></div>}
      <div class="sheet-doc" id="report-doc">
        <div class="r-head">
          <div class="r-org">{settings.org} · Operations report</div>
          <h1>{prog.name}</h1>
          <div class="mute">{range(prog)} · {typeName(settings, prog.typeId)} · {prog.format}{prog.theme ? ' · ' + prog.theme : ''}</div>
        </div>
        <div class="r-sec">
          <h2>At a glance</h2>
          <div class="stats">
            <div class="stat"><b>{att.length ? Math.max(...att.map((a) => num(a.total))) : '-'}</b><span>Highest attendance{prog.expected ? ' (expected ' + prog.expected + ')' : ''}</span></div>
            <div class="stat"><b>{done}/{tasks.length}</b><span>Tasks done</span></div>
            <div class="stat"><b>{cp ? cp.pc + '%' : '-'}</b><span>Checklist complete</span></div>
            <div class="stat"><b>{timing && timing.startOk != null ? (timing.startOk ? 'Yes' : 'No') : rv.start ? (rv.start === 'Yes' ? 'Yes' : 'No') : '-'}</b><span>Started on time{timing && timing.text ? ' · ' + timing.text : ''}</span></div>
          </div>
          {prog.objective && <p><b>Objective:</b> {prog.objective}</p>}
          {rv.summary && <p>{rv.summary}</p>}
        </div>
        {runOrder.length > 0 && (
          <div class="r-sec"><h2>Run order</h2>
            <table><tbody>{runOrder.map((r) => <tr><td class="nowrap" style="width:80px">{hm(r.time)}</td><td>{r.item}</td><td class="mute">{r.who}</td></tr>)}</tbody></table></div>
        )}
        {att.length > 0 && (
          <div class="r-sec"><h2>Attendance</h2>
            <table><thead><tr><th>Day or session</th><th>Date</th><th class="n">Present</th><th class="n">Peak</th><th>Source</th></tr></thead>
              <tbody>{att.map((a) => <tr><td>{a.label}</td><td>{fmtShort(a.date)}</td><td class="n">{a.total}</td><td class="n">{a.peak || '-'}</td><td class="mute">{a.source}</td></tr>)}</tbody></table></div>
        )}
        {sessions.some((s) => s.as || s.ae) && (
          <div class="r-sec"><h2>Timekeeping</h2>
            <p>{lateStarts.length ? `${lateStarts.length} of ${plural(ran.length, 'session')} started more than 5 minutes late.` : ran.length === 1 ? 'The session started on time.' : `All ${ran.length} sessions started within 5 minutes of the plan.`}{assumedN ? ` ${plural(assumedN, 'start time')} ${assumedN === 1 ? 'was' : 'were'} not recorded, so the plan is used.` : ''}{skippedN ? ` ${plural(skippedN, 'planned session')} did not run.` : ''}</p>
            <table><thead><tr><th>Session</th><th>Planned</th><th>Actual</th><th>Start</th><th>End</th></tr></thead>
              <tbody>{sessions.map((s) => <tr><td>{s.title || s.day}<div class="tiny mute">{s.day}</div></td><td>{span(s.ps, s.pe)}</td><td>{s.skip ? 'Skipped' : span(s.as, s.ae)}</td><td>{s.skip ? '' : variance(diffMin(s.ps, s.as))}</td><td>{s.skip ? '' : variance(diffMin(s.pe, s.ae))}</td></tr>)}</tbody></table></div>
        )}
        {tasks.length > 0 && (
          <div class="r-sec"><h2>Teams and tasks</h2>
            <table><thead><tr><th>Team</th><th class="n">Tasks</th><th class="n">Done</th></tr></thead>
              <tbody>{[...new Set(tasks.map((t) => t.teamId))].map((id) => { const ts = tasks.filter((t) => t.teamId === id); return <tr><td>{teamName(settings, id) || 'No team'}</td><td class="n">{ts.length}</td><td class="n">{ts.filter((t) => t.status === 'done').length}</td></tr>; })}</tbody></table></div>
        )}
        {ratings.length > 0 && (
          <div class="r-sec"><h2>Ratings</h2>
            <table><tbody>{ratings.map((a) => <tr><td>{a.name}</td><td class="n">{rv.ratings[a.id]} / {rv.ratingMax || 5}</td></tr>)}</tbody></table></div>
        )}
        {(lines(rv.keep).length > 0 || lines(rv.change).length > 0) && (
          <div class="r-sec"><h2>Lessons</h2>
            {lines(rv.keep).length > 0 && <><h3>Keep doing</h3><ul>{lines(rv.keep).map((x) => <li>{x}</li>)}</ul></>}
            {lines(rv.change).length > 0 && <><h3>Change</h3><ul>{lines(rv.change).map((x) => <li>{x}</li>)}</ul></>}
          </div>
        )}
        {issues.length > 0 && (
          <div class="r-sec"><h2>Issues and fixes</h2>
            <table><thead><tr><th>Issue</th><th>Fix</th><th>Owner</th><th>Status</th></tr></thead>
              <tbody>{issues.map((x) => <tr><td>{x.issue}{x.cause && <div class="tiny mute">{x.cause}</div>}</td><td>{x.fix}</td><td>{x.owner}</td><td>{x.done ? 'Fixed' : 'Open'}</td></tr>)}</tbody></table></div>
        )}
        {notes.length > 0 && (
          <div class="r-sec"><h2>Team notes</h2>
            {notes.map((n) => <div style="margin-bottom:10px"><b>{n.teamName}</b>{n.worked && <div class="small">Worked: {n.worked}</div>}{n.broke && <div class="small">Broke: {n.broke}</div>}{n.change && <div class="small">Change: {n.change}</div>}</div>)}</div>
        )}
        {withFin && full && T.has && (
          <div class="r-sec"><h2>Finance (operations cross-check)</h2>
            <table><tbody>
              <tr><td>Opening balance</td><td class="n">{M(T.opening)}</td></tr>
              <tr><td>Contributions and registrations</td><td class="n">{M(T.inflow)}</td></tr>
              {T.refunds ? <tr><td>Returned by teams</td><td class="n">{M(T.refunds)}</td></tr> : null}
              {T.interest ? <tr><td>Interest</td><td class="n">{M(T.interest)}</td></tr> : null}
              <tr><td>Payments</td><td class="n">({M(T.paid)})</td></tr>
              {T.charges ? <tr><td>Bank charges</td><td class="n">({M(T.charges)})</td></tr> : null}
              <tr class="tot"><td>Closing balance</td><td class="n">{M(T.close)}</td></tr>
              {T.planned ? <tr><td>Budget planned</td><td class="n">{M(T.planned)}</td></tr> : null}
            </tbody></table></div>
        )}
        <div class="r-sec small mute" style="border-top:1px solid var(--line);padding-top:10px">Prepared by {rv.by || 'Operations'}{rv.shared ? ' · shared ' + fmtDate(rv.shared) : ''} · Generated {fmtDate(today())}</div>
      </div>
    </div>
  );
}
