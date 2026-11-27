import { useMemo, useState } from 'react';
import { useData } from '../../data/store';
import { useUI } from '../../store/ui';
import { useT } from '../../lib/t';
import { drag, dropLine, endDrag, startDrag, zoneOf, Zone } from '../../lib/dnd';
import { groupColor, pathTitles, useStandardItems } from '../../lib/pipeline';
import type { Line } from '../../data/types';
import { FieldChip, useLineFields } from '../chips/FieldChip';
import { StageChip } from '../chips/StageChip';
import { Popover } from '../menus/Popover';
import { RoadmapEmpty } from '../EmptyState';
import { ActionEditor } from '../detail/Detail';
import { groupItems, GroupNode } from '../../lib/view';
import { Caret, Chevron } from '../shell/Icons';

const Grip = () => (
  <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
    {[3, 8, 13].map(y => <g key={y}><circle cx="2.5" cy={y} r="1.1" /><circle cx="7.5" cy={y} r="1.1" /></g>)}
  </svg>
);

function Row({ line, color, crumb, singular }: { line: Line; color: string; crumb: string; singular: string }) {
  const t = useT();
  const { openPopup, openDetail } = useUI();
  const [expanded, setExpanded] = useState(false);
  const selectMode = useUI(s => s.selectMode);
  const selected = useUI(s => s.selected);
  const toggleSelected = useUI(s => s.toggleSelected);
  const isDeal = line.type === 'deal';
  const showStage = useUI(s => s.show.stage ?? true);
  const removeLine = useData(s => s.removeLine);
  const fields = useLineFields(line, true);
  const [over, setOver] = useState<Zone | null>(null);
  return (
    <div className={'lrow' + (over ? ' drop-' + over : '')}
      onDragOver={e => { if (!drag.id) return; e.preventDefault(); setOver(zoneOf(e, false)); }}
      onDragLeave={() => setOver(null)}
      onDrop={e => { e.preventDefault(); if (drag.id && over) dropLine(drag.id, line.id, over, { sameParent: true }); setOver(null); endDrag(); }}>
      {selectMode && <input type="checkbox" className="selbox" aria-label={t('sel.pick', { title: line.title || 'Untitled' })} checked={!!selected[line.id]} onChange={() => toggleSelected(line.id)} />}
      <span className="grip" draggable aria-label="Drag to reorder"
        onDragStart={e => startDrag(e, line.id, e.currentTarget.parentElement)} onDragEnd={endDrag}><Grip /></span>
      <span className="lbar" style={{ background: color }} />
      <div className="lmain">
        <button className="ltitle" aria-expanded={isDeal ? undefined : expanded} onClick={() => (isDeal ? openDetail(line.id) : setExpanded(x => !x))}>{line.title || 'Untitled'}</button>
        {crumb && <div className="lcrumb">{crumb}</div>}
      </div>
      <div className="ol-chips">{showStage && <StageChip line={line} />}{fields.map(f => <FieldChip key={f.key} field={f} line={line} />)}</div>
      <Popover align="right" trigger={(toggle, open) => <button className="ico row-actions-keep" onClick={toggle} aria-expanded={open} aria-label="More">…</button>}>
        {close => (
          <>
            <button className="menu-item" onClick={() => { openPopup(line.id); close(); }}>{t('menu.open')}</button>
            <button className="menu-item" onClick={() => { openDetail(line.id); close(); }}>{t('d.details')}</button>
            <button className="menu-item danger" onClick={() => { removeLine(line.id); close(); }}>{t('menu.delete', { singular: singular.toLowerCase() })}</button>
          </>
        )}
      </Popover>
      {expanded && !isDeal && <div className="lexp"><ActionEditor line={line} /></div>}
    </div>
  );
}

export function ListView() {
  const { pipeline, items, byId, schema, members, lines, groupField } = useStandardItems();
  const { groupBy, thenBy, collapsed, setCollapsed } = useUI();
  const t = useT();
  const groups = useMemo(() => groupItems(items, [groupBy, thenBy], schema, members, lines, t), [items, groupBy, thenBy, schema, members, lines, t]);
  if (!pipeline) return null;
  const singular = schema.entities.find(e => e.key === (pipeline.entity === 'deal' ? 'deal' : 'action'))?.label ?? '';
  if (!items.length) return <RoadmapEmpty entityKey={pipeline.entity === 'deal' ? 'deal' : 'action'} />;
  const row = (l: Line) => (
    <Row key={l.id} line={l} color={groupColor(byId, l, groupField)} singular={singular}
      crumb={pathTitles(byId, l).join(' › ') || (groupField?.options?.find(o => o.value === l.fields[groupField.key])?.label ?? '')} />
  );
  const renderGroup = (g: GroupNode, level: number): React.ReactNode => {
    if (g.items.length === 0) return null;
    const key = 'lg:' + g.path.map(p => `${p.key}=${p.value}`).join('/'), open = !collapsed[key];
    return (
      <div key={key}>
        <button className="lghead" style={{ paddingLeft: 12 + level * 16 }} onClick={() => setCollapsed(key, open)} aria-expanded={open}>
          {open ? <Caret size={12} /> : <Chevron size={12} />}<span className="dot" style={{ background: g.color }} /><b>{g.label}</b><span className="count">{g.items.length}</span>
        </button>
        {open && (g.children.length ? g.children.map(c => renderGroup(c, level + 1)) : g.items.map(row))}
      </div>
    );
  };
  return <div className="list">{groupBy === 'none' ? items.map(row) : groups.map(g => renderGroup(g, 0))}</div>;
}
