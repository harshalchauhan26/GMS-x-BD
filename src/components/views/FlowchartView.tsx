import { useMonthKeep } from '../../lib/month';
import { useCallback, useMemo } from 'react';
import { useData } from '../../data/store';
import type { Line } from '../../data/types';
import { useUI } from '../../store/ui';
import * as keys from '../../lib/outline-keys';
import { groupColor } from '../../lib/pipeline';
import { useT } from '../../lib/t';
import { depthOf, maxDepth, stageKind } from '../../lib/tree';
import { buildViewTree, groupItems } from '../../lib/view';
import { FieldChip, useLineFields } from '../chips/FieldChip';
import { FlowView } from './Flow';
import { RoadmapEmpty } from '../EmptyState';

function FlowCard({ line }: { line: Line }) {
  const schema = useData(s => s.schema);
  const openDetail = useUI(s => s.openDetail);
  const fields = useLineFields(line, true);
  const stage = schema.pipelines.find(p => p.key === line.pipelineKey)?.stages.find(s => s.key === line.stageKey);
  const done = stageKind(schema, line) === 'won' || stageKind(schema, line) === 'lost';
  return (
    <>
      <span className={'fring' + (done ? ' done' : '')} style={{ borderColor: stage?.color, background: done ? stage?.color : 'transparent' }} title={stage?.label} />
      <button className={'ftitle' + (done ? ' done' : '')} onClick={() => openDetail(line.id)} title={stage?.label}>{line.title || 'Untitled'}</button>
      <div className="fchips">{fields.map(f => <FieldChip key={f.key} field={f} line={line} editable={false} />)}</div>
    </>
  );
}

/** Deals branching into actions. With rootId it shows just that line's branch (used on a deal's page). */
export function FlowchartView({ rootId, height }: { rootId?: string; height?: string }) {
  const t = useT();
  const lines = useData(s => s.lines);
  const schema = useData(s => s.schema);
  const members = useData(s => s.members);
  const { groupBy, sort, filters, search, collapsed, setCollapsed, flowDir, setView } = useUI();
  const keep = useMonthKeep();
  const tree = useMemo(() => buildViewTree(keep ? lines.filter(l => keep.has(l.id)) : lines, { filters, sort }, search, schema, members), [lines, keep, filters, sort, search, schema, members]);
  const byId = useMemo(() => new Map(lines.map(l => [l.id, l])), [lines]);
  const base = rootId && byId.get(rootId) ? depthOf(byId, byId.get(rootId)!) : 0;
  const limit = maxDepth(schema);

  const groups = useMemo(() => {
    if (rootId) { const r = byId.get(rootId); return r ? [{ key: 'root', roots: [r] }] : []; }
    const roots = tree.get(null) ?? [];
    if (groupBy === 'none') return [{ key: 'all', roots }];
    return groupItems(roots, [groupBy], schema, members, lines, t).filter(g => g.items.length).map(g => ({ key: String(g.value), label: g.label, color: g.color, roots: g.items }));
  }, [rootId, byId, tree, groupBy, schema, members, lines, t]);

  const gf = schema.fields.find(f => f.key === schema.metrics.color);
  const id = useCallback((l: Line) => l.id, []);
  const kids = useCallback((l: Line) => tree.get(l.id) ?? [], [tree]);
  const dims = useCallback((d: number) => (d + base === 0 ? { w: 270, h: 96 } : { w: 240, h: 76 }), [base]);
  const nodeClass = useCallback((_l: Line, d: number) => 'fn-lv' + Math.min(d + base, 3), [base]);

  return (
    <FlowView groups={groups} id={id} kids={kids} dims={dims} nodeClass={nodeClass}
      renderNode={l => <FlowCard line={l} />}
      nodeStyle={(l, d) => (d + base === 0 ? { borderLeftColor: groupColor(byId, l, gf) } : undefined)}
      onAdd={(l, d) => { if (d + base < limit) keys.addChild(l.id); }}
      collapsed={collapsed} toggle={(i, c) => setCollapsed(i, c)} dir={flowDir} setDir={d => setView({ flowDir: d })} height={height} empty={rootId ? undefined : <RoadmapEmpty />} />
  );
}
