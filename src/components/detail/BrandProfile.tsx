import { useMemo, useState } from 'react';
import type { FieldDef } from '../../config/schema';
import { useData } from '../../data/store';
import type { Line } from '../../data/types';
import { questionFields } from '../../lib/intake/agent';
import { useT } from '../../lib/t';
import { host, isEmpty, money } from '../chips/format';

// the four numbers a BD lead asks about first; shown as tiles when the schema has them
const KPIS = ['monthlySales', 'aov', 'roas', 'monthlyAdSpend'];
// fields that are about the deal process, not the brand: they stay in "All fields"
const NOT_PROFILE = new Set(['summary', 'progress', 'owner', 'target', 'tags', 'priority', 'dealValue', 'expectedClose', 'probability', 'nextStep', 'lastContacted', 'lostReason', 'contactEmail']);
const fmtDay = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };

/** A field value as plain text: option labels, ₹ amounts, hosts for links. */
export function useShow() {
  const sym = useT()('fmt.currency');
  return (f: FieldDef, v: unknown): string => {
    if (f.type === 'currency' && typeof v === 'number') return money(v, sym);
    if (f.key === 'roas' && typeof v === 'number') return `${v}x`;
    if (f.type === 'url' && typeof v === 'string') return host(v);
    return (Array.isArray(v) ? v : [v]).map(x => f.options?.find(o => o.value === x)?.label ?? String(x)).join(', ');
  };
}

/** Bullets from a summary: "- a\n- b" lines become list items; other lines are kept as they are. */
export function Bullets({ text }: { text: string }) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const items = lines.map(l => l.replace(/^[-•*]\s*/, ''));
  return lines.some(l => /^[-•*]\s/.test(l)) ? <ul className="bp-bullets">{items.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="bp-para">{items.join(' ')}</p>;
}

/**
 * The top of a deal page: what we know about the brand, at a glance. Numbers first, then the questionnaire answers that are
 * filled in (grouped like the questionnaire), the latest call's summary and flags, and how much of discovery is done.
 */
export function BrandProfile({ line }: { line: Line }) {
  const t = useT();
  const show = useShow();
  const schema = useData(s => s.schema);
  const runs = useData(s => s.runs), transcripts = useData(s => s.transcripts), comments = useData(s => s.comments);
  const [ask, setAsk] = useState(false);
  const deal = schema.fields.filter(f => f.appliesTo.includes('deal') && !f.hidden);
  const kpis = KPIS.map(k => deal.find(f => f.key === k)).filter((f): f is FieldDef => !!f);
  const profile = deal.filter(f => !KPIS.includes(f.key) && !NOT_PROFILE.has(f.key) && f.type !== 'person' && !isEmpty(line.fields[f.key]));
  // questionnaire order; a field without a section (segment) counts as Brand; the deal process comes last
  const ORDER = ['Contact', t('bp.brand'), 'Website and tech', 'Sales and revenue', 'Advertising', 'Team', 'Distribution and social'];
  const rank = (s: string) => (ORDER.includes(s) ? ORDER.indexOf(s) : s === 'Deal' ? 99 : 50);
  const groups = [...new Set(profile.map(f => f.section ?? t('bp.brand')))].sort((a, b) => rank(a) - rank(b))
    .map(sec => ({ sec, fields: profile.filter(f => (f.section ?? t('bp.brand')) === sec) }));
  const qs = questionFields(schema);
  const answered = qs.filter(f => !isEmpty(line.fields[f.key])).length;
  const missing = qs.filter(f => isEmpty(line.fields[f.key]));

  // the latest call this deal was read from: its date, flags and the agent's summary comment
  const latest = useMemo(() => {
    const mine = runs.filter(r => r.lineId === line.id && r.status !== 'undone')
      .map(r => ({ r, t: transcripts.find(x => x.id === r.transcriptId) })).filter(x => x.t)
      .sort((a, b) => b.t!.date.localeCompare(a.t!.date));
    const top = mine[0]; if (!top) return null;
    const c = comments.filter(x => x.lineId === line.id && !x.deletedAt && x.body.includes('Call summary: ' + top.t!.title)).pop();
    return { title: top.t!.title, date: top.t!.date, calls: new Set(mine.map(x => x.t!.id)).size, risks: top.r.insights?.risks ?? [],
      summary: c ? c.body.split('\n').slice(1).join('\n') : '' };
  }, [runs, transcripts, comments, line.id]);

  if (!kpis.length && !profile.length && !latest) return null;
  return (
    <section className="bprofile" aria-label={t('bp.title')}>
      {kpis.length > 0 && <div className="bp-kpis">{kpis.map(f => (
        <div key={f.key} className="bp-kpi"><span className="cap">{f.label}</span>
          {isEmpty(line.fields[f.key]) ? <span className="bp-none">{t('bp.notAsked')}</span> : <b className="mono">{show(f, line.fields[f.key])}</b>}</div>))}
      </div>}
      <div className={'bp-main' + (latest ? '' : ' solo')}>
        <div className="bp-facts">
          {groups.length === 0 && <p className="muted small">{t('bp.empty')}</p>}
          {groups.map(g => (
            <div key={g.sec} className="bp-group"><span className="cap">{g.sec}</span>
              <dl>{g.fields.map(f => <div key={f.key}><dt>{f.label}</dt><dd>{show(f, line.fields[f.key])}</dd></div>)}</dl>
            </div>))}
        </div>
        {latest && (
          <aside className="bp-call">
            <span className="cap">{t('bp.latestCall')}{latest.calls > 1 ? ` · ${t('bp.calls', { n: String(latest.calls) })}` : ''}</span>
            <div className="bp-calltitle"><span className="mono muted">{fmtDay(latest.date)}</span> {latest.title}</div>
            {latest.summary && <Bullets text={latest.summary} />}
            {latest.risks.length > 0 && <div className="bp-flags">{latest.risks.map(r => <span key={r} className="bp-flag">{r}</span>)}</div>}
          </aside>
        )}
      </div>
      {qs.length > 0 && (
        <div className="bp-disc">
          <span className="cap">{t('bp.discovery')}</span>
          <div className="bar thin"><i style={{ width: `${(answered / qs.length) * 100}%`, background: 'var(--green-d)' }} /></div>
          <span className="mono small">{answered}/{qs.length}</span>
          {missing.length > 0 && <button className="linkbtn small" aria-expanded={ask} onClick={() => setAsk(a => !a)}>{t('d.stillToAsk', { n: String(missing.length) })} {ask ? '−' : '+'}</button>}
        </div>
      )}
      {ask && <ul className="bp-ask">{missing.map(f => <li key={f.key}>{f.question}</li>)}</ul>}
    </section>
  );
}
