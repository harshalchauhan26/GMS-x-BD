import { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useData } from '../../data/store';
import { useUI } from '../../store/ui';
import { buildTree, depthOf } from '../../lib/tree';
import { LineNode } from './LineNode';
import { Close } from '../shell/Icons';

/** Opened from a line's bullet: breadcrumb on top, the line and its children inside. Esc closes (after Esc has stopped any editing). */
export function LinePopup() {
  const { popupId, openPopup } = useUI();
  const lines = useData(s => s.lines);
  const tree = useMemo(() => buildTree(lines), [lines]);
  const byId = useMemo(() => new Map(lines.map(l => [l.id, l])), [lines]);
  const line = popupId ? byId.get(popupId) : undefined;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.activeElement instanceof HTMLInputElement) return; // first Esc just stops editing
      openPopup(null);
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [openPopup]);

  if (!line || line.deletedAt) return null;
  const path: string[] = [];
  for (let p = line.parentId; p; p = byId.get(p)?.parentId ?? null) path.unshift(byId.get(p)?.title || 'Untitled');

  return createPortal(
    <div className="scrim" onMouseDown={e => { if (e.target === e.currentTarget) openPopup(null); }}>
      <div className="modal popup" role="dialog" aria-modal="true" aria-label={line.title || 'Line'}>
        <div className="modal-h">
          <span className="cap">{path.length ? path.join(' › ') : 'Open line'}</span>
          <button className="ico" onClick={() => openPopup(null)} aria-label="Close"><Close /></button>
        </div>
        <LineNode line={line} depth={depthOf(byId, line)} tree={tree} />
      </div>
    </div>,
    document.body,
  );
}
