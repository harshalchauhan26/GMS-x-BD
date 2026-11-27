import { useState } from 'react';
import { useData } from '../../data/store';
import { useUI } from '../../store/ui';
import { useT } from '../../lib/t';
import { Dialog } from './Dialog';

export function NewTargetDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const schema = useData(s => s.schema);
  const members = useData(s => s.members);
  const addLine = useData(s => s.addLine);
  const measure = schema.fields.find(f => f.key === 'goalMetric');
  const segment = schema.fields.find(f => f.key === schema.metrics.color);
  const [v, setV] = useState<Record<string, string>>({ title: '', goalMetric: 'value', goalAmount: '', due: '', owner: '', segment: '' });
  const set = (k: string) => (e: { target: { value: string } }) => setV(s => ({ ...s, [k]: e.target.value }));
  const create = () => {
    if (!v.title.trim()) return;
    const l = addLine({
      type: 'target', title: v.title.trim(),
      fields: {
        goalMetric: v.goalMetric, ...(v.goalAmount ? { goalAmount: Number(v.goalAmount) } : {}),
        ...(v.due ? { due: v.due } : {}), ...(v.owner ? { owner: v.owner } : {}), ...(v.segment && segment ? { [segment.key]: v.segment } : {}),
      },
    });
    onClose();
    useUI.getState().openDetail(l.id);
  };
  return (
    <Dialog caption={schema.entities.find(e => e.key === 'target')?.label.toUpperCase() ?? ''} title={t('tg.new.title')} onClose={onClose}>
      <form className="form" onSubmit={e => { e.preventDefault(); create(); }}>
        <label>{t('tg.new.name')}<input autoFocus className="fe-input" value={v.title} onChange={set('title')} /></label>
        <div className="form-2">
          <label>{measure?.label}<select className="fe-input" value={v.goalMetric} onChange={set('goalMetric')}>{measure?.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
          <label>{schema.fields.find(f => f.key === 'goalAmount')?.label}<input className="fe-input" type="number" min="0" value={v.goalAmount} onChange={set('goalAmount')} /></label>
        </div>
        <div className="form-2">
          <label>{schema.fields.find(f => f.key === 'due')?.label}<input className="fe-input" type="date" value={v.due} onChange={set('due')} /></label>
          <label>{schema.fields.find(f => f.key === 'owner')?.label}<select className="fe-input" value={v.owner} onChange={set('owner')}><option value="" />{members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
        </div>
        {segment && <label>{segment.label}<select className="fe-input" value={v.segment} onChange={set('segment')}><option value="" />{segment.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
        <div className="form-f"><button type="button" className="tbx" onClick={onClose}>{t('tg.cancel')}</button>
          <button type="submit" className="topcreate" disabled={!v.title.trim()}>{t('tg.new.create')}</button></div>
      </form>
    </Dialog>
  );
}
