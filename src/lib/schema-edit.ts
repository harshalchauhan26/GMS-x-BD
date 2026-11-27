import { AppSchema, EntityKey, FieldDef, FieldType, groupPalette, Pipeline, Stage } from '../config/schema';
import type { Line } from '../data/types';

/**
 * Pure edits of the schema, used by the Settings modal. Each returns a new schema.
 * Keys are generated once and never change, so renaming a label can't touch stored data.
 */
const clone = <T,>(x: T): T => structuredClone(x);

export const camel = (label: string) => {
  const w = label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  return w.length ? w[0] + w.slice(1).map(x => x[0].toUpperCase() + x.slice(1)).join('') : 'item';
};
export const uniqueKey = (label: string, taken: string[]) => {
  const base = camel(label); let k = base, n = 2;
  while (taken.includes(k)) k = base + n++;
  return k;
};

export function moveBy<T>(arr: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return arr;
  const a = arr.slice(); [a[i], a[j]] = [a[j], a[i]];
  return a;
}

export const syncEntities = (s: AppSchema): AppSchema => ({
  ...s, entities: s.entities.map(e => ({ ...e, fields: s.fields.filter(f => f.appliesTo.includes(e.key)).map(f => f.key) })),
});

// ---------------------------------------------------------------- fields
export function addField(s: AppSchema, p: { label: string; type: FieldType; appliesTo: EntityKey[]; refType?: EntityKey }): AppSchema {
  const f: FieldDef = {
    key: uniqueKey(p.label, s.fields.map(x => x.key)), label: p.label.trim(), type: p.type, appliesTo: p.appliesTo, showOnLine: false,
    ...(['select', 'multiselect'].includes(p.type) ? { options: [] } : {}), ...(p.type === 'ref' ? { refType: p.refType ?? 'target' } : {}),
  };
  return syncEntities({ ...clone(s), fields: [...s.fields, f] });
}
export const updateField = (s: AppSchema, key: string, patch: Partial<FieldDef>): AppSchema =>
  syncEntities({ ...s, fields: s.fields.map(f => (f.key === key ? { ...f, ...patch } : f)) });

/** A field can be deleted when it is custom and nothing in the schema points at it. */
export const canDeleteField = (s: AppSchema, key: string) =>
  !s.fields.find(f => f.key === key)?.builtin && !Object.values(s.metrics).includes(key);
export const deleteField = (s: AppSchema, key: string): AppSchema =>
  canDeleteField(s, key) ? syncEntities({ ...s, fields: s.fields.filter(f => f.key !== key) }) : s;

export function addOption(f: FieldDef, label: string): FieldDef {
  const opts = f.options ?? [];
  const value = uniqueKey(label, opts.map(o => o.value));
  return { ...f, options: [...opts, { value, label: label.trim(), color: groupPalette[opts.length % groupPalette.length] }] };
}

// ---------------------------------------------------------------- pipelines
const stageKeys = (s: AppSchema) => s.pipelines.flatMap(p => p.stages.map(x => x.key));
const newStageKey = (s: AppSchema, label: string) => uniqueKey(label, stageKeys(s));

export function addPipeline(s: AppSchema, label: string, entity: 'deal' | 'action'): AppSchema {
  const taken = s.pipelines.map(p => p.key);
  const key = uniqueKey(label, taken);
  const mk = (l: string, color: string, kind: Stage['kind'], acc: Stage[]) => ({ key: uniqueKey(l, [...stageKeys(s), ...acc.map(x => x.key)]), label: l, color, kind });
  const stages: Stage[] = [];
  stages.push(mk(entity === 'deal' ? 'New' : 'To do', '#A39A8C', 'backlog', stages));
  stages.push(mk(entity === 'deal' ? 'Won' : 'Done', '#1E7656', 'won', stages));
  if (entity === 'deal') stages.push(mk('Lost', '#D9502B', 'lost', stages));
  return { ...s, pipelines: [...s.pipelines, { key, label: label.trim(), entity, stages }] };
}

export function duplicatePipeline(s: AppSchema, key: string): AppSchema {
  const src = s.pipelines.find(p => p.key === key); if (!src) return s;
  const copy: Pipeline = clone(src);
  copy.key = uniqueKey(src.label + ' copy', s.pipelines.map(p => p.key));
  copy.label = src.label + ' copy';
  const used = stageKeys(s);
  copy.stages = copy.stages.map(st => { const k = uniqueKey(st.label, used); used.push(k); return { ...st, key: k }; });
  return { ...s, pipelines: [...s.pipelines, copy] };
}

export const linesInPipeline = (lines: Line[], key: string) => lines.filter(l => l.pipelineKey === key).length;
export const linesInStage = (lines: Line[], pipelineKey: string, stageKey: string) => lines.filter(l => l.pipelineKey === pipelineKey && l.stageKey === stageKey).length;

/** Not the last pipeline of its entity, and no line (even in Trash) still sits in it. */
export const canDeletePipeline = (s: AppSchema, lines: Line[], key: string) => {
  const p = s.pipelines.find(x => x.key === key);
  return !!p && s.pipelines.filter(x => x.entity === p.entity).length > 1 && linesInPipeline(lines, key) === 0;
};
export const canDeleteStage = (s: AppSchema, lines: Line[], pipelineKey: string, stageKey: string) =>
  (s.pipelines.find(p => p.key === pipelineKey)?.stages.length ?? 0) > 1 && linesInStage(lines, pipelineKey, stageKey) === 0;

export const updatePipeline = (s: AppSchema, key: string, f: (p: Pipeline) => Pipeline): AppSchema =>
  ({ ...s, pipelines: s.pipelines.map(p => (p.key === key ? f(p) : p)) });
export const addStage = (s: AppSchema, pipelineKey: string, label: string): AppSchema =>
  updatePipeline(s, pipelineKey, p => ({ ...p, stages: [...p.stages, { key: newStageKey(s, label), label: label.trim(), color: groupPalette[p.stages.length % groupPalette.length], kind: 'open' }] }));
