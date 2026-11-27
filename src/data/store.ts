import { create } from 'zustand';
import { AppSchema, defaultSchema } from '../config/schema';
import { repo } from './repo';
import { emptyData, seedData } from './seed';
import type { ActivityEvent, AgentRule, AppData, Attachment, Comment, Intake, Line, Member, Run, SavedView, Section, Transcript } from './types';
import { canRemove, canSetRole, Role } from '../lib/roles';
import type { ViewConfig } from '../store/ui';
import { depthOf, retype, subtreeIds } from '../lib/tree';
import { defaultIntake, defaultRules } from '../lib/intake/rules';
import { migrateSchema } from '../lib/schema-migrate';
import type { OutlineNode } from '../lib/parse-outline';
import { useUI } from '../store/ui';
import { canEditLine } from '../lib/access';
import { LISTS } from '../lib/sync';

const meId = () => useUI.getState().meId;
/** While the agent applies changes, activity is tagged as the agent's. */
let viaAgent = false;
export function runAsAgent<T>(fn: () => T): T { viaAgent = true; try { return fn(); } finally { viaAgent = false; } }
const uid = () => Math.random().toString(36).slice(2, 10);
const now = () => new Date().toISOString();

interface DataState extends AppData {
  schema: AppSchema;
  ready: boolean;
  workspaceId: string;
  init: (ws?: string) => Promise<void>;
  setSchema: (patch: Partial<AppSchema>) => void;
  addLine: (p: Partial<Line> & Pick<Line, 'type' | 'title'>) => Line;
  updateLine: (id: string, patch: Partial<Omit<Line, 'id'>>) => void;
  setField: (id: string, key: string, value: unknown) => void;
  /** Soft delete (or archive) a line and everything under it; both go to Trash. */
  removeLine: (id: string, archived?: boolean) => void;
  /** Restore a trashed line with the rest of what was trashed with it. */
  restoreLine: (id: string) => void;
  /** Owner only: remove a trashed line, its subtree and its comments/attachments/activity for good. */
  purgeLine: (id: string) => void;
  purgeView: (id: string) => void;
  /** Owner only: remove the built-in placeholder deals, actions and targets (and anything under them) for good. Returns how many lines went. */
  removeSampleData: () => number;
  /** Create nested lines from a parsed outline in one go. Roots take `root`; deeper levels get their entity and pipeline from depth. */
  addTree: (nodes: OutlineNode[], root: { pipelineKey: string; stageKey: string; fields: Record<string, unknown> }) => string[];
  /** Re-parent and position a line. afterId: undefined = end, null = start, id = right after that sibling. Subtree is re-typed by depth. */
  moveLine: (id: string, parentId: string | null, afterId?: string | null) => void;
  swapOrder: (a: string, b: string) => void;
  saveView: (name: string, config: ViewConfig) => SavedView;
  updateView: (id: string, patch: Partial<Omit<SavedView, 'id'>>) => void;
  addSection: (name: string) => Section;
  updateSection: (id: string, patch: Partial<Omit<Section, 'id'>>) => void;
  deleteSection: (id: string) => void; // its views move out to the top level
  addTranscripts: (ts: Omit<Transcript, 'id' | 'createdAt' | 'status'>[]) => Transcript[];   // skips ones already seen (same source + externalId)
  updateTranscript: (id: string, patch: Partial<Omit<Transcript, 'id'>>) => void;
  removeTranscript: (id: string) => void;
  setRules: (rules: AgentRule[]) => void;
  addRun: (r: Omit<Run, 'id' | 'at'>) => Run;
  updateRun: (id: string, patch: Partial<Omit<Run, 'id'>>) => void;
  setIntake: (patch: Partial<Intake>) => void;
  removeComment: (id: string) => void;
  addMember: (name: string, role: Role) => Member | null;
  updateMember: (id: string, patch: { name?: string; role?: Role }) => boolean;
  removeMember: (id: string) => boolean;
  addComment: (lineId: string, authorId: string, body: string) => Comment;
  addAttachment: (a: Omit<Attachment, 'id' | 'createdAt'>) => void;
  removeAttachment: (id: string) => void;
  /** Team mode: a change someone else made arrives live. Applied as is, never sent back. data null = removed. */
  applyRemote: (kind: string, id: string, data: unknown | null) => void;
  /** Team mode: the company's people come from their accounts. */
  setMembers: (members: Member[]) => void;
  /** Mark calls as examples (hidden from the dashboard, their deals archived) or bring them back. Returns how many deals moved. */
  setExample: (transcriptIds: string[], example: boolean) => number;
  /** May the signed-in person change this line? Admins and owners anything; others what they own or created. */
  canEdit: (id: string) => boolean;
}

export const useData = create<DataState>((set, get) => {
  const persistData = () => { const { lines, members, views, sections, comments, attachments, activity, transcripts, rules, runs, intake, workspaceId } = get(); void repo.saveData(workspaceId, { lines, members, views, sections, comments, attachments, activity, transcripts, rules, runs, intake }); };
  /** Append to the activity feed (capped). Called by the mutations below, never by components. */
  const log = (e: Omit<ActivityEvent, 'id' | 'at' | 'actorId'>) =>
    set(s => ({ activity: [...s.activity, { id: uid(), at: now(), actorId: meId(), ...(viaAgent ? { via: 'agent' as const } : {}), ...e }].slice(-500) }));
  const persistSchema = () => void repo.saveSchema(get().workspaceId, get().schema);
  const isOwner = () => get().members.find(m => m.id === meId())?.role === 'owner';
  const mapLine = (id: string, f: (l: Line) => Line) => set(s => ({ lines: s.lines.map(l => (l.id === id ? f(l) : l)) }));
  const meNow = () => { const id = meId(); const m = get().members.find(x => x.id === id); return m ? { id, role: m.role } : undefined; };
  const editable = (id: string) => canEditLine(get().lines.find(l => l.id === id), meNow());
  /** The one place every edit of a deal or action passes: refuse, and say why, when it is not yours to change. */
  const guard = (id: string) => { if (editable(id)) return true; useUI.getState().notify('Only the owner of this deal or an admin can change it.'); return false; };

  return {
    lines: [], members: [], views: [], sections: [], comments: [], attachments: [], activity: [], transcripts: [], rules: [], runs: [], intake: defaultIntake(), schema: defaultSchema(), ready: false, workspaceId: 'w1',

    init: async (ws) => {
      const id = ws ?? get().workspaceId;
      set({ ready: false, workspaceId: id });
      const [s, d] = await Promise.all([repo.loadSchema(id), repo.loadData(id)]);
      const base = defaultSchema();
      // New default labels appear automatically; stored (renamed) ones win. Data is keyed by `key`, so renames never break it.
      // Defaults added in later versions (new fields) are appended to a stored schema; the user's own edits win.
      const schema = s ? {
        ...base, ...s,
        labels: { ...base.labels, ...s.labels }, metrics: { ...base.metrics, ...s.metrics },
        version: s.version,   // keep the stored version (possibly none), or the migration below would think it is already current
        fields: [...s.fields, ...base.fields.filter(f => !s.fields.some(x => x.key === f.key))],
        entities: s.entities.map(e => ({ ...e, fields: [...e.fields, ...(base.entities.find(b => b.key === e.key)?.fields ?? []).filter(k => !e.fields.includes(k))] })),
      } : base;
      // repair: a stored schema must still have every entity and at least one pipeline per pipeline-driven entity, or the UI has nothing to draw
      base.entities.forEach(e => { if (!schema.entities.some(x => x.key === e.key)) schema.entities.push(e); });
      (['deal', 'action'] as const).forEach(k => { if (!schema.pipelines.some(p => p.entity === k && p.stages.length)) schema.pipelines.push(...base.pipelines.filter(p => p.entity === k)); });
      const migrated = migrateSchema(schema, base);
      if (s && migrated !== schema) void repo.saveSchema(id, migrated);
      set({ schema: migrated, ...(id === 'w1' ? seedData() : emptyData()), ...(d ?? {}), ready: true }); // older saved data may lack views/sections
      if (d) {
        // older saved data: fill new intake settings, and replace the first-generation keyword rules with the current starter rules
        const rules = (d.rules ?? []).filter((r: AgentRule & { builtin?: string }) => !r.builtin);
        set({ intake: { ...defaultIntake(), ...d.intake }, rules: rules.some(r => r.starter) ? rules : [...defaultRules(), ...rules],
          // a read cannot survive a closed tab: anything left "processing" goes back to waiting, so "Read now" is offered again
          transcripts: (d.transcripts ?? []).map(t => (t.status === 'processing' ? { ...t, status: 'new' as const } : t)) });
      }
      if (!d) persistData();
      // the signed-in person must be one of the people here (after switching between local and team mode, say)
      if (!get().members.some(m => m.id === meId())) { const first = get().members.find(m => m.role === 'owner') ?? get().members[0]; if (first) useUI.getState().setMeId(first.id); }
    },

    setSchema: (patch) => { set(s => ({ schema: { ...s.schema, ...patch } })); persistSchema(); },

    addLine: (p) => {
      const siblings = get().lines.filter(l => l.parentId === (p.parentId ?? null) && l.type === p.type);
      const l: Line = {
        id: uid(), parentId: null, pipelineKey: null, stageKey: null, fields: {},
        order: siblings.length ? Math.max(...siblings.map(x => x.order)) + 1 : 0,
        createdAt: now(), updatedAt: now(), deletedAt: null, createdBy: meId(), ...p,
      };
      set(s => ({ lines: [...s.lines, l] })); log({ lineId: l.id, kind: 'added' }); persistData();
      return l;
    },
    updateLine: (id, patch) => {
      if (!guard(id)) return;
      const before = get().lines.find(l => l.id === id);
      mapLine(id, l => ({ ...l, ...patch, updatedAt: now() }));
      if (before && patch.title !== undefined && patch.title !== before.title && before.title) log({ lineId: id, kind: 'changed', tag: 'renamed' });
      if (before && patch.stageKey !== undefined && patch.stageKey !== before.stageKey) {
        const st = get().schema.pipelines.find(p => p.key === (patch.pipelineKey ?? before.pipelineKey))?.stages.find(x => x.key === patch.stageKey);
        log({ lineId: id, kind: 'changed', tag: `stage ${st?.label ?? patch.stageKey}` });
      }
      persistData();
    },
    setField: (id, key, value) => {
      if (!guard(id)) return;
      const before = get().lines.find(l => l.id === id);
      mapLine(id, l => ({ ...l, fields: { ...l.fields, [key]: value }, updatedAt: now() }));
      if (before && JSON.stringify(before.fields[key] ?? null) !== JSON.stringify(value ?? null)) {
        const f = get().schema.fields.find(x => x.key === key);
        if (f?.type === 'person' && value) log({ lineId: id, kind: 'changed', tag: `assigned to ${get().members.find(m => m.id === value)?.name ?? ''}`, to: String(value) });
        else if (f) log({ lineId: id, kind: 'changed', tag: `${f.label.toLowerCase()} changed` });
      }
      persistData();
    },
    removeLine: (id, archived = false) => {
      if (!guard(id)) return;
      const t = now(), ids = subtreeIds(get().lines, id);
      set(s => ({ lines: s.lines.map(l => (ids.has(l.id) && !l.deletedAt ? { ...l, deletedAt: t, archived } : l)) }));
      log({ lineId: id, kind: 'deleted' }); persistData();
    },
    restoreLine: (id) => {
      if (!guard(id)) return;
      const root = get().lines.find(l => l.id === id); if (!root?.deletedAt) return;
      const t = root.deletedAt, ids = subtreeIds(get().lines, id);
      set(s => ({ lines: s.lines.map(l => (ids.has(l.id) && l.deletedAt === t ? { ...l, deletedAt: null, archived: false } : l)) }));
      persistData();
    },
    purgeLine: (id) => {
      if (!isOwner()) return;
      const ids = subtreeIds(get().lines, id);
      set(s => ({
        lines: s.lines.filter(l => !ids.has(l.id)), comments: s.comments.filter(c => !ids.has(c.lineId)),
        attachments: s.attachments.filter(a => !ids.has(a.lineId)), activity: s.activity.filter(e => !ids.has(e.lineId)),
      }));
      persistData();
    },
    removeSampleData: () => {
      if (!isOwner()) return 0;
      // sample lines have fixed ids from seed.ts; real ones (typed, pasted or from calls) get random ids, so they never match
      const sample = new Set(seedData().lines.map(l => l.id));
      const ids = new Set<string>();
      get().lines.filter(l => sample.has(l.id)).forEach(l => subtreeIds(get().lines, l.id).forEach(x => ids.add(x)));
      const sampleComments = new Set(seedData().comments.map(c => c.id));
      set(s => ({
        lines: s.lines.filter(l => !ids.has(l.id)).map(l => (typeof l.fields.target === 'string' && ids.has(l.fields.target) ? { ...l, fields: { ...l.fields, target: null } } : l)),
        comments: s.comments.filter(c => !ids.has(c.lineId) && !sampleComments.has(c.id)),
        attachments: s.attachments.filter(a => !ids.has(a.lineId)), activity: s.activity.filter(e => !ids.has(e.lineId)),
      }));
      persistData();
      return ids.size;
    },
    purgeView: (id) => { if (!isOwner()) return; set(s => ({ views: s.views.filter(v => v.id !== id) })); persistData(); },
    addTree: (nodes, root) => {
      const s = get(), created: Line[] = [], rootIds: string[] = [];
      const base = Math.max(-1, ...s.lines.filter(l => l.parentId === null && l.type !== 'target' && !l.deletedAt).map(l => l.order));
      const walk = (n: OutlineNode, depth: number, parentId: string | null, order: number) => {
        const ent = s.schema.entities.find(e => e.level === depth && e.key !== 'target'); if (!ent) return;
        const pipe = depth === 0 ? s.schema.pipelines.find(p => p.key === root.pipelineKey) : s.schema.pipelines.find(p => p.entity === 'action');
        const l: Line = {
          id: uid(), parentId, type: ent.key, pipelineKey: pipe?.key ?? null, stageKey: depth === 0 ? root.stageKey : pipe?.stages[0].key ?? null,
          order, title: n.title, fields: depth === 0 ? { ...root.fields } : {}, createdAt: now(), updatedAt: now(), deletedAt: null, createdBy: meId(),
        };
        created.push(l); if (depth === 0) rootIds.push(l.id);
        n.children.forEach((c, i) => walk(c, depth + 1, l.id, i));
      };
      nodes.forEach((n, i) => walk(n, 0, null, base + 1 + i));
      set(st => ({ lines: [...st.lines, ...created] }));
      rootIds.forEach(id => log({ lineId: id, kind: 'added' }));
      persistData();
      return rootIds;
    },
    saveView: (name, config) => {
      const v: SavedView = { id: uid(), name, sectionId: null, config, createdAt: now(), deletedAt: null };
      set(s => ({ views: [...s.views, v] })); persistData();
      return v;
    },
    updateView: (id, patch) => { set(s => ({ views: s.views.map(v => (v.id === id ? { ...v, ...patch } : v)) })); persistData(); },
    addSection: (name) => {
      const x: Section = { id: uid(), name, deletedAt: null };
      set(s => ({ sections: [...s.sections, x] })); persistData();
      return x;
    },
    updateSection: (id, patch) => { set(s => ({ sections: s.sections.map(x => (x.id === id ? { ...x, ...patch } : x)) })); persistData(); },
    deleteSection: (id) => {
      set(s => ({ sections: s.sections.filter(x => x.id !== id), views: s.views.map(v => (v.sectionId === id ? { ...v, sectionId: null } : v)) }));
      persistData();
    },
    addTranscripts: (ts) => {
      const have = new Set(get().transcripts.filter(t => t.externalId).map(t => t.source + ':' + t.externalId));
      const made: Transcript[] = ts.filter(t => !t.externalId || !have.has(t.source + ':' + t.externalId))
        .map(t => ({ ...t, id: uid(), status: 'new' as const, createdAt: now() }));
      if (made.length) { set(s => ({ transcripts: [...made, ...s.transcripts] })); persistData(); }
      return made;
    },
    updateTranscript: (id, patch) => { set(s => ({ transcripts: s.transcripts.map(t => (t.id === id ? { ...t, ...patch } : t)) })); persistData(); },
    removeTranscript: (id) => { set(s => ({ transcripts: s.transcripts.filter(t => t.id !== id), runs: s.runs.filter(r => r.transcriptId !== id) })); persistData(); },
    setRules: (rules) => { set({ rules }); persistData(); },
    addRun: (r) => { const run: Run = { ...r, id: uid(), at: now() }; set(s => ({ runs: [run, ...s.runs] })); persistData(); return run; },
    updateRun: (id, patch) => { set(s => ({ runs: s.runs.map(r => (r.id === id ? { ...r, ...patch } : r)) })); persistData(); },
    setIntake: (patch) => { set(s => ({ intake: { ...s.intake, ...patch } })); persistData(); },
    removeComment: (id) => { set(s => ({ comments: s.comments.map(c => (c.id === id ? { ...c, deletedAt: now() } : c)) })); persistData(); },
    addMember: (name, role) => {
      const ms = get().members, me = ms.find(m => m.id === meId());
      if (!canSetRole(me?.role, 'member', role, ms.filter(m => m.role === 'owner').length)) return null;
      const tints = [['#FCEBDD', '#9A5012'], ['#DDF1E6', '#1E6B4F'], ['#E8EBF8', '#3245A8'], ['#F3E6F2', '#7A3576'], ['#F8EDD6', '#80530A']];
      const [bg, fg] = tints[ms.length % tints.length];
      const initials = name.trim().split(/\s+/).map(w => w[0]?.toUpperCase() ?? '').slice(0, 2).join('') || '?';
      const m: Member = { id: uid(), name: name.trim(), role, initials, bg, fg };
      set(s => ({ members: [...s.members, m] })); persistData();
      return m;
    },
    updateMember: (id, patch) => {
      const ms = get().members, me = ms.find(x => x.id === meId()), t = ms.find(x => x.id === id);
      if (!t || !me) return false;
      if (patch.role && patch.role !== t.role && !canSetRole(me.role, t.role, patch.role, ms.filter(m => m.role === 'owner').length)) return false;
      if (!patch.role && !(me.role !== 'member' || id === me.id)) return false;
      set(s => ({ members: s.members.map(m => (m.id === id ? { ...m, ...patch, ...(patch.name ? { initials: patch.name.trim().split(/\s+/).map(w => w[0]?.toUpperCase() ?? '').slice(0, 2).join('') || m.initials } : {}) } : m)) }));
      persistData();
      return true;
    },
    removeMember: (id) => {
      const ms = get().members, me = ms.find(x => x.id === meId()), t = ms.find(x => x.id === id);
      if (!t || !canRemove(me?.role, t.role, ms.filter(m => m.role === 'owner').length, id === meId())) return false;
      set(s => ({ members: s.members.filter(m => m.id !== id) })); persistData();
      return true;
    },
    addComment: (lineId, authorId, body) => {
      const mentions = get().members.filter(m => body.includes('@' + m.name)).map(m => m.id);
      const c: Comment = { id: uid(), lineId, authorId, body, mentions, createdAt: now(), deletedAt: null };
      set(s => ({ comments: [...s.comments, c] })); log({ lineId, kind: 'comment', mentions }); persistData();
      return c;
    },
    addAttachment: (a) => { set(s => ({ attachments: [...s.attachments, { ...a, id: uid(), createdAt: now() }] })); persistData(); },
    removeAttachment: (id) => { set(s => ({ attachments: s.attachments.filter(x => x.id !== id) })); persistData(); },
    swapOrder: (a, b) => {
      if (!guard(a) || !guard(b)) return;
      set(s => {
        const x = s.lines.find(l => l.id === a), y = s.lines.find(l => l.id === b);
        if (!x || !y) return s;
        return { lines: s.lines.map(l => (l.id === a ? { ...l, order: y.order } : l.id === b ? { ...l, order: x.order } : l)) };
      });
      persistData();
    },
    moveLine: (id, parentId, afterId) => {
      if (!guard(id)) return;
      set(s => {
        const lines = s.lines.map(l => ({ ...l }));
        const byId = new Map(lines.map(l => [l.id, l]));
        const me = byId.get(id);
        if (!me) return s;
        me.parentId = parentId;
        const sibs = lines.filter(l => !l.deletedAt && l.parentId === parentId && l.id !== id && l.type !== 'target').sort((a, b) => a.order - b.order);
        const at = afterId === undefined ? sibs.length : afterId === null ? 0 : sibs.findIndex(x => x.id === afterId) + 1;
        sibs.splice(at, 0, me);
        sibs.forEach((x, i) => { x.order = i; });
        const walk = (l: Line) => { retype(l, depthOf(byId, l), s.schema); lines.filter(c => c.parentId === l.id).forEach(walk); };
        walk(me);
        me.updatedAt = now();
        return { lines };
      });
      persistData();
    },
    applyRemote: (kind, id, data) => set(s => {
      if (kind === 'intake') return data ? { intake: data as Intake } : {};
      if (kind === 'schema') return data ? { schema: data as AppSchema } : {};
      const coll = (LISTS as Record<string, string>)[kind] as keyof AppData | undefined;
      if (!coll) return {};
      const arr = s[coll] as { id: string }[];
      if (data === null) return { [coll]: arr.filter(x => x.id !== id) } as Partial<DataState>;
      return { [coll]: arr.some(x => x.id === id) ? arr.map(x => (x.id === id ? data : x)) : [...arr, data] } as Partial<DataState>;
    }),
    setExample: (ids, example) => {
      const want = new Set(ids);
      set(s => ({ transcripts: s.transcripts.map(t => (want.has(t.id) ? { ...t, example } : t)) }));
      // the deals these calls created or updated go with them: archived (restorable from Trash), or restored
      const deals = [...new Set(get().runs.filter(r => want.has(r.transcriptId) && r.lineId && r.status !== 'undone').map(r => r.lineId!))];
      let moved = 0;
      for (const id of deals) {
        const l = get().lines.find(x => x.id === id); if (!l) continue;
        if (example && !l.deletedAt) { get().removeLine(id, true); moved++; }
        else if (!example && l.deletedAt && l.archived) { get().restoreLine(id); moved++; }
      }
      persistData();
      return moved;
    },
    setMembers: (members) => set({ members }),
    canEdit: (id) => editable(id),
  };
});

// ---- selectors (pure helpers, usable in any component) ----
export const liveLines = (lines: Line[]) => lines.filter(l => !l.deletedAt);
export const childrenOf = (lines: Line[], id: string | null) =>
  liveLines(lines).filter(l => l.parentId === id).sort((a, b) => a.order - b.order);

/** done/total over direct child lines. A child counts as done when its stage kind is 'won'. */
export function progressOf(lines: Line[], schema: AppSchema, id: string) {
  const kids = childrenOf(lines, id);
  const done = kids.filter(k => schema.pipelines.find(p => p.key === k.pipelineKey)?.stages.find(s => s.key === k.stageKey)?.kind === 'won').length;
  return { done, total: kids.length };
}

/** Items shown in Trash: trashed lines whose parent was not trashed with them, plus trashed saved views. */
export function trashCount(s: Pick<AppData, 'lines' | 'views'>) {
  const byId = new Map(s.lines.map(l => [l.id, l]));
  return s.lines.filter(l => l.deletedAt && !(l.parentId && byId.get(l.parentId)?.deletedAt === l.deletedAt)).length + s.views.filter(v => v.deletedAt).length;
}
