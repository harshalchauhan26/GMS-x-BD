import { runAsAgent, useData } from '../../data/store';
import type { Change, Op, Transcript } from '../../data/types';
import { getMeId } from '../me';
import { AgentModel, runAgent, callAgent, agentStatus } from './agent';
import { useUI } from '../../store/ui';
import { fetchFireflies, fromFireflies, getFireflies, listFireflies } from './fireflies';
import { useReading } from './progress';

type NewTranscript = Omit<Transcript, 'id' | 'createdAt' | 'status'>;

export const INTAKE_OFFLINE = 'AI reading runs on the intake server on the admin\'s computer, and this copy of the dashboard cannot reach it. Nothing was changed. Ask the admin to read it; the result shows up here live.';
/**
 * Before reading (and before "read again" undoes anything): can this copy of the dashboard reach the intake server?
 * The hosted site cannot, so it says so and changes nothing. Stand-in models (tests) skip the check.
 */
export async function intakeUp(model: AgentModel = callAgent): Promise<boolean> {
  if (model !== callAgent || (await agentStatus()).reachable) return true;
  useUI.getState().notify(INTAKE_OFFLINE);
  return false;
}
const store = () => useData.getState();

type ActionSpec = { title: string; due?: string; waitingOn?: 'client'; ownerId?: string };

/** Apply operations through the normal store actions (so activity, ordering and typing all behave), recording how to undo each. */
export function applyOps(ops: Op[]): Change[] {
  const changes: Change[] = [];
  const addAction = (parentId: string, a: ActionSpec, rule: string, evidence: string) => {
    const s = store(), parent = s.lines.find(l => l.id === parentId), pipe = s.schema.pipelines.find(p => p.entity === 'action');
    if (!parent || !pipe) return;
    const owner = a.ownerId ?? (typeof parent.fields.owner === 'string' ? parent.fields.owner : undefined);
    const n = s.addLine({ type: 'action', title: a.title, parentId, pipelineKey: pipe.key, stageKey: pipe.stages[0].key,
      fields: { ...(a.due ? { due: a.due } : {}), ...(owner ? { owner } : {}), ...(a.waitingOn ? { waitingOn: a.waitingOn } : {}) } });
    s.moveLine(n.id, parentId);
    changes.push({ op: { kind: 'addAction', parentId, ...a, rule, evidence }, undo: { kind: 'line', lineId: n.id } });
  };
  const addComment = (lineId: string, body: string, rule: string, evidence: string) => {
    const c = store().addComment(lineId, getMeId(), 'Agent: ' + body);
    changes.push({ op: { kind: 'addComment', lineId, body, rule, evidence }, undo: { kind: 'comment', commentId: c.id } });
  };

  runAsAgent(() => {
    for (const op of ops) {
      const s = store();
      if (op.kind === 'createDeal') {
        const d = s.addLine({ type: 'deal', title: op.title, pipelineKey: op.pipelineKey, stageKey: op.stageKey, fields: op.fields });
        changes.push({ op, undo: { kind: 'line', lineId: d.id } });
        if (op.comment) addComment(d.id, op.comment, op.rule, op.evidence);
        for (const a of op.actions ?? []) addAction(d.id, a, op.rule, op.evidence);
        continue;
      }
      const line = s.lines.find(l => l.id === (op.kind === 'addAction' ? op.parentId : op.lineId));
      if (!line || line.deletedAt) continue;
      if (op.kind === 'setStage') {
        changes.push({ op, undo: { kind: 'stage', lineId: line.id, stageKey: line.stageKey } });
        s.updateLine(line.id, { stageKey: op.stageKey });
      } else if (op.kind === 'setField') {
        changes.push({ op, undo: { kind: 'field', lineId: line.id, key: op.key, value: line.fields[op.key] ?? null } });
        s.setField(line.id, op.key, op.value);
      } else if (op.kind === 'addAction') addAction(line.id, op, op.rule, op.evidence);
      else addComment(line.id, op.body, op.rule, op.evidence);
    }
  });
  return changes;
}

/** Reverse changes, last first. */
export function undoChanges(changes: Change[]) {
  for (const { undo } of [...changes].reverse()) {
    const s = store();
    if (undo.kind === 'stage') s.updateLine(undo.lineId, { stageKey: undo.stageKey });
    else if (undo.kind === 'field') s.setField(undo.lineId, undo.key, undo.value);
    else if (undo.kind === 'line') s.removeLine(undo.lineId);
    else s.removeComment(undo.commentId);
  }
}

export async function processTranscript(id: string, model: AgentModel = callAgent) {
  const t = store().transcripts.find(x => x.id === id);
  if (!t || !(await intakeUp(model))) return;
  store().updateTranscript(id, { status: 'processing', error: undefined });
  try {
    const s = store();
    // live progress for the bar ("part 3 of 11 · about 2 min left"); cleared when the read ends either way
    const res = await runAgent(t, { lines: s.lines, schema: s.schema, members: s.members, rules: s.rules, intake: s.intake }, model,
      p => useReading.getState().set(id, p));
    const changes = applyOps(res.ops);
    store().addRun({
      transcriptId: id, lineId: res.lineId ?? (changes[0]?.undo.kind === 'line' && changes[0].op.kind === 'createDeal' ? changes[0].undo.lineId : null),
      status: changes.length ? 'applied' : 'nothing', changes, note: res.note,
      ...(res.pending.length ? { pending: res.pending } : {}), ...(res.insights ? { insights: res.insights } : {}),
    });
    store().updateTranscript(id, { status: 'done' });
  } catch (e) {
    store().updateTranscript(id, { status: 'error', error: e instanceof Error ? e.message : 'The agent failed.' });
  } finally { useReading.getState().clear(id); }
}

export function undoRun(runId: string) {
  const run = store().runs.find(r => r.id === runId);
  if (!run || run.status !== 'applied') return;
  undoChanges(run.changes);
  store().updateRun(runId, { status: 'undone' });
}

/** A person approves or rejects something the agent held back. Approving applies it and adds it to the run's undo list. */
export function resolvePending(runId: string, index: number, approve: boolean) {
  const run = store().runs.find(r => r.id === runId);
  const p = run?.pending?.[index];
  if (!run || !p || p.state !== 'pending') return;
  const pending = run.pending!.map((x, i) => (i === index ? { ...x, state: approve ? ('approved' as const) : ('rejected' as const) } : x));
  if (!approve) return store().updateRun(runId, { pending });
  const added = applyOps([p.op]);
  const newDeal = added.find(c => c.op.kind === 'createDeal');
  store().updateRun(runId, {
    pending, changes: [...run.changes, ...added], status: run.status === 'undone' ? 'undone' : 'applied',
    ...(newDeal && newDeal.undo.kind === 'line' ? { lineId: newDeal.undo.lineId } : {}),
  });
}

/**
 * Approve or reject everything waiting in these runs in one go. A proposed new deal whose name matches a live deal (including one
 * this batch just made) is left for a person, so one click never makes duplicate clients. Undone runs are skipped.
 */
export function resolveAll(runIds: string[], approve: boolean): { done: number; left: number } {
  const norm = (x: string) => x.trim().toLowerCase();
  let done = 0, left = 0;
  for (const id of runIds) {
    const r = store().runs.find(x => x.id === id);
    if (!r || r.status === 'undone') continue;
    (r.pending ?? []).forEach((p, i) => {
      if (p.state !== 'pending') return;
      if (approve && p.op.kind === 'createDeal') {
        const name = norm(p.op.title);
        if (store().lines.some(l => l.type === 'deal' && !l.deletedAt && norm(l.title) === name)) { left++; return; }
      }
      resolvePending(r.id, i, approve); done++;
    });
  }
  return { done, left };
}

/** Re-reading a call first takes back what the last read did, so comments and actions are not doubled. */
export async function rerun(transcriptId: string, model: AgentModel = callAgent) {
  if (!(await intakeUp(model))) return;
  store().runs.filter(r => r.transcriptId === transcriptId && r.status === 'applied').forEach(r => undoRun(r.id));
  await processTranscript(transcriptId, model);
}

/** New transcripts from any source enter here. With auto-run on, the agent reads each one straight away. */
export async function ingest(ts: NewTranscript[], model: AgentModel = callAgent): Promise<Transcript[]> {
  const made = store().addTranscripts(ts);
  if (store().intake.autoRun && made.length && await intakeUp(model)) for (const t of made) await processTranscript(t.id, model);
  return made;
}

// Fireflies' free API plan allows 30 requests a minute (Pro 60): one call's text every ~2.1s stays inside it
const FF_PACE_MS = 2100;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
export interface Progress { done: number; total: number; title?: string }
interface ImportOpts { read?: boolean; onProgress?: (p: Progress) => void; paceMs?: number }

/**
 * Import chosen Fireflies calls (by id) into the dashboard, paced for Fireflies' rate limit. Already-imported ones are skipped.
 * read: true reads them with the agent afterwards; false only imports; by default it follows "read automatically".
 * If Fireflies refuses partway (rate limit, daily cap), what was imported so far stays and the error says how far it got.
 */
export async function importFireflies(ids: string[], opts: ImportOpts = {}, model: AgentModel = callAgent): Promise<number> {
  const known = new Set(store().transcripts.filter(t => t.source === 'fireflies').map(t => t.externalId!));
  const todo = [...new Set(ids)].filter(x => !known.has(x)), made: string[] = [];
  for (let i = 0; i < todo.length; i++) {
    if (i) await wait(opts.paceMs ?? FF_PACE_MS);
    try {
      const t = fromFireflies(await getFireflies(todo[i]));
      made.push(...store().addTranscripts([t]).map(x => x.id));
      opts.onProgress?.({ done: i + 1, total: todo.length, title: t.title });
    } catch (e) {
      throw new Error(`Imported ${made.length} of ${todo.length}, then Fireflies stopped: ${e instanceof Error ? e.message : 'unknown error'}. Run it again later to continue.`);
    }
  }
  if (opts.read ?? store().intake.autoRun) await readTranscripts(made, undefined, model);
  return made.length;
}

/** Every call in the Fireflies account that is not in the dashboard yet (up to 1,000 per run), imported without reading by default. */
export async function importAllFireflies(opts: ImportOpts = {}, model: AgentModel = callAgent): Promise<number> {
  const ids: string[] = [];
  for (let skip = 0; skip < 1000; skip += 50) {
    const page = await listFireflies(skip, 50);
    ids.push(...page.map(p => p.id));
    if (page.length < 50) break;
    await wait(opts.paceMs ?? FF_PACE_MS);
  }
  return importFireflies(ids, { read: false, ...opts }, model);
}

/** Read calls with the agent one after another. Waiting or failed calls are read; already-read ones are read again. */
export async function readTranscripts(ids: string[], onProgress?: (p: Progress) => void, model: AgentModel = callAgent): Promise<void> {
  const list = ids.map(id => store().transcripts.find(t => t.id === id)).filter((t): t is Transcript => !!t && t.status !== 'processing');
  if (list.length && !(await intakeUp(model))) throw new Error(INTAKE_OFFLINE);
  for (let i = 0; i < list.length; i++) {
    onProgress?.({ done: i, total: list.length, title: list[i].title });
    if (list[i].status === 'done') await rerun(list[i].id, model); else await processTranscript(list[i].id, model);
  }
  onProgress?.({ done: list.length, total: list.length });
}

export async function syncFireflies(model: AgentModel = callAgent): Promise<number> {
  const known = new Set(store().transcripts.filter(t => t.source === 'fireflies').map(t => t.externalId!));
  const made = await ingest(await fetchFireflies(known), model);
  store().setIntake({ lastSync: new Date().toISOString() });
  return made.length;
}
