import { useData } from '../data/store';
import { useUI } from '../store/ui';
import type { Line } from '../data/types';
import { buildTree, depthOf, heightOf, maxDepth } from './tree';
import { applyGroup, groupValue } from './view';

/** The outline keyboard model (spec §6.3). Each op reads current state, edits via store actions, then asks for focus. */
const data = () => useData.getState();
const ui = () => useUI.getState();
const get = (id: string) => data().lines.find(l => l.id === id);
const groupVal = (l: Line) => groupValue(l, ui().groupBy, data().schema);

/** Siblings in outline order. Root deals are further limited to the same group. */
export function siblingsOf(l: Line): Line[] {
  const all = buildTree(data().lines).get(l.parentId) ?? [];
  return l.parentId === null ? all.filter(x => groupVal(x) === groupVal(l)) : all;
}

const firstStage = (pipelineKey: string | null) => data().schema.pipelines.find(p => p.key === pipelineKey)?.stages[0].key ?? null;

/** Enter: new empty sibling right below. */
export function enter(id: string) {
  const l = get(id); if (!l) return;
  const n = data().addLine({
    type: l.type, title: '', parentId: l.parentId, pipelineKey: l.pipelineKey, stageKey: firstStage(l.pipelineKey), fields: {},
  });
  data().moveLine(n.id, l.parentId, l.id);
  if (l.parentId === null) applyGroup(n.id, ui().groupBy, groupVal(l)); // same group as the line above
  ui().focus(n.id);
}

/** Add a child at the end of `parentId` (ghost rows and the row "+" button). */
export function addChild(parentId: string) {
  const p = get(parentId); if (!p) return;
  const byId = new Map(data().lines.map(l => [l.id, l]));
  const depth = depthOf(byId, p) + 1;
  if (depth > maxDepth(data().schema)) return;
  const n = data().addLine({ type: p.type, title: '', parentId });
  data().moveLine(n.id, parentId); // re-types by depth
  ui().setCollapsed(parentId, false);
  ui().focus(n.id);
}

/** Tab: become the last child of the sibling above. */
export function indent(id: string) {
  const l = get(id); if (!l) return;
  const sibs = siblingsOf(l), i = sibs.findIndex(s => s.id === id);
  if (i <= 0) return ui().focus(id);
  const byId = new Map(data().lines.map(x => [x.id, x]));
  if (depthOf(byId, l) + 1 + heightOf(buildTree(data().lines), id) > maxDepth(data().schema)) return ui().focus(id);
  data().moveLine(id, sibs[i - 1].id);
  ui().setCollapsed(sibs[i - 1].id, false);
  ui().focus(id);
}

/** Shift+Tab: become the sibling right after the current parent. */
export function outdent(id: string) {
  const l = get(id); if (!l || l.parentId === null) return ui().focus(id);
  const parent = get(l.parentId)!;
  data().moveLine(id, parent.parentId, parent.id);
  if (parent.parentId === null) applyGroup(id, ui().groupBy, groupVal(parent));
  ui().focus(id);
}

/** Ctrl+Enter: done <-> back to first stage. "Done" is the first stage of kind 'won'. */
export function toggleDone(id: string) {
  const l = get(id); if (!l) return;
  const stages = data().schema.pipelines.find(p => p.key === l.pipelineKey)?.stages ?? [];
  const won = stages.find(s => s.kind === 'won');
  if (!won) return;
  data().updateLine(id, { stageKey: l.stageKey === won.key ? stages[0].key : won.key });
}

/** Ctrl+Cmd+Up/Down: move among neighbours. */
export function move(id: string, dir: -1 | 1) {
  const l = get(id); if (!l) return;
  const sibs = siblingsOf(l), i = sibs.findIndex(s => s.id === id), other = sibs[i + dir];
  if (other) data().swapOrder(id, other.id);
  ui().focus(id);
}

/** Backspace on an empty line: delete it (only when it has no children) and focus the line above. */
export function removeEmpty(id: string): boolean {
  if ((buildTree(data().lines).get(id) ?? []).length) return false;
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('[data-line-input]'));
  const i = inputs.findIndex(x => x.dataset.lineInput === id);
  const prev = inputs[i - 1]?.dataset.lineInput;
  data().removeLine(id);
  if (prev) ui().focus(prev);
  return true;
}
