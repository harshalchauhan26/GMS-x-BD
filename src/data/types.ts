import type { EntityKey } from '../config/schema';

/** One table for every tree node. Level styling comes from depth, not from type. */
export interface Line {
  id: string;
  parentId: string | null;
  type: EntityKey;
  pipelineKey: string | null;
  stageKey: string | null;
  order: number;
  title: string;
  fields: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  /** Set together with deletedAt when the line was archived rather than deleted; both live in Trash. */
  archived?: boolean;
  /** Who created it (a member id). With the owner, decides who besides admins may change it. */
  createdBy?: string;
}
export interface Member { id: string; name: string; role: 'owner' | 'admin' | 'member'; initials: string; bg: string; fg: string; email?: string; teamId?: string | null }
export interface SavedView { id: string; name: string; sectionId: string | null; config: import('../store/ui').ViewConfig; createdAt: string; deletedAt?: string | null }
export interface Section { id: string; name: string; deletedAt?: string | null }
export interface Comment { id: string; lineId: string; authorId: string; body: string; mentions: string[]; createdAt: string; deletedAt?: string | null }
/** kind: 'file' keeps metadata only (no upload backend yet), 'link' is a plain URL, 'chat' is an AI chat or artifact link. */
export interface Attachment { id: string; lineId: string; kind: 'file' | 'link' | 'chat'; name: string; url?: string; size?: number; createdAt: string }
/** One row in the Activity feed. `tag` is the short change label ("stage Won", "renamed", "assigned to X"). */
export interface ActivityEvent { id: string; at: string; actorId: string; lineId: string; kind: 'added' | 'changed' | 'comment' | 'deleted'; tag?: string; to?: string; mentions?: string[]; via?: 'agent' }
// ---- call intake: transcripts in, agent reads them, changes out
export interface Transcript {
  id: string; source: 'fireflies' | 'upload'; externalId?: string;
  title: string; date: string; participants: string[]; text: string; summary?: string;
  status: 'new' | 'processing' | 'done' | 'error'; error?: string; createdAt: string;
  /** Kept for reference but left out of the dashboard: hidden from lists and Insights, its deals archived. */
  example?: boolean;
}
/** A condition for the agent. builtin ones are understood by the prototype agent; custom ones are instructions for the real model. */
export interface AgentRule { id: string; name: string; enabled: boolean; instruction: string; starter?: boolean }
/** What the agent wants to do. `evidence` is the transcript line that justifies it, `rule` is the rule that fired. */
export type Op =
  | { kind: 'setStage'; lineId: string; stageKey: string; rule: string; evidence: string }
  | { kind: 'setField'; lineId: string; key: string; value: unknown; rule: string; evidence: string }
  | { kind: 'addAction'; parentId: string; title: string; due?: string; waitingOn?: 'client'; ownerId?: string; rule: string; evidence: string }
  | { kind: 'createDeal'; title: string; pipelineKey: string; stageKey: string; fields: Record<string, unknown>; comment?: string; actions?: { title: string; due?: string; waitingOn?: 'client'; ownerId?: string }[]; rule: string; evidence: string;
      /** values the model gave but a Growify person said (examples, other brands, projections): NOT applied, shown to the approver */
      heldBack?: { key: string; value: unknown; evidence: string; by: string }[] }
  | { kind: 'addComment'; lineId: string; body: string; rule: string; evidence: string };
export type Undo =
  | { kind: 'stage'; lineId: string; stageKey: string | null }
  | { kind: 'field'; lineId: string; key: string; value: unknown }
  | { kind: 'line'; lineId: string }
  | { kind: 'comment'; commentId: string };
export interface Change { op: Op; undo: Undo }
/** Something the agent wants to do that is held for a person: stage moves, overwrites, new deals. */
export interface Pending { op: Op; reason: string; state: 'pending' | 'approved' | 'rejected' }
export interface Run {
  id: string; transcriptId: string; at: string; status: 'applied' | 'undone' | 'nothing'; lineId: string | null; changes: Change[]; note?: string;
  pending?: Pending[]; insights?: { unanswered: string[]; risks: string[] };
}
export interface Intake { autoRun: boolean; lastSync: string | null; team: string[]; createDeals: 'review' | 'auto' | 'off'; autoImport?: boolean }
export interface AppData { lines: Line[]; members: Member[]; views: SavedView[]; sections: Section[]; comments: Comment[]; attachments: Attachment[]; activity: ActivityEvent[]; transcripts: Transcript[]; rules: AgentRule[]; runs: Run[]; intake: Intake }
