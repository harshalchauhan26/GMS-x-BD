import { useEffect, useRef, useState } from 'react';
import { useData } from '../../data/store';
import { useUI } from '../../store/ui';
import type { Line } from '../../data/types';
import { Tree, stageKind } from '../../lib/tree';
import { drag, dropLine, endDrag, startDrag, zoneOf, Zone } from '../../lib/dnd';
import * as keys from '../../lib/outline-keys';
import { FieldChip, useLineFields } from '../chips/FieldChip';
import { StageChip } from '../chips/StageChip';
import { useT } from '../../lib/t';
import { Caret, Chevron, Plus } from '../shell/Icons';

/** One outline line, recursive. Generic: type, chips and names all come from config. */
export function LineNode({ line, depth, tree }: { line: Line; depth: number; tree: Tree }) {
  const schema = useData(s => s.schema);
  const updateLine = useData(s => s.updateLine);
  const { collapsed, setCollapsed, focusReq, openPopup, openDetail } = useUI();
  const showStage = useUI(s => s.show.stage ?? true);
  const selectMode = useUI(s => s.selectMode);
  const selected = useUI(s => s.selected);
  const toggleSelected = useUI(s => s.toggleSelected);
  const t = useT();
  const kids = tree.get(line.id) ?? [];
  const open = !collapsed[line.id];
  const fields = useLineFields(line, true);
  const entity = schema.entities.find(e => e.key === line.type);
  const kind = stageKind(schema, line);
  const done = kind === 'won' || kind === 'lost';

  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState<Zone | null>(null);
  const [draft, setDraft] = useState(line.title);
  useEffect(() => setDraft(line.title), [line.title]);
  useEffect(() => { if (focusReq?.id === line.id) { ref.current?.focus(); } }, [focusReq, line.id]);

  const commit = () => { if (draft !== line.title) updateLine(line.id, { title: draft }); };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const mod = e.ctrlKey && (e.metaKey || e.altKey);
    if (mod && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); commit(); keys.move(line.id, e.key === 'ArrowUp' ? -1 : 1); return; }
    if (e.key === 'Enter') { e.preventDefault(); commit(); e.ctrlKey || e.metaKey ? keys.toggleDone(line.id) : keys.enter(line.id); return; }
    if (e.key === 'Tab') { e.preventDefault(); commit(); e.shiftKey ? keys.outdent(line.id) : keys.indent(line.id); return; }
    if (e.key === 'Backspace' && draft === '') { if (keys.removeEmpty(line.id)) e.preventDefault(); return; }
    if (e.key === 'Escape') { commit(); ref.current?.blur(); }
  };

  return (
    <div className="ol-node">
      <div className={`ol-row lv${Math.min(depth, 3)}${done ? ' done' : ''}${over ? ' drop-' + over : ''}`}
        onDragOver={e => { if (!drag.id) return; e.preventDefault(); setOver(zoneOf(e, true)); }}
        onDragLeave={() => setOver(null)}
        onDrop={e => { e.preventDefault(); if (drag.id && over) dropLine(drag.id, line.id, over, { adoptGroup: true }); setOver(null); endDrag(); }}>
        {selectMode && <input type="checkbox" className="selbox" aria-label={t('sel.pick', { title: line.title || 'Untitled' })} checked={!!selected[line.id]} onChange={() => toggleSelected(line.id)} />}
        <button className={'ol-tri' + (kids.length ? '' : ' hide')} onClick={() => setCollapsed(line.id, open)}
          aria-label={open ? 'Collapse' : 'Expand'} aria-expanded={open}>{open ? <Caret size={12} /> : <Chevron size={12} />}</button>
        <button className="ol-bullet" draggable onDragStart={e => startDrag(e, line.id, e.currentTarget.parentElement)} onDragEnd={endDrag} onClick={() => openPopup(line.id)} aria-label="Open in a popup" title="Open in a popup">
          <span className={kids.length ? 'ring' : 'pip'} />
        </button>
        <input ref={ref} className="ol-title" data-line-input={line.id} value={draft} placeholder={`${entity?.label ?? ''} name`}
          onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={onKeyDown} aria-label={`${entity?.label ?? ''} name`} />
        <span className="ol-chips">
          {showStage && <StageChip line={line} />}
          {fields.map(f => <FieldChip key={f.key} field={f} line={line} />)}
        </span>
        <span className="row-actions">
          {depth < Math.max(...schema.entities.filter(e => e.key !== 'target').map(e => e.level)) &&
            <button className="ico" onClick={() => keys.addChild(line.id)} aria-label="Add a line inside"><Plus /></button>}
          <button className="ico" onClick={() => openDetail(line.id)} aria-label="Open full details" title="Open full details"><Chevron /></button>
        </span>
      </div>
      {open && kids.length > 0 && (
        <div className="ol-kids">
          {kids.map(k => <LineNode key={k.id} line={k} depth={depth + 1} tree={tree} />)}
          {depth < Math.max(...schema.entities.filter(e => e.key !== 'target').map(e => e.level)) &&
            <button className="ol-ghost" onClick={() => keys.addChild(line.id)} aria-label="Add a line"><Plus size={13} /></button>}
        </div>
      )}
    </div>
  );
}
