import type { AppSchema, FieldDef, Pipeline } from '../config/schema';
import { useData } from '../data/store';
import type { Line, Member } from '../data/types';
import { useUI, ViewConfig } from '../store/ui';
import { buildTree, Tree, depthOf } from './tree';

/** Group / sort / filter / show. Everything is derived from the schema: no field is named here. */
export interface Opt { key: string; label: string }
export interface Group { value: string | null; label: string; color: string }
const FAINT = 'var(--faint)';

const bucketable = (f: FieldDef) => !f.hidden;
export const groupOptions = (schema: AppSchema, t: (k: any, v?: any) => string): Opt[] => [
  ...schema.fields.filter(f => bucketable(f) && ['select', 'person', 'ref', 'date'].includes(f.type)).map(f => ({ key: f.key, label: f.label })),
  { key: 'stage', label: t('menu.stage') },
  { key: 'type', label: t('menu.type') },
];
export const filterOptions = (schema: AppSchema, t: (k: any) => string): Opt[] => [
  ...schema.fields.filter(f => bucketable(f) && ['select', 'multiselect', 'person', 'ref', 'tags'].includes(f.type)).map(f => ({ key: f.key, label: f.label })),
  { key: 'stage', label: t('menu.stage') },
  { key: 'type', label: t('menu.type') },
];
export const sortOptions = (schema: AppSchema, t: (k: any) => string): Opt[] => [
  { key: 'manual', label: t('menu.sortManual') },
  { key: 'title', label: t('menu.sortTitle') },
  { key: 'stage', label: t('menu.stage') },
  ...schema.fields.filter(f => bucketable(f) && ['select', 'date', 'number', 'currency', 'percent', 'person'].includes(f.type)).map(f => ({ key: f.key, label: f.label })),
];
export const showOptions = (schema: AppSchema, t: (k: any) => string): Opt[] => [
  { key: 'stage', label: t('menu.stage') },
  ...schema.fields.filter(f => !f.hidden).map(f => ({ key: f.key, label: f.label })),
];

export const isShown = (cfg: Pick<ViewConfig, 'show'>, schema: AppSchema, key: string) =>
  cfg.show[key] ?? (key === 'stage' ? true : !!schema.fields.find(f => f.key === key)?.showOnLine);

// ---------------------------------------------------------------- values
const day = (s: unknown) => { const d = new Date(String(s)); return isNaN(+d) ? null : d; };
export function dateBucket(v: unknown): string | null {
  const d = day(v); if (!d) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.floor((+d - +today) / 864e5);
  return diff < 0 ? 'overdue' : diff < 7 ? 'week' : diff < 31 ? 'month' : 'later';
}

/** The single group value a line has for a group key (null = none). */
export function groupValue(l: Line, key: string, schema: AppSchema): string | null {
  if (key === 'none') return null;
  if (key === 'stage') return l.stageKey;
  if (key === 'type') return l.type;
  const f = schema.fields.find(x => x.key === key);
  const v = l.fields[key];
  if (!f || v === undefined || v === null || v === '') return null;
  return f.type === 'date' ? dateBucket(v) : Array.isArray(v) ? null : String(v);
}

/** Values a line has for filtering (arrays for multiselect/tags). */
export function filterValues(l: Line, key: string): string[] {
  if (key === 'stage') return l.stageKey ? [l.stageKey] : [];
  if (key === 'type') return [l.type];
  const v = l.fields[key];
  return Array.isArray(v) ? v.map(String) : v === undefined || v === null || v === '' ? [] : [String(v)];
}

/** Ordered groups for a key. A trailing "No ..." group is added; views hide it when empty. */
export function groupsFor(key: string, schema: AppSchema, members: Member[], lines: Line[], t: (k: any, v?: any) => string): Group[] {
  const none = (name: string): Group => ({ value: null, label: t('menu.noGroup', { name: name.toLowerCase() }), color: FAINT });
  if (key === 'none') return [];
  if (key === 'stage') {
    const seen = new Set<string>(); const out: Group[] = [];
    for (const p of schema.pipelines.filter(p => p.entity === 'deal')) for (const s of p.stages)
      if (!seen.has(s.key)) { seen.add(s.key); out.push({ value: s.key, label: s.label, color: s.color }); }
    return [...out, none(t('menu.stage'))];
  }
  if (key === 'type') return [...schema.entities.filter(e => e.key !== 'target').map(e => ({ value: e.key as string | null, label: e.label, color: FAINT })), none(t('menu.type'))];
  const f = schema.fields.find(x => x.key === key); if (!f) return [];
  if (f.type === 'select') return [...(f.options ?? []).map(o => ({ value: o.value as string | null, label: o.label, color: o.color ?? FAINT })), none(f.label)];
  if (f.type === 'person') return [...members.map(m => ({ value: m.id as string | null, label: m.name, color: m.fg })), none(f.label)];
  if (f.type === 'ref') return [...lines.filter(l => !l.deletedAt && l.type === f.refType).map(l => ({ value: l.id as string | null, label: l.title, color: FAINT })), none(f.label)];
  if (f.type === 'date') return [...(['overdue', 'week', 'month', 'later'] as const).map(b => ({ value: b as string | null, label: t('bucket.' + b), color: FAINT })), none(f.label)];
  return [];
}

/** Choices shown in the filter submenu. */
export function filterChoices(key: string, schema: AppSchema, members: Member[], lines: Line[], t: (k: any) => string): { value: string; label: string; color?: string }[] {
  if (key === 'stage') return groupsFor('stage', schema, members, lines, t as any).filter(g => g.value).map(g => ({ value: g.value!, label: g.label, color: g.color }));
  if (key === 'type') return schema.entities.filter(e => e.key !== 'target').map(e => ({ value: e.key, label: e.label }));
  const f = schema.fields.find(x => x.key === key); if (!f) return [];
  if (f.type === 'person') return members.map(m => ({ value: m.id, label: m.name }));
  if (f.type === 'ref') return lines.filter(l => !l.deletedAt && l.type === f.refType).map(l => ({ value: l.id, label: l.title }));
  if (f.type === 'tags') return [...new Set(lines.flatMap(l => (Array.isArray(l.fields[key]) ? (l.fields[key] as string[]) : [])))].map(v => ({ value: v, label: v }));
  return f.options ?? [];
}

// ---------------------------------------------------------------- filtering & sorting
export function matcher(cfg: Pick<ViewConfig, 'filters'>, search: string) {
  const q = search.trim().toLowerCase();
  const entries = Object.entries(cfg.filters).filter(([, v]) => v.length);
  return {
    active: !!q || entries.length > 0,
    test: (l: Line) =>
      (!q || l.title.toLowerCase().includes(q)) &&
      entries.every(([k, allowed]) => filterValues(l, k).some(v => allowed.includes(v))),
  };
}

const pipelineOf = (schema: AppSchema, l: Line): Pipeline | undefined => schema.pipelines.find(p => p.key === l.pipelineKey);

export function comparator(sort: string, schema: AppSchema, members: Member[], lines: Line[]): ((a: Line, b: Line) => number) | null {
  if (sort === 'manual') return null;
  const byId = new Map(lines.map(l => [l.id, l]));
  const key = (l: Line): string | number | null => {
    if (sort === 'title') return l.title.toLowerCase();
    if (sort === 'stage') return pipelineOf(schema, l)?.stages.findIndex(s => s.key === l.stageKey) ?? null;
    const f = schema.fields.find(x => x.key === sort); const v = l.fields[sort];
    if (!f || v === undefined || v === null || v === '') return null;
    if (f.type === 'select') return f.options?.findIndex(o => o.value === v) ?? null;
    if (f.type === 'person') return members.find(m => m.id === v)?.name ?? null;
    if (f.type === 'ref') return byId.get(String(v))?.title ?? null;
    return typeof v === 'number' ? v : String(v);
  };
  return (a, b) => {
    const x = key(a), y = key(b);
    if (x === y) return a.order - b.order;
    if (x === null) return 1;   // empties last
    if (y === null) return -1;
    return x < y ? -1 : 1;
  };
}

/** Tree for display: sorted, and filtered so a line shows when it or any descendant matches. */
export function buildViewTree(lines: Line[], cfg: Pick<ViewConfig, 'filters' | 'sort'>, search: string, schema: AppSchema, members: Member[]): Tree {
  const base = buildTree(lines);
  const m = matcher(cfg, search);
  const cmp = comparator(cfg.sort, schema, members, lines);
  const vis = new Map<string, boolean>();
  const visible = (l: Line): boolean => {
    if (!m.active) return true;
    if (vis.has(l.id)) return vis.get(l.id)!;
    const v = m.test(l) || (base.get(l.id) ?? []).some(visible);
    vis.set(l.id, v);
    return v;
  };
  const out: Tree = new Map();
  base.forEach((arr, pid) => { const a = arr.filter(visible); if (cmp) a.sort(cmp); out.set(pid, a); });
  return out;
}

/** Nested grouping of items by keys (first key outermost). Empty trailing group is dropped. */
export interface GroupNode { key: string; value: string | null; label: string; color: string; items: Line[]; children: GroupNode[]; path: { key: string; value: string | null }[] }
export function groupItems(items: Line[], keys: string[], schema: AppSchema, members: Member[], all: Line[], t: (k: any, v?: any) => string, path: GroupNode['path'] = []): GroupNode[] {
  const [key, ...rest] = keys.filter(k => k !== 'none');
  if (!key) return [];
  // child lines (actions) are grouped under their root deal's value, except for stage/type which are their own
  const byId = new Map(all.map(l => [l.id, l]));
  const rootOf = (l: Line) => { let r = l; while (r.parentId && byId.get(r.parentId)) r = byId.get(r.parentId)!; return r; };
  const own = key === 'stage' || key === 'type';
  return groupsFor(key, schema, members, all, t).map(g => {
    const mine = items.filter(l => groupValue(own ? l : rootOf(l), key, schema) === g.value);
    const p = [...path, { key, value: g.value }];
    return { key, value: g.value, label: g.label, color: g.color, items: mine, children: groupItems(mine, rest, schema, members, all, t, p), path: p };
  }).filter(g => g.value !== null || g.items.length > 0);
}

/** Set a line's group value (drop on a group / new line in a group). Date buckets and 'type' can't be assigned. */
export function applyGroup(id: string, key: string, value: string | null) {
  const d = useData.getState();
  if (key === 'none' || key === 'type') return;
  if (key === 'stage') {
    const l = d.lines.find(x => x.id === id);
    if (l && value && pipelineOf(d.schema, l)?.stages.some(s => s.key === value)) d.updateLine(id, { stageKey: value });
    return;
  }
  const f = d.schema.fields.find(x => x.key === key);
  if (f && ['select', 'person', 'ref'].includes(f.type)) d.setField(id, key, value);
}

/** Level selector: open everything, or only n levels deep. */
export function applyDepth(depth: ViewConfig['depth']) {
  const { lines } = useData.getState();
  const byId = new Map(lines.map(l => [l.id, l]));
  const tree = buildTree(lines);
  const n = depth === 'all' ? Infinity : depth === 'none' ? 0 : Number(depth);
  const collapsed: Record<string, boolean> = {};
  tree.forEach((kids, pid) => { if (pid && depthOf(byId, byId.get(pid)!) >= n) collapsed[pid] = true; });
  useUI.getState().setView({ depth });
  useUI.getState().setCollapsedMany(collapsed);
}
