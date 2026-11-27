// Team sync, the pure part: app data <-> database rows, what changed since the last sync, and what this person may send.
// No network here (see data/cloud.ts), so all of it is checkable.
import type { AppData, Line } from '../data/types';
import { Kind, mayDelete, mayWrite, Me, RowMeta } from './access';

export interface Row { workspace_id: string; kind: Kind; id: string; data: unknown; owner_id: string | null; created_by?: string }
/** What we last saw in the database for a row: its JSON and who owns / created it. */
export interface Seen { json: string; ownerId: string | null; createdBy: string | null }
export type Snapshot = Map<string, Seen>;
/** The kinds one data save covers: every list plus the intake settings (not the schema, workspaces or companies). */
export const DATA_KINDS: ReadonlySet<string> = new Set(['line', 'comment', 'attachment', 'activity', 'transcript', 'run', 'rule', 'view', 'section', 'intake']);
export const rowKey = (ws: string, kind: string, id: string) => `${ws}|${kind}|${id}`;

// app collections stored one row per item
export const LISTS = { line: 'lines', comment: 'comments', attachment: 'attachments', activity: 'activity', transcript: 'transcripts', run: 'runs', rule: 'rules', view: 'views', section: 'sections' } as const;
export type ListKind = keyof typeof LISTS;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A deal's owner as the database sees it: only real user ids (local demo ids like "m1" are not people there). */
export const ownerOf = (l: Pick<Line, 'fields'>) => (typeof l.fields.owner === 'string' && UUID.test(l.fields.owner) ? l.fields.owner : null);

/** Every row the app's data for one workspace is made of. */
export function toRows(ws: string, d: Pick<AppData, (typeof LISTS)[ListKind] | 'intake'>): Row[] {
  const rows: Row[] = [];
  for (const [kind, coll] of Object.entries(LISTS) as [ListKind, (typeof LISTS)[ListKind]][])
    for (const item of (d[coll] ?? []) as { id: string }[])
      rows.push({ workspace_id: ws, kind, id: item.id, data: item, owner_id: kind === 'line' ? ownerOf(item as Line) : null });
  rows.push({ workspace_id: ws, kind: 'intake', id: 'intake', data: d.intake, owner_id: null });
  return rows;
}

/** Rows back into app data. Unknown kinds are ignored. */
export function fromRows(rows: Pick<Row, 'kind' | 'data'>[]): Partial<AppData> {
  const out: Record<string, unknown[]> = Object.fromEntries(Object.values(LISTS).map(c => [c, []]));
  const d: Partial<AppData> = out as unknown as Partial<AppData>;
  for (const r of rows) {
    if (r.kind in LISTS) out[LISTS[r.kind as ListKind]].push(r.data);
    else if (r.kind === 'intake') d.intake = r.data as AppData['intake'];
  }
  return d;
}

export interface Plan { inserts: Row[]; updates: Row[]; deletes: Row[]; refused: Row[] }
/**
 * What to send: rows that are new or changed since the snapshot, and rows that disappeared. Rows this person may not
 * write (someone else's deal renumbered by a drag, say) are held back as `refused` instead of being sent and rejected.
 */
/** `kinds`: only rows of these kinds can be found missing (a data save must not delete the settings row, and so on). */
export function plan(ws: string, rows: Row[], seen: Snapshot, me: Me | undefined, kinds?: ReadonlySet<string>): Plan {
  const p: Plan = { inserts: [], updates: [], deletes: [], refused: [] };
  const here = new Set<string>();
  for (const r of rows) {
    const k = rowKey(ws, r.kind, r.id); here.add(k);
    const before = seen.get(k), json = JSON.stringify(r.data);
    if (before?.json === json) continue;
    const meta: RowMeta = { kind: r.kind, ownerId: r.owner_id, createdBy: before ? before.createdBy : me?.id ?? null };
    const existing: RowMeta | undefined = before && { kind: r.kind, ownerId: before.ownerId, createdBy: before.createdBy };
    if (!mayWrite(meta, me, existing)) { p.refused.push(r); continue; }
    (before ? p.updates : p.inserts).push(before ? r : { ...r, created_by: me?.id });
  }
  for (const [k, s] of seen) {
    const [w, kind, id] = k.split('|');
    if (w !== ws || here.has(k) || (kinds && !kinds.has(kind))) continue;
    const r: Row = { workspace_id: ws, kind: kind as Kind, id, data: null, owner_id: s.ownerId };
    (mayDelete({ kind: kind as Kind, ownerId: s.ownerId, createdBy: s.createdBy }, me) ? p.deletes : p.refused).push(r);
  }
  return p;
}

/** Record what the database now holds for a row (after our write, or a live update from someone else). */
export function remember(seen: Snapshot, ws: string, r: { kind: string; id: string; data: unknown; owner_id: string | null; created_by?: string | null }) {
  seen.set(rowKey(ws, r.kind, r.id), { json: JSON.stringify(r.data), ownerId: r.owner_id, createdBy: r.created_by ?? null });
}

/** A live update is our own write coming back when it matches what we last sent; applying it could undo a newer local edit. */
export const isEcho = (seen: Snapshot, ws: string, r: { kind: string; id: string; data: unknown }) =>
  seen.get(rowKey(ws, r.kind, r.id))?.json === JSON.stringify(r.data);
