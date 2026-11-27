import type { AppSchema } from '../config/schema';
import type { Line } from '../data/types';

// Pure tree helpers. No store imports, so the store can use them without a cycle.

export type Tree = Map<string | null, Line[]>;

/** parentId -> ordered live children. Targets are not part of the outline. */
export function buildTree(lines: Line[]): Tree {
  const t: Tree = new Map();
  for (const l of lines) {
    if (l.deletedAt || l.type === 'target') continue;
    const a = t.get(l.parentId) ?? [];
    a.push(l);
    t.set(l.parentId, a);
  }
  t.forEach(a => a.sort((x, y) => x.order - y.order));
  return t;
}

/** Ids of a line and everything under it (deleted or not). */
export function subtreeIds(lines: Line[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) { grew = false; for (const l of lines) if (l.parentId && out.has(l.parentId) && !out.has(l.id)) { out.add(l.id); grew = true; } }
  return out;
}

export const depthOf = (byId: Map<string, Line>, l: Line) => {
  let d = 0;
  for (let p = l.parentId; p; p = byId.get(p)?.parentId ?? null) d++;
  return d;
};

export const maxDepth = (schema: AppSchema) =>
  Math.max(...schema.entities.filter(e => e.key !== 'target').map(e => e.level));

/** Subtree height: 0 for a leaf. */
export const heightOf = (tree: Tree, id: string): number =>
  Math.max(-1, ...(tree.get(id) ?? []).map(c => heightOf(tree, c.id))) + 1;

/** Re-type a line (mutates) so its entity and pipeline match its depth. Level styling and type both come from depth. */
export function retype(l: Line, depth: number, schema: AppSchema) {
  const ent = schema.entities.find(e => e.level === depth && e.key !== 'target');
  if (!ent) return;
  l.type = ent.key;
  const want = ent.key === 'deal' ? 'deal' : 'action';
  let p = schema.pipelines.find(x => x.key === l.pipelineKey);
  if (!p || p.entity !== want) {
    p = schema.pipelines.find(x => x.entity === want);
    if (!p) return;
    l.pipelineKey = p.key; l.stageKey = p.stages[0].key;
  } else if (!p.stages.some(s => s.key === l.stageKey)) l.stageKey = p.stages[0].key;
}

export const stageKind = (schema: AppSchema, l: Line) =>
  schema.pipelines.find(p => p.key === l.pipelineKey)?.stages.find(s => s.key === l.stageKey)?.kind;
