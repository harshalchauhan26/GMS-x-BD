import { ReactNode } from 'react';
import { useData } from '../data/store';
import { useUI } from '../store/ui';
import { useT } from '../lib/t';
import { matcher } from '../lib/view';
import * as Ic from './shell/Icons';

/** Icon, one line, and the next step. */
export function EmptyState({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="empty" role="status">
      <span className="empty-ic"><Ic.Target size={28} /></span>
      <p><b>{title}</b></p>
      {hint && <p className="muted small">{hint}</p>}
      {children}
    </div>
  );
}

/** What the roadmap views show when there is nothing to list: either nothing exists yet, or the filters hide it all. */
export function RoadmapEmpty({ entityKey = 'deal' }: { entityKey?: 'deal' | 'action' }) {
  const t = useT();
  const entity = useData(s => s.schema.entities.find(e => e.key === entityKey));
  const { filters, search, setView, setSearch, openDialog } = useUI();
  if (matcher({ filters }, search).active) {
    return <EmptyState title={t('state.noMatch')}><button className="tbx" onClick={() => { setView({ filters: {} }); setSearch(''); }}>{t('state.clear')}</button></EmptyState>;
  }
  return (
    <EmptyState title={t('state.noneYet', { plural: (entity?.plural ?? '').toLowerCase() })}>
      <button className="topcreate" onClick={() => openDialog(entityKey)}><Ic.Plus size={14} />{t('state.create', { singular: (entity?.label ?? '').toLowerCase() })}</button>
    </EmptyState>
  );
}
