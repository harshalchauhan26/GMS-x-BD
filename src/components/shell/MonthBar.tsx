import { useEffect, useMemo, useRef } from 'react';
import { useData } from '../../data/store';
import { useUI } from '../../store/ui';
import { monthIndex, monthLabel, monthOf, monthSpan } from '../../lib/month';
import { useActivePipeline } from '../../lib/pipeline';
import { matcher } from '../../lib/view';
import { useT } from '../../lib/t';
import * as Ic from './Icons';

/** "All time · … · Oct 2026 · Nov 2026": narrows every page to one month. Oldest on the left, scrolls sideways. */
export function MonthBar() {
  const t = useT();
  const month = useUI(s => s.month), setMonth = useUI(s => s.setMonth);
  const transcripts = useData(s => s.transcripts), lines = useData(s => s.lines), runs = useData(s => s.runs), schema = useData(s => s.schema);
  const page = useUI(s => s.page), filters = useUI(s => s.filters), search = useUI(s => s.search);
  const { level, pipeline } = useActivePipeline();
  const onDeals = page === 'roadmap';
  // the badge is how many of what THIS page shows fall in that month: on the deals page the board's own items (same
  // pipeline, filters and search), elsewhere the calls. No badge = nothing to see there.
  const { months, counts } = useMemo(() => {
    const counts: Record<string, number> = {}, add = (m: string) => { counts[m] = (counts[m] ?? 0) + 1; };
    const callMonths = transcripts.filter(x => !x.example).map(x => monthOf(x.date));
    if (onDeals) {
      const of = monthIndex({ lines, runs, transcripts }), m = matcher({ filters }, search);
      for (const l of lines) if (pipeline && !l.deletedAt && l.pipelineKey === pipeline.key && l.type !== 'target' && m.test(l)) of(l)?.forEach(add);
    } else callMonths.forEach(m => m && add(m));
    const made = lines.filter(l => l.type === 'deal' && !l.deletedAt).map(l => monthOf(l.createdAt));
    return { months: monthSpan([...callMonths, ...made]), counts };
  }, [transcripts, lines, runs, onDeals, pipeline, filters, search]);
  const what = onDeals ? (schema.entities.find(e => e.key === level)?.plural ?? '').toLowerCase() : t('mb.callsWord');
  const strip = useRef<HTMLDivElement>(null);
  // keep the chosen month (or, for all time, the latest) in view
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>(month ? `[data-m="${month}"]` : 'button:last-child');
    const s = strip.current;
    if (el && s) s.scrollLeft = el.offsetLeft - s.clientWidth / 2 + el.offsetWidth / 2;
  }, [month, months.length]);
  const i = month ? months.indexOf(month) : months.length;
  const step = (d: number) => { const n = i + d; if (n >= 0 && n < months.length) setMonth(months[n]); };
  return (
    <nav className="monthbar" aria-label={t('mb.label')}>
      <button className={'mb-m' + (!month ? ' on' : '')} aria-pressed={!month} onClick={() => setMonth(null)}>{t('mb.all')}</button>
      <button className="mb-step" onClick={() => step(-1)} disabled={i <= 0} aria-label={t('mb.prev')}><Ic.Back size={14} /></button>
      <div className="mb-strip" ref={strip} onWheel={e => { if (strip.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) strip.current.scrollLeft += e.deltaY; }}>
        {months.map(m => (
          <button key={m} data-m={m} className={'mb-m' + (month === m ? ' on' : '') + (counts[m] ? '' : ' quiet')} aria-pressed={month === m} onClick={() => setMonth(m)}
            title={t('mb.count', { n: String(counts[m] ?? 0), what })}>
            {monthLabel(m)}{counts[m] ? <span className="mb-n" aria-label={t('mb.count', { n: String(counts[m]), what })}>{counts[m]}</span> : null}
          </button>))}
      </div>
      <button className="mb-step" onClick={() => step(1)} disabled={!month || i >= months.length - 1} aria-label={t('mb.next')}><Ic.Chevron size={14} /></button>
    </nav>
  );
}
