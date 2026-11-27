import { useT } from '../../lib/t';
import { num, useStandardItems } from '../../lib/pipeline';
import { money } from '../chips/format';

/** Summary above the board: open value, weighted forecast, won value. Which fields count comes from schema.metrics. */
export function PipelineStrip() {
  const t = useT();
  const { pipeline, items, schema } = useStandardItems();
  if (!pipeline || pipeline.entity !== 'deal') return null;
  const { value, probability } = schema.metrics;
  const kind = (k: string | null) => pipeline.stages.find(s => s.key === k)?.kind;
  const open = items.filter(l => ['open', 'backlog'].includes(kind(l.stageKey) ?? ''));
  const sym = t('fmt.currency');
  const cards = [
    { label: t('strip.open'), big: String(open.length) },
    { label: t('strip.value'), big: money(open.reduce((a, l) => a + num(l.fields[value]), 0), sym) },
    { label: t('strip.forecast'), big: money(open.reduce((a, l) => a + num(l.fields[value]) * num(l.fields[probability]) / 100, 0), sym) },
    { label: t('strip.won'), big: money(items.filter(l => kind(l.stageKey) === 'won').reduce((a, l) => a + num(l.fields[value]), 0), sym), good: true },
  ];
  return (
    <div className="strip">
      {cards.map(c => (
        <div className="strip-card" key={c.label}>
          <div className={'strip-big mono' + (c.good ? ' good' : '')}>{c.big}</div>
          <div className="cap">{c.label}</div>
        </div>
      ))}
    </div>
  );
}
