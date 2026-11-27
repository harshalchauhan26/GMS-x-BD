// The "insights" layer: pure numbers computed from what the call intake loaded. No store access, so it is checkable.
import type { AppSchema, FieldDef } from '../config/schema';
import type { ActivityEvent, Line, Run, Transcript } from '../data/types';
import { questionFields } from './intake/agent';

export interface ClientRow {
  line: Line; stageLabel: string; stageColor: string; open: boolean;
  calls: number; lastCall: string | null;
  discovery: { filled: number; total: number };
  ours: number; theirs: number; overdue: number;
  flags: string[]; unanswered: number;
}
export interface Insights {
  rows: ClientRow[];
  flow: { calls: number; read: number; review: number; loaded: number };
  kpi: { clients: number; value: number; discovery: number; ours: number; theirs: number; overdue: number };
  byStage: { label: string; color: string; count: number }[];
}

const filled = (v: unknown) => !(v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length));
const done = (schema: AppSchema, l: Line) => ['won', 'lost'].includes(schema.pipelines.find(p => p.key === l.pipelineKey)?.stages.find(s => s.key === l.stageKey)?.kind ?? '');

/** Discovery = the onboarding questionnaire = deal fields that carry a question. */
export const discoveryFields = questionFields;

export function computeInsights(d: { lines: Line[]; runs: Run[]; transcripts: Transcript[]; schema: AppSchema }, scope: 'calls' | 'all', today = new Date().toISOString().slice(0, 10)): Insights {
  const { schema } = d;
  const live = d.lines.filter(l => !l.deletedAt);
  const kids = new Map<string, Line[]>();
  for (const l of live) if (l.parentId) kids.set(l.parentId, [...(kids.get(l.parentId) ?? []), l]);
  const under = (id: string): Line[] => (kids.get(id) ?? []).flatMap(c => [c, ...under(c.id)]);
  const tDate = new Map(d.transcripts.map(t => [t.id, t.date]));
  const runsFor = new Map<string, Run[]>();
  for (const r of d.runs) if (r.lineId && r.status !== 'undone') runsFor.set(r.lineId, [...(runsFor.get(r.lineId) ?? []), r]);
  const disc = discoveryFields(schema);

  const deals = live.filter(l => l.type === 'deal' && (scope === 'all' || runsFor.has(l.id)));
  const rows: ClientRow[] = deals.map(l => {
    const stage = schema.pipelines.find(p => p.key === l.pipelineKey)?.stages.find(s => s.key === l.stageKey);
    const runs = (runsFor.get(l.id) ?? []).slice().sort((a, b) => (tDate.get(b.transcriptId) ?? '').localeCompare(tDate.get(a.transcriptId) ?? ''));
    const latest = runs.find(r => r.insights);
    const open = under(l.id).filter(a => a.type !== 'deal' && !done(schema, a));
    const theirs = open.filter(a => a.fields.waitingOn === 'client');
    return {
      line: l, stageLabel: stage?.label ?? '—', stageColor: stage?.color ?? 'var(--gray-d)', open: !['won', 'lost'].includes(stage?.kind ?? ''),
      calls: new Set(runs.map(r => r.transcriptId)).size, lastCall: runs[0] ? tDate.get(runs[0].transcriptId) ?? null : null,
      discovery: { filled: disc.filter(f => filled(l.fields[f.key])).length, total: disc.length },
      ours: open.length - theirs.length, theirs: theirs.length,
      overdue: open.filter(a => typeof a.fields.due === 'string' && a.fields.due < today).length,
      flags: latest?.insights?.risks ?? [], unanswered: disc.filter(f => !filled(l.fields[f.key])).length,
    };
  }).sort((a, b) => (b.lastCall ?? '').localeCompare(a.lastCall ?? '') || a.line.title.localeCompare(b.line.title));

  const sum = (f: (r: ClientRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const value = sum(r => (r.open && typeof r.line.fields[schema.metrics.value] === 'number' ? (r.line.fields[schema.metrics.value] as number) : 0));
  const stages = schema.pipelines.filter(p => p.entity === 'deal').flatMap(p => p.stages.map(s => ({ p: p.key, s })));
  return {
    rows,
    flow: {
      calls: d.transcripts.length, read: d.transcripts.filter(t => t.status === 'done').length,
      review: d.runs.reduce((a, r) => a + (r.pending?.filter(p => p.state === 'pending').length ?? 0), 0), loaded: rows.length,
    },
    kpi: {
      clients: rows.length, value,
      discovery: rows.length ? Math.round((sum(r => r.discovery.total ? r.discovery.filled / r.discovery.total : 0) / rows.length) * 100) : 0,
      ours: sum(r => r.ours), theirs: sum(r => r.theirs), overdue: sum(r => r.overdue),
    },
    byStage: stages.map(({ p, s }) => ({ label: s.label, color: s.color, count: rows.filter(r => r.line.pipelineKey === p && r.line.stageKey === s.key).length })).filter(x => x.count),
  };
}

export interface Journey {
  /** The deal's pipeline as a track: stages behind it, the one it is in, the ones ahead. Lost stages show only when the deal is lost. */
  stages: { key: string; label: string; color: string; state: 'done' | 'current' | 'todo' }[];
  /** What happened, oldest first: calls, joining the pipeline, stage moves. */
  events: { at: string; kind: 'call' | 'added' | 'stage'; label: string }[];
  next: Line | null;            // our earliest-due open action
  waiting: Line[];              // open actions waiting on the client
}

export function journey(deal: Line, d: { lines: Line[]; runs: Run[]; transcripts: Transcript[]; activity: ActivityEvent[]; schema: AppSchema }): Journey {
  const pipe = d.schema.pipelines.find(p => p.key === deal.pipelineKey);
  const all = pipe?.stages ?? [];
  const cur = all.findIndex(s => s.key === deal.stageKey);
  const lost = all[cur]?.kind === 'lost';
  const track = all.filter((s, i) => s.kind !== 'lost' || i === cur);
  const at = track.findIndex(s => s.key === deal.stageKey);
  // a lost deal never passed "Won", even though Won sits before Lost in the list
  const stages = track.map((s, i) => ({ key: s.key, label: s.label, color: s.color,
    state: (i === at ? 'current' : i < at && !(lost && s.kind === 'won') ? 'done' : 'todo') as 'done' | 'current' | 'todo' }));

  const calls = d.runs.filter(r => r.lineId === deal.id && r.status !== 'undone').map(r => d.transcripts.find(t => t.id === r.transcriptId)).filter((t): t is Transcript => !!t);
  const events: Journey['events'] = [
    ...[...new Map(calls.map(t => [t.id, t])).values()].map(t => ({ at: t.date, kind: 'call' as const, label: t.title })),
    { at: deal.createdAt, kind: 'added' as const, label: '' },
    ...d.activity.filter(e => e.lineId === deal.id && e.kind === 'changed' && e.tag?.startsWith('stage ')).map(e => ({ at: e.at, kind: 'stage' as const, label: e.tag!.slice(6) })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const kids = new Map<string, Line[]>();
  for (const l of d.lines) if (l.parentId && !l.deletedAt) kids.set(l.parentId, [...(kids.get(l.parentId) ?? []), l]);
  const under = (id: string): Line[] => (kids.get(id) ?? []).flatMap(c => [c, ...under(c.id)]);
  const open = under(deal.id).filter(a => !done(d.schema, a));
  const due = (l: Line) => (typeof l.fields.due === 'string' ? l.fields.due : '9999');
  const ours = open.filter(a => a.fields.waitingOn !== 'client').sort((a, b) => due(a).localeCompare(due(b)) || a.order - b.order);
  return { stages, events, next: ours[0] ?? null, waiting: open.filter(a => a.fields.waitingOn === 'client') };
}

/** How many clients have each option of a select / multiselect field. */
export function breakdown(rows: ClientRow[], f: FieldDef): { label: string; color?: string; count: number }[] {
  return (f.options ?? []).map(o => ({ label: o.label, color: o.color, count: rows.filter(r => { const v = r.line.fields[f.key]; return Array.isArray(v) ? v.includes(o.value) : v === o.value; }).length }))
    .filter(x => x.count).sort((a, b) => b.count - a.count);
}
