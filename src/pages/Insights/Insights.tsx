import { monthOf, useMonthKeep } from '../../lib/month';
import { CSSProperties, Fragment, useMemo, useState } from 'react';
import type { FieldDef } from '../../config/schema';
import { useData } from '../../data/store';
import type { Line } from '../../data/types';
import { useUI } from '../../store/ui';
import { breakdown, computeInsights, journey } from '../../lib/insights';
import { money, shortDate } from '../../components/chips/format';
import { useT } from '../../lib/t';
import * as Ic from '../../components/shell/Icons';

// extracted values shown as table columns, when these fields exist in the schema
const COLS = ['platform', 'monthlySales', 'monthlyAdSpend', 'services'];

function Bars({ items, caption }: { items: { label: string; color?: string; count: number }[]; caption: string }) {
  const t = useT();
  const max = Math.max(1, ...items.map(i => i.count));
  if (!items.length) return <p className="muted small">{t('in.none')}</p>;
  return (
    <ul className="hbars" aria-label={caption}>
      {items.map(i => (
        <li key={i.label} title={`${i.label}: ${i.count}`}>
          <span className="hb-l">{i.label}</span>
          <span className="hb-t"><i style={{ width: `${(i.count / max) * 100}%`, background: i.color ?? 'var(--thread)' }} /></span>
          <span className="hb-v mono">{i.count}</span>
        </li>))}
    </ul>
  );
}

const fmtDay = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };

/** One client: where it sits on its pipeline, what happened so far, and what happens next. */
function JourneyCard({ deal }: { deal: Line }) {
  const t = useT();
  const lines = useData(s => s.lines), runs = useData(s => s.runs), transcripts = useData(s => s.transcripts), activity = useData(s => s.activity), schema = useData(s => s.schema);
  const j = useMemo(() => journey(deal, { lines, runs, transcripts, activity, schema }), [deal, lines, runs, transcripts, activity, schema]);
  const today = new Date().toISOString().slice(0, 10);
  const due = (l: Line) => (typeof l.fields.due === 'string' ? l.fields.due : null);
  const cur = j.stages.find(s => s.state === 'current');
  return (
    <article className="jcard">
      <div className="jhead">
        <button className="ltitle" onClick={() => useUI.getState().openDetail(deal.id)}>{deal.title}</button>
        {cur && <span className="jnow"><span className="dot" style={{ background: cur.color }} /> {t('in.j.now')}: <b>{cur.label}</b></span>}
      </div>
      <ol className="jtrack" aria-label={t('in.journey') + ': ' + deal.title}>
        {j.stages.map(s => (
          <li key={s.key} className={'js ' + s.state} style={{ '--sc': s.color } as CSSProperties} aria-current={s.state === 'current' ? 'step' : undefined}>
            <i aria-hidden="true" /><span>{s.label}</span>
          </li>))}
      </ol>
      <div className="jbody">
        <ul className="jevents">
          {j.events.map((e, i) => (
            <li key={i} className={'je ' + e.kind}><span className="mono muted">{fmtDay(e.at)}</span>
              <span>{e.kind === 'call' ? <><b>{t('in.j.call')}</b> · {e.label}</> : e.kind === 'added' ? <b>{t('in.j.added')}</b> : <b>{t('in.j.moved', { stage: e.label })}</b>}</span></li>))}
        </ul>
        <div className="jnext">
          <div><span className="cap">{t('in.j.next')}</span>
            {j.next ? <p><button className="linkbtn" onClick={() => useUI.getState().openDetail(deal.id)}>{j.next.title}</button>
              {due(j.next) && <span className={'mono small' + (due(j.next)! < today ? ' bad' : ' muted')}> · {due(j.next)}{due(j.next)! < today ? ' ' + t('in.j.overdue') : ''}</span>}</p>
              : <p className="muted small">{t('in.j.noNext')}</p>}</div>
          {j.waiting.length > 0 && <div><span className="cap">{t('in.j.waiting')} ({j.waiting.length})</span>
            <ul className="plain">{j.waiting.slice(0, 3).map(a => <li key={a.id}>{a.title}</li>)}</ul></div>}
        </div>
      </div>
    </article>
  );
}

export function Insights() {
  const t = useT();
  const lines = useData(s => s.lines), runs = useData(s => s.runs), transcripts = useData(s => s.transcripts), schema = useData(s => s.schema);
  const { openDetail, setPage } = useUI.getState();
  const [scope, setScope] = useState<'calls' | 'all'>('calls');
  // example calls are left out of every figure (their deals are archived, so they drop out of the client lists too)
  const month = useUI(s => s.month), keep = useMonthKeep();
  const ins = useMemo(() => computeInsights({ lines: keep ? lines.filter(l => keep.has(l.id)) : lines, runs, transcripts: transcripts.filter(x => !x.example && (!month || monthOf(x.date) === month)), schema }, scope), [lines, runs, transcripts, schema, scope, month, keep]);
  const pickable = schema.fields.filter(f => f.appliesTo.includes('deal') && (f.type === 'select' || f.type === 'multiselect') && !f.hidden);
  const [by, setBy] = useState(pickable.find(f => f.key === 'services')?.key ?? pickable[0]?.key ?? '');
  const byField = pickable.find(f => f.key === by);
  const cols = COLS.map(k => schema.fields.find(f => f.key === k)).filter((f): f is FieldDef => !!f);
  const seg = schema.fields.find(f => f.key === schema.metrics.color);
  const sym = t('fmt.currency');
  const show = (f: FieldDef, v: unknown) => {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return '—';
    if (f.type === 'currency' && typeof v === 'number') return money(v, sym);
    return (Array.isArray(v) ? v : [v]).map(x => f.options?.find(o => o.value === x)?.label ?? String(x)).join(', ');
  };
  const k = ins.kpi;

  return (
    <div className="insights">
      <div className="tg-head">
        <div><h1 className="page-h">{t('in.title')}</h1><p className="muted">{t('in.subtitle')}</p></div>
        <div className="tabs" role="tablist">{(['calls', 'all'] as const).map(s => <button key={s} role="tab" aria-selected={scope === s} className={scope === s ? 'on' : ''} onClick={() => setScope(s)}>{t(s === 'calls' ? 'in.scope.calls' : 'in.scope.all')}</button>)}</div>
      </div>

      <div className="ikflow" aria-label={t('in.title')}>
        {([['in.flow.calls', ins.flow.calls], ['in.flow.read', ins.flow.read], ['in.flow.review', ins.flow.review], ['in.flow.loaded', ins.flow.loaded]] as const).map(([l, n], i) => (
          <Fragment key={l}>{i > 0 && <span className="arrow" aria-hidden="true">→</span>}
            <div className="ikstep"><span className="cap">{t(l)}</span><div className="strip-big mono">{n}</div></div></Fragment>))}
      </div>
      {ins.flow.review > 0 && <p className="notice in-review">{t('in.review', { n: String(ins.flow.review) })} <button className="topcreate" onClick={() => setPage('intake')}>{t('in.reviewBtn')}</button></p>}

      {ins.rows.length === 0 ? (
        <div className="empty" role="status"><span className="empty-ic"><Ic.Chat size={28} /></span><p>{t(scope === 'calls' ? 'in.empty' : 'in.emptyAll')}</p>
          {scope === 'calls' && <button className="topcreate" onClick={() => setPage('intake')}>{t('nav.intake')}</button>}</div>
      ) : <>
        <div className="stats in-kpi">
          {([['in.k.clients', String(k.clients)], ['in.k.value', money(k.value, sym)], ['in.k.discovery', k.discovery + '%'], ['in.k.ours', String(k.ours)], ['in.k.theirs', String(k.theirs)], ['in.k.overdue', String(k.overdue)]] as const)
            .map(([l, v]) => <div className="strip-card" key={l}><div className={'strip-big mono' + (l === 'in.k.overdue' && k.overdue ? ' bad' : '')}>{v}</div><div className="cap">{t(l)}</div></div>)}
        </div>

        <h2 className="cap in-h">{t('in.journey')}</h2>
        <div className="jlist">{ins.rows.map(r => <JourneyCard key={r.line.id} deal={r.line} />)}</div>

        <div className="in-grid">
          <section className="pcard"><h2 className="cap">{t('in.byStage')}</h2><Bars items={ins.byStage} caption={t('in.byStage')} /></section>
          <section className="pcard">
            <h2 className="cap"><label>{t('in.breakdown')} <select className="fe-input in-by" value={by} onChange={e => setBy(e.target.value)}>{pickable.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label></h2>
            {byField && <Bars items={breakdown(ins.rows, byField)} caption={byField.label} />}
          </section>
        </div>

        <h2 className="cap in-h">{t('in.table')}</h2>
        <div className="in-tablewrap">
          <table className="in-table">
            <thead><tr>
              <th>{t('in.col.client')}</th><th>{t('in.col.stage')}</th>{seg && <th>{seg.label}</th>}{cols.map(f => <th key={f.key}>{f.label}</th>)}
              <th>{t('in.col.discovery')}</th><th>{t('in.col.actions')}</th><th>{t('in.col.lastCall')}</th><th>{t('in.col.flags')}</th>
            </tr></thead>
            <tbody>{ins.rows.map(r => {
              const pct = r.discovery.total ? Math.round((r.discovery.filled / r.discovery.total) * 100) : 0;
              return (
                <tr key={r.line.id}>
                  <td><button className="ltitle" onClick={() => openDetail(r.line.id)}>{r.line.title || 'Untitled'}</button>{typeof r.line.fields.contactName === 'string' && <div className="muted small">{r.line.fields.contactName}</div>}</td>
                  <td><span className="dot" style={{ background: r.stageColor }} /> {r.stageLabel}</td>
                  {seg && <td>{show(seg, r.line.fields[seg.key])}</td>}
                  {cols.map(f => <td key={f.key} className={f.type === 'currency' ? 'mono' : ''}>{show(f, r.line.fields[f.key])}</td>)}
                  <td title={`${r.discovery.filled} of ${r.discovery.total}`}><span className="mono">{pct}%</span><div className="bar thin"><i style={{ width: `${pct}%`, background: 'var(--green-d)' }} /></div></td>
                  <td className="mono">{r.ours} / {r.theirs}{r.overdue > 0 && <span className="bad"> · {r.overdue}!</span>}</td>
                  <td className="mono">{r.lastCall ? shortDate(r.lastCall) : '—'}</td>
                  <td>{r.flags.length ? <ul className="plain">{r.flags.map(f => <li key={f}>{f}</li>)}</ul> : '—'}</td>
                </tr>);
            })}</tbody>
          </table>
        </div>
      </>}
    </div>
  );
}
