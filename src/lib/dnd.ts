import type { DragEvent } from 'react';
import { useData } from '../data/store';
import { useUI } from '../store/ui';
import { buildTree, depthOf, heightOf, maxDepth } from './tree';
import { applyGroup, groupValue } from './view';

/** HTML5 drag state. dataTransfer can't be read during dragover, so the id lives here. */
export const drag = { id: null as string | null };
export type Zone = 'before' | 'after' | 'inside';

export function startDrag(e: DragEvent, id: string, preview?: HTMLElement | null) {
  drag.id = id;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', id);
  if (preview) e.dataTransfer.setDragImage(preview, 12, 12);
}
export const endDrag = () => { drag.id = null; };

/** Top quarter = before, bottom quarter = after, middle = inside (when allowed). Without `inside`, split in half. */
export function zoneOf(e: DragEvent<HTMLElement>, allowInside: boolean): Zone {
  const r = e.currentTarget.getBoundingClientRect();
  const y = (e.clientY - r.top) / Math.max(r.height, 1);
  if (allowInside && y > 0.25 && y < 0.75) return 'inside';
  return y < 0.5 ? 'before' : 'after';
}

interface Opts { sameParent?: boolean; adoptGroup?: boolean }

/** Move `dragId` relative to `targetId`. Refuses cycles and anything deeper than the schema allows. Returns whether it moved. */
export function dropLine(dragId: string, targetId: string, zone: Zone, opts: Opts = {}): boolean {
  const { lines, schema, moveLine } = useData.getState();
  const byId = new Map(lines.map(l => [l.id, l]));
  const me = byId.get(dragId), target = byId.get(targetId);
  if (!me || !target || dragId === targetId) return false;
  for (let p = target.parentId; p; p = byId.get(p)?.parentId ?? null) if (p === dragId) return false; // into own subtree
  const tree = buildTree(lines);
  let parentId: string | null, afterId: string | null | undefined, depth: number;
  if (zone === 'inside') {
    if (opts.sameParent) return false;
    parentId = target.id; afterId = undefined; depth = depthOf(byId, target) + 1;
  } else {
    if (opts.sameParent && me.parentId !== target.parentId) return false;
    parentId = target.parentId; depth = depthOf(byId, target);
    const sibs = (tree.get(parentId) ?? []).filter(s => s.id !== dragId);
    const i = sibs.findIndex(s => s.id === targetId);
    afterId = zone === 'before' ? (i > 0 ? sibs[i - 1].id : null) : target.id;
  }
  if (depth + heightOf(tree, dragId) > maxDepth(schema)) return false;
  moveLine(dragId, parentId, afterId);
  if (opts.adoptGroup && parentId === null) {
    const g = useUI.getState().groupBy;
    applyGroup(dragId, g, groupValue(target, g, schema));
  }
  return true;
}

/** Drop on a group header: the line becomes a root deal in that group. */
export function dropOnGroup(dragId: string, path: { key: string; value: string | null }[]) {
  const { lines, moveLine } = useData.getState();
  const me = lines.find(l => l.id === dragId); if (!me) return;
  if (me.parentId !== null) moveLine(dragId, null);
  path.forEach(p => applyGroup(dragId, p.key, p.value));
}
