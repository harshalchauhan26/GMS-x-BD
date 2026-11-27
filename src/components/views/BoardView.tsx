import { useState } from 'react';
import { useData } from '../../data/store';
import type { Line } from '../../data/types';
import { useUI } from '../../store/ui';
import { useT } from '../../lib/t';
import { drag, dropLine, endDrag, startDrag, zoneOf, Zone } from '../../lib/dnd';
import { groupColor, num, pathTitles, useStandardItems } from '../../lib/pipeline';
import { FieldChip, useLineFields } from '../chips/FieldChip';
import { money } from '../chips/format';
import { Plus } from '../shell/Icons';
import { PipelineStrip } from './PipelineStrip';
import { RoadmapEmpty } from '../EmptyState';
import { matcher } from '../../lib/view';

function Card({ line, color, crumb, over, onOver, onDropOn }: {
  line: Line; color: string; crumb: string; over: Zone | null;
  onOver: (z: Zone | null) => void; onDropOn: (z: Zone) => void;
}) {
  const { openDetail } = useUI();
  const t = useT();
  const selectMode = useUI(s => s.selectMode);
  const selected = useUI(s => s.selected);
  const toggleSelected = useUI(s => s.toggleSelected);
  const fields = useLineFields(line, true);
  return (
    <div className={'card' + (over ? ' drop-' + over : '')} style={{ borderLeftColor: color }} draggable
      onDragStart={e => startDrag(e, line.id, e.currentTarget)} onDragEnd={endDrag}
      onDragOver={e => { if (!drag.id) return; e.preventDefault(); e.stopPropagation(); onOver(zoneOf(e, false)); }}
      onDragLeave={() => onOver(null)}
      onDrop={e => { e.preventDefault(); e.stopPropagation(); onDropOn(zoneOf(e, false)); onOver(null); }}>
      {selectMode && <input type="checkbox" className="selbox" aria-label={t('sel.pick', { title: line.title || 'Untitled' })} checked={!!selected[line.id]} onChange={() => toggleSelected(line.id)} />}
      <button className="card-title" onClick={() => openDetail(line.id)}>{line.title || 'Untitled'}</button>
      {crumb && <div className="card-sub">{crumb}</div>}
      <div className="card-chips">{fields.map(f => <FieldChip key={f.key} field={f} line={line} />)}</div>
    </div>
  );
}

function AddCard({ onAdd }: { onAdd: (title: string) => void }) {
  const t = useT();
  const entity = useStandardItems().schema.entities.find(e => e.key === 'deal');
  const [open, setOpen] = useState(false);
  const [v, setV] = useState('');
  const done = () => { if (v.trim()) onAdd(v.trim()); setV(''); setOpen(false); };
  const label = t('board.add', { singular: entity?.label.toLowerCase() ?? '' });
  return open
    ? <input autoFocus className="fe-input" placeholder={t('board.addName', { singular: entity?.label ?? '' })} value={v} onChange={e => setV(e.target.value)}
        onBlur={done} onKeyDown={e => { if (e.key === 'Enter') done(); if (e.key === 'Escape') { setV(''); setOpen(false); } }} />
    : <button className="col-add" onClick={() => setOpen(true)}><Plus size={14} />{label}</button>;
}

export function BoardView({ scopeId }: { scopeId?: string }) {
  const { pipeline, items, byId, schema, groupField } = useStandardItems(scopeId);
  const updateLine = useData(s => s.updateLine);
  const addLine = useData(s => s.addLine);
  const t = useT();
  const filters = useUI(s => s.filters);
  const search = useUI(s => s.search);
  const [colOver, setColOver] = useState<string | null>(null);
  const [cardOver, setCardOver] = useState<{ id: string; z: Zone } | null>(null);
  if (!pipeline) return null;
  const sym = t('fmt.currency');
  const isDeal = pipeline.entity === 'deal';

  const moveTo = (stageKey: string, onCardId?: string, zone?: Zone) => {
    if (!drag.id) return;
    const id = drag.id;
    updateLine(id, { stageKey });
    if (onCardId && zone && zone !== 'inside') dropLine(id, onCardId, zone, { sameParent: true }); // reorder within the same parent only
    endDrag();
  };

  return (
    <>
      <PipelineStrip />
      {items.length === 0 && matcher({ filters }, search).active && <RoadmapEmpty entityKey={pipeline.entity === 'deal' ? 'deal' : 'action'} />}
      <div className="board">
        {pipeline.stages.map(st => {
          const col = items.filter(l => l.stageKey === st.key);
          const total = col.reduce((a, l) => a + num(l.fields[schema.metrics.value]), 0);
          return (
            <section key={st.key} className={'col' + (colOver === st.key ? ' over' : '')}
              onDragOver={e => { if (!drag.id) return; e.preventDefault(); setColOver(st.key); }}
              onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setColOver(null); }}
              onDrop={e => { e.preventDefault(); setColOver(null); moveTo(st.key); }}>
              <header className="col-h">
                <span className={'chip stage k-' + st.kind}><span className="dot" style={{ background: st.color }} />{st.label}</span>
                <span className="col-meta mono">{isDeal && total > 0 && <span>{money(total, sym)}</span>}<span>{col.length}</span></span>
              </header>
              <div className="col-body">
                {col.map(l => (
                  <Card key={l.id} line={l} color={groupColor(byId, l, groupField)} crumb={isDeal ? (groupField?.options?.find(o => o.value === l.fields[groupField.key])?.label ?? '') : pathTitles(byId, l).join(' › ')}
                    over={cardOver?.id === l.id ? cardOver.z : null}
                    onOver={z => setCardOver(z ? { id: l.id, z } : null)}
                    onDropOn={z => moveTo(st.key, l.id, z)} />
                ))}
                {isDeal && <AddCard onAdd={title => addLine({ type: 'deal', title, pipelineKey: pipeline.key, stageKey: st.key })} />}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
