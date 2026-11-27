// Pure role rules, no store imports.
export type Role = 'owner' | 'admin' | 'member';
/**
 * Permission rules:
 * - owner: everything, and the only role that can delete from Trash for good or hand out Owner
 * - admin: edit fields, pipelines, workspace settings and people (but not owners); sees everyone's changes
 * - member: works in the roadmap; settings are read-only; sees only their own changes and lines they own
 */
export function permsFor(role?: Role) {
  const staff = role === 'owner' || role === 'admin';
  return { role, manageSettings: staff, manageMembers: staff, assignOwner: role === 'owner', purge: role === 'owner', seeAll: staff };
}

/** Who may change a person's role. Only an owner can grant or take away Owner, and the last owner can't be demoted. */
export function canSetRole(actor: Role | undefined, target: Role, next: Role, ownerCount: number) {
  if (!permsFor(actor).manageMembers) return false;
  if (target === 'owner' || next === 'owner') return actor === 'owner' && !(target === 'owner' && next !== 'owner' && ownerCount < 2);
  return true;
}
export function canRemove(actor: Role | undefined, target: Role, ownerCount: number, isSelf: boolean) {
  if (!permsFor(actor).manageMembers || isSelf) return false;
  return target !== 'owner' || (actor === 'owner' && ownerCount > 1);
}
