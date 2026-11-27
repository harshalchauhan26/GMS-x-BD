// Who may change what. The same rules the database enforces (supabase/schema.sql), applied in the app so nobody is offered
// an edit the server would refuse, and so the local (single-computer) mode behaves the same way. Pure: no store imports.
import type { Line } from '../data/types';
import type { Role } from './roles';

export interface Me { id: string; role?: Role }
export const isStaff = (role?: Role) => role === 'owner' || role === 'admin';

/** Everyone sees every deal; only an admin/owner, the deal's owner or the person who created it can change it. */
export function canEditLine(line: Pick<Line, 'fields' | 'createdBy'> | undefined, me: Me | undefined): boolean {
  if (!me) return false;
  if (isStaff(me.role) || !line) return true;
  return line.fields.owner === me.id || line.createdBy === me.id;
}

export type Kind = 'line' | 'comment' | 'attachment' | 'activity' | 'transcript' | 'run' | 'rule' | 'intake' | 'schema' | 'view' | 'section' | 'workspace' | 'company';
export interface RowMeta { kind: Kind; ownerId: string | null; createdBy: string | null }

/** Mirrors the records policies: may this person write (add or change) this row? `existing` is the row as stored, if any. */
export function mayWrite(row: RowMeta, me: Me | undefined, existing?: RowMeta): boolean {
  if (!me) return false;
  if (isStaff(me.role)) return true;
  const mine = (r?: RowMeta) => !!r && (r.createdBy === me.id);
  switch (row.kind) {
    case 'line':
      return existing ? existing.ownerId === me.id || mine(existing) : row.ownerId === null || row.ownerId === me.id;
    case 'comment': case 'attachment': case 'view': case 'section':
      return existing ? mine(existing) : true;
    case 'activity':
      return !existing;                       // the log only grows
    default:
      return false;                           // settings, transcripts, agent runs, schema: admins only
  }
}
export function mayDelete(row: RowMeta, me: Me | undefined): boolean {
  if (!me) return false;
  if (isStaff(me.role)) return true;
  return ['comment', 'attachment', 'view', 'section'].includes(row.kind) && row.createdBy === me.id;
}
