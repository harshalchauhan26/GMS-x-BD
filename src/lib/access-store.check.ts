// Run: npx tsx src/lib/access-store.check.ts
// Everyone sees everything; only admins/owners, a deal's owner or its creator can change it. Live updates apply quietly.
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { useData } = await import('../data/store');
const { useUI } = await import('../store/ui');
await useData.getState().init();
const d = () => useData.getState();
const member = d().members.find(m => m.role === 'member')!, admin = d().members.find(m => m.role === 'admin')!;
const theirs = d().lines.find(l => l.type === 'deal' && l.fields.owner && l.fields.owner !== member.id)!;
const own = d().lines.find(l => l.type === 'deal' && l.fields.owner === member.id)!;
assert.ok(theirs && own, 'seed has deals for both');

// a member: sees every deal, cannot change someone else's, can change their own
useUI.getState().setMeId(member.id);
assert.equal(d().lines.filter(l => l.type === 'deal').length > 1, true);
d().updateLine(theirs.id, { title: 'hijacked' });
assert.notEqual(d().lines.find(l => l.id === theirs.id)!.title, 'hijacked');
assert.match(useUI.getState().notice ?? '', /Only the owner of this deal or an admin/);
for (const attempt of [() => d().setField(theirs.id, 'dealValue', 1), () => d().removeLine(theirs.id), () => d().moveLine(theirs.id, null)])
  attempt();
assert.ok(!d().lines.find(l => l.id === theirs.id)!.deletedAt); assert.notEqual(d().lines.find(l => l.id === theirs.id)!.fields.dealValue, 1);
d().updateLine(own.id, { title: 'my renamed deal' });
assert.equal(d().lines.find(l => l.id === own.id)!.title, 'my renamed deal');
// a deal the member creates is theirs to change, even if they assign it to someone else
const made = d().addLine({ type: 'deal', title: 'New lead', pipelineKey: 'outbound', stageKey: 'lead', fields: {} });
assert.equal(made.createdBy, member.id);
d().setField(made.id, 'owner', admin.id);
d().updateLine(made.id, { title: 'still mine to edit' });
assert.equal(d().lines.find(l => l.id === made.id)!.title, 'still mine to edit');
assert.equal(d().canEdit(theirs.id), false); assert.equal(d().canEdit(made.id), true);

// an admin can change anything
useUI.getState().setMeId(admin.id);
d().updateLine(theirs.id, { title: 'fixed by admin' });
assert.equal(d().lines.find(l => l.id === theirs.id)!.title, 'fixed by admin');

// live updates from teammates: added, changed, removed; intake settings too; nothing is sent back
const before = JSON.stringify(store);
d().applyRemote('line', 'remote1', { ...own, id: 'remote1', title: 'From a teammate' });
assert.equal(d().lines.find(l => l.id === 'remote1')!.title, 'From a teammate');
d().applyRemote('line', 'remote1', { ...own, id: 'remote1', title: 'Edited by a teammate' });
assert.equal(d().lines.filter(l => l.id === 'remote1').length, 1); assert.equal(d().lines.find(l => l.id === 'remote1')!.title, 'Edited by a teammate');
d().applyRemote('comment', 'rc', { id: 'rc', lineId: own.id, authorId: admin.id, body: 'live', mentions: [], createdAt: '' });
assert.ok(d().comments.some(c => c.id === 'rc'));
d().applyRemote('line', 'remote1', null);
assert.ok(!d().lines.some(l => l.id === 'remote1'));
d().applyRemote('intake', 'intake', { ...d().intake, autoRun: false, team: ['X'] });
assert.deepEqual(d().intake.team, ['X']);
d().applyRemote('nonsense', 'x', { id: 'x' });                                  // unknown kinds are ignored
assert.equal(JSON.stringify(store), before);                                   // applying a live update never writes
// ---- example calls: their deals are archived (hidden everywhere), and come back when restored
useUI.getState().setMeId(admin.id);
const [tA, tB] = d().addTranscripts([
  { source: 'upload', externalId: 'file:ex1', title: 'BD _ Example One x Growify', date: '2025-05-01', participants: [], text: 'x' },
  { source: 'upload', externalId: 'file:ex2', title: 'BD _ Real Client x Growify', date: '2025-05-02', participants: [], text: 'y' }]);
const exDeal = d().addLine({ type: 'deal', title: 'Example One', pipelineKey: 'outbound', stageKey: 'lead', fields: {} });
const realDeal = d().addLine({ type: 'deal', title: 'Real Client', pipelineKey: 'outbound', stageKey: 'lead', fields: {} });
d().addRun({ transcriptId: tA.id, lineId: exDeal.id, status: 'applied', changes: [] });
d().addRun({ transcriptId: tB.id, lineId: realDeal.id, status: 'applied', changes: [] });
assert.equal(d().setExample([tA.id], true), 1);
assert.equal(d().transcripts.find(x => x.id === tA.id)!.example, true);
assert.ok(d().lines.find(l => l.id === exDeal.id)!.deletedAt && d().lines.find(l => l.id === exDeal.id)!.archived);   // archived, restorable
assert.ok(!d().lines.find(l => l.id === realDeal.id)!.deletedAt);                                                         // other calls untouched
assert.equal(d().setExample([tA.id], false), 1);
assert.ok(!d().lines.find(l => l.id === exDeal.id)!.deletedAt); assert.equal(d().transcripts.find(x => x.id === tA.id)!.example, false);
console.log('access-store OK');
