import { useMemo } from 'react';
import type { FieldDef, Pipeline } from '../config/schema';
import { useData } from '../data/store';
import type { Line } from '../data/types';
import { useUI } from '../store/ui';
import { comparator, matcher } from './view';
import { useMonthKeep } from './month';

/** The pipeline the Standard views show: chosen per entity level, defaulting to its first. */
export function useActivePipeline() {
  const level = useUI(s => s.level);
  const chosen = useUI(s => s.pipelines[level]);
  const pipelines = useData(s => s.schema.pipelines);
  return useMemo(() => {
    const options = pipelines.filter(p => p.entity === level);
    const pipeline: Pipeline | undefined = options.find(p => p.key === chosen) ?? options[0];
    return { level, options, pipeline };
  }, [level, chosen, pipelines]);
}

/** Group colour of a line: the colour of its root ancestor's option in the group-by field. */
export function groupColor(byId: Map<string, Line>, line: Line, field?: FieldDef): string {
  let root = line;
  while (root.parentId && byId.get(root.parentId)) root = byId.get(root.parentId)!;
  return field?.options?.find(o => o.value === root.fields[field.key])?.color ?? 'var(--line-2)';
}

export function pathTitles(byId: Map<string, Line>, line: Line): string[] {
  const out: string[] = [];
  for (let p = line.parentId; p; p = byId.get(p)?.parentId ?? null) out.unshift(byId.get(p)?.title || 'Untitled');
  return out;
}

export const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0);

/** Lines of the active pipeline (filtered, sorted), plus lookups the Standard views share. */
export function useStandardItems(scopeId?: string) {
  const active = useActivePipeline();
  const allPipelines = useData(s => s.schema.pipelines);
  // scoped (inside a deal page): the action pipeline, limited to that line's descendants
  const pipeline = scopeId ? allPipelines.find(p => p.entity === 'action') : active.pipeline;
  const { level, options } = active;
  const lines = useData(s => s.lines);
  const schema = useData(s => s.schema);
  const members = useData(s => s.members);
  const filters = useUI(s => s.filters);
  const sort = useUI(s => s.sort);
  const search = useUI(s => s.search);
  const keep = useMonthKeep();
  return useMemo(() => {
    const byId = new Map(lines.map(l => [l.id, l]));
    const m = matcher({ filters }, search);
    const cmp = comparator(sort, schema, members, lines);
    const items = pipeline
      ? lines.filter(l => !l.deletedAt && l.pipelineKey === pipeline.key && l.type !== 'target' && m.test(l) && (scopeId ? under(byId, l, scopeId) : !keep || keep.has(l.id))).sort(cmp ?? ((a, b) => a.order - b.order))
      : [];
    // colour field (segment by default) drives card/row edges, independent of group-by
    return { level, options, pipeline, items, byId, schema, members, lines, groupField: schema.fields.find(f => f.key === schema.metrics.color) };
  }, [level, options, pipeline, lines, schema, members, filters, sort, search, scopeId, keep]);
}

const under = (byId: Map<string, Line>, l: Line, root: string) => {
  for (let p = l.parentId; p; p = byId.get(p)?.parentId ?? null) if (p === root) return true;
  return false;
};
