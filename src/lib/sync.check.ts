// Run: npx tsx src/lib/sync.check.ts
// Team sync: what gets sent to the database, what is held back by permissions, and that our own writes are not re-applied.
import assert from 'node:assert/strict';
import { canEditLine, mayDelete, mayWrite } from './access';
import { fromRows, isEcho, ownerOf, plan, remember, rowKey, Snapshot, toRows } from './sync';
import type { AppData, Line } from '../data/types';

const ADMIN = 'aaaaaaaa-0000-4000-8000-000000000001', RIYA = 'bbbbbbbb-0000-4000-8000-000000000002', VIK = 'cccccccc-0000-4000-8000-000000000003';
const admin = { id: ADMIN, role: 'admin' as const }, riya = { id: RIYA, role: 'member' as const }, vik = { id: VIK, role: 'member' as const };
const L = (id: string, owner: string | null, createdBy?: string): Line => ({ id, parentId: null, type: 'deal', pipelineKey: 'outbound', stageKey: 'lead', order: 0, title: id, fields: owner ? { owner } : {}, createdAt: '', updatedAt: '', createdBy });
const data = (lines: Line[], extra: Partial<AppData> = {}) => ({ lines, comments: [], attachments: [], activity: [], transcripts: [], runs: [], rules: [], views: [], sections: [], intake: { autoRun: false, lastSync: null, team: [], createDeals: 'review' as const }, ...extra }) as AppData;

// ---- who may edit a deal: admins all; members their own or what they created; everyone can see
assert.ok(canEditLine(L('d', VIK), admin));
assert.ok(canEditLine(L('d', RIYA), riya)); assert.ok(canEditLine(L('d', VIK, RIYA), riya));
assert.ok(!canEditLine(L('d', VIK), riya)); assert.ok(!canEditLine(L('d', null), riya));
assert.ok(!canEditLine(L('d', RIYA), undefined));
// rows: members add their own deals and comments; never settings, transcripts or runs; deletes only their own comments/views
assert.ok(mayWrite({ kind: 'line', ownerId: RIYA, createdBy: RIYA }, riya));
assert.ok(!mayWrite({ kind: 'line', ownerId: VIK, createdBy: RIYA }, riya));                   // cannot create a deal for someone else
assert.ok(mayWrite({ kind: 'line', ownerId: VIK, createdBy: null }, riya, { kind: 'line', ownerId: VIK, createdBy: RIYA })); // but can edit one they created
assert.ok(!mayWrite({ kind: 'line', ownerId: RIYA, createdBy: null }, riya, { kind: 'line', ownerId: VIK, createdBy: VIK })); // nor take over someone's deal
for (const k of ['transcript', 'run', 'rule', 'intake', 'schema', 'workspace'] as const) assert.ok(!mayWrite({ kind: k, ownerId: null, createdBy: null }, riya), k);
assert.ok(mayWrite({ kind: 'activity', ownerId: null, createdBy: null }, riya)); assert.ok(!mayWrite({ kind: 'activity', ownerId: null, createdBy: null }, riya, { kind: 'activity', ownerId: null, createdBy: RIYA }));
assert.ok(mayDelete({ kind: 'comment', ownerId: null, createdBy: RIYA }, riya)); assert.ok(!mayDelete({ kind: 'comment', ownerId: null, createdBy: VIK }, riya));
assert.ok(!mayDelete({ kind: 'line', ownerId: RIYA, createdBy: RIYA }, riya));                 // deals are trashed (an update), never deleted by members

// ---- rows round trip
assert.equal(ownerOf(L('x', 'm1')), null); assert.equal(ownerOf(L('x', RIYA)), RIYA);       // demo ids are not people in the database
const d0 = data([L('d1', RIYA, RIYA), L('d2', VIK, VIK)], { comments: [{ id: 'c1', lineId: 'd1', authorId: RIYA, body: 'hi', mentions: [], createdAt: '' }] });
const rows = toRows('w1', d0);
assert.deepEqual(rows.map(r => r.kind + ':' + r.id), ['line:d1', 'line:d2', 'comment:c1', 'intake:intake']);
assert.equal(rows[0].owner_id, RIYA);
const back = fromRows(rows);
assert.deepEqual(back.lines, d0.lines); assert.deepEqual(back.comments, d0.comments); assert.deepEqual(back.intake, d0.intake);

// ---- planning a sync
const seen: Snapshot = new Map();
for (const r of rows) remember(seen, 'w1', { ...r, created_by: r.kind === 'line' ? (r.data as Line).createdBy : RIYA });
assert.deepEqual(plan('w1', rows, seen, riya), { inserts: [], updates: [], deletes: [], refused: [] });   // nothing changed
// Riya renames her deal, drags so Vik's deal is renumbered, adds a deal and a comment
const d1 = data([{ ...L('d1', RIYA, RIYA), title: 'renamed' }, { ...L('d2', VIK, VIK), order: 5 }, L('d3', RIYA)], { comments: [...d0.comments, { id: 'c2', lineId: 'd2', authorId: RIYA, body: 'nice', mentions: [], createdAt: '' }] });
const p = plan('w1', toRows('w1', d1), seen, riya);
assert.deepEqual(p.updates.map(r => r.id), ['d1']);
assert.deepEqual(p.inserts.map(r => r.id), ['d3', 'c2']);
assert.ok(p.inserts.every(r => r.created_by === RIYA));                                      // the database checks this
assert.deepEqual(p.refused.map(r => r.id), ['d2']);                                          // Vik's deal: held back, not sent and rejected
// the same changes by an admin all go through
assert.deepEqual(plan('w1', toRows('w1', d1), seen, admin).refused, []);
// deleting: Riya's own comment goes; she cannot delete Vik's deal
const d2 = data([L('d1', RIYA, RIYA)]);
const pd = plan('w1', toRows('w1', d2), seen, riya);
assert.deepEqual(pd.deletes.map(r => r.id), ['c1']); assert.deepEqual(pd.refused.map(r => r.id), ['d2']);
// a data save never deletes rows of other kinds (the schema row is not in the data)
remember(seen, 'w1', { kind: 'schema', id: 'schema', data: {}, owner_id: null, created_by: ADMIN });
const { DATA_KINDS } = await import('./sync');
assert.ok(!plan('w1', toRows('w1', d1), seen, admin, DATA_KINDS).deletes.some(r => r.kind === 'schema'));
assert.ok(plan('w1', toRows('w1', d1), seen, admin).deletes.some(r => r.kind === 'schema'));   // without the scope it would be
// other workspaces are never touched
assert.deepEqual(plan('w2', [], seen, admin).deletes, []);

// ---- live updates: our own write coming back is skipped; someone else's change is applied
remember(seen, 'w1', { kind: 'line', id: 'd1', data: { ...L('d1', RIYA, RIYA), title: 'renamed' }, owner_id: RIYA, created_by: RIYA });
assert.ok(isEcho(seen, 'w1', { kind: 'line', id: 'd1', data: { ...L('d1', RIYA, RIYA), title: 'renamed' } }));
assert.ok(!isEcho(seen, 'w1', { kind: 'line', id: 'd1', data: { ...L('d1', RIYA, RIYA), title: 'changed by admin' } }));
assert.equal(seen.get(rowKey('w1', 'line', 'd1'))!.createdBy, RIYA);
console.log('sync OK');
