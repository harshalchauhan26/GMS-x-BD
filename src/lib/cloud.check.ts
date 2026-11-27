// Run: npx tsx src/lib/cloud.check.ts
// The team-mode data layer against a fake Supabase client: what it loads, what it sends, what it holds back.
// (The database's own rules, supabase/schema.sql, are checked against a real project after setup.)
import assert from 'node:assert/strict';
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };

const ORG = '11111111-0000-4000-8000-000000000000', OWNER = 'aaaaaaaa-0000-4000-8000-000000000001', RIYA = 'bbbbbbbb-0000-4000-8000-000000000002';
const calls: { op: string; v?: any; filters?: any }[] = [];
let table: any[] = [];
const fake = {
  from(_t: string) {
    const q: any = { op: 'select', filters: {} };
    const b: any = {
      select: () => b, order: () => b,
      eq: (k: string, v: unknown) => { q.filters[k] = v; return b; },
      match: (m: object) => { Object.assign(q.filters, m); return b; },
      range: (a: number, z: number) => Promise.resolve({ data: table.filter(r => r.workspace_id === q.filters.workspace_id).slice(a, z + 1), error: null }),
      maybeSingle: () => Promise.resolve({ data: table.find(r => Object.entries(q.filters).every(([k, v]) => r[k] === v)) ?? null, error: null }),
      insert: (v: any) => { calls.push({ op: 'insert', v }); return Promise.resolve({ error: null }); },
      update: (v: any) => { q.op = 'update'; q.v = v; return b; },
      delete: () => { q.op = 'delete'; return b; },
      then: (res: any, rej: any) => { calls.push({ op: q.op, v: q.v, filters: q.filters }); return Promise.resolve({ error: null }).then(res, rej); },
    };
    return b;
  },
};
const cloud = await import('../data/cloud');
const { toRows, DATA_KINDS } = await import('./sync');
cloud.__setClient(fake);
const asOwner = () => cloud.useCloud.setState({ profile: { id: OWNER, org_id: ORG, email: 'o@x.com', name: 'Owner', role: 'owner', team_id: null }, people: [] });
asOwner();

// ---- load: rows become app data; the deal Riya owns stays hers
const deal = (id: string, owner: string, createdBy: string) => ({ id, parentId: null, type: 'deal', pipelineKey: 'outbound', stageKey: 'lead', order: 0, title: id, fields: { owner }, createdAt: '', updatedAt: '', createdBy });
table = [
  { workspace_id: 'w1', kind: 'line', id: 'd1', data: deal('d1', RIYA, RIYA), owner_id: RIYA, created_by: RIYA },
  { workspace_id: 'w1', kind: 'line', id: 'd2', data: deal('d2', OWNER, OWNER), owner_id: OWNER, created_by: OWNER },
  { workspace_id: 'w1', kind: 'comment', id: 'c1', data: { id: 'c1', lineId: 'd1', authorId: RIYA, body: 'hi', mentions: [], createdAt: '' }, owner_id: null, created_by: RIYA },
  { workspace_id: 'w1', kind: 'schema', id: 'schema', data: { v: 1 }, owner_id: null, created_by: OWNER },
];
const d = await cloud.cloudRepo.loadData('w1');
assert.deepEqual(d!.lines.map(l => l.id), ['d1', 'd2']); assert.equal(d!.comments.length, 1);
assert.deepEqual(await cloud.cloudRepo.loadSchema('w1'), { v: 1 });

// ---- nothing changed: nothing sent
calls.length = 0;
await cloud.writeRows('w1', toRows('w1', d!), DATA_KINDS);
assert.equal(calls.length, 0);

// ---- the owner edits Riya's deal, adds one, deletes the comment: one update, one insert (stamped with the owner), one delete
const next = { ...d!, lines: [{ ...d!.lines[0], title: 'edited by owner' }, d!.lines[1], deal('d3', OWNER, OWNER)], comments: [] };
await cloud.writeRows('w1', toRows('w1', next as any), DATA_KINDS);
const ins = calls.find(c => c.op === 'insert')!, upd = calls.find(c => c.op === 'update')!, del = calls.find(c => c.op === 'delete')!;
assert.deepEqual(ins.v.map((r: any) => [r.id, r.org_id, r.created_by, r.owner_id]), [['d3', ORG, OWNER, OWNER]]);
assert.deepEqual(upd.filters, { org_id: ORG, workspace_id: 'w1', kind: 'line', id: 'd1' }); assert.equal(upd.v.data.title, 'edited by owner');
assert.deepEqual(del.filters, { org_id: ORG, workspace_id: 'w1', kind: 'comment', id: 'c1' });
assert.ok(!calls.some(c => c.filters?.kind === 'schema'));                          // the settings row is never touched by a data save
// sending the same again: nothing (what was sent is remembered)
calls.length = 0;
await cloud.writeRows('w1', toRows('w1', next as any), DATA_KINDS);
assert.equal(calls.length, 0);

// ---- Riya (member): her own deal goes; the owner's deal she renumbered is held back, not sent
cloud.useCloud.setState({ profile: { id: RIYA, org_id: ORG, email: 'r@x.com', name: 'Riya', role: 'member', team_id: null } });
const hers = { ...next, lines: [{ ...next.lines[0], title: 'Riya again' }, { ...next.lines[1], order: 9 }, next.lines[2]] };
calls.length = 0;
const p = await cloud.writeRows('w1', toRows('w1', hers as any), DATA_KINDS);
assert.deepEqual(calls.map(c => c.op + ':' + (c.filters?.id ?? '')), ['update:d1']);
assert.deepEqual(p.refused.map(r => r.id), ['d2']);
// the publishable key + URL check: only Supabase projects
assert.ok(cloud.validProjectUrl('https://abcdefgh.supabase.co'));
assert.ok(cloud.validProjectUrl('https://growify-db.harshal.workers.dev'));                 // our own relay where supabase.co is blocked
assert.ok(!cloud.validProjectUrl('https://workers.dev') && !cloud.validProjectUrl('https://evil.workers.dev.example.com'));
for (const bad of ['http://abcdefgh.supabase.co', 'https://evil.example', 'https://abc.supabase.co.evil.com', 'https://abc.supabase.co/rest', 'javascript:alert(1)']) assert.ok(!cloud.validProjectUrl(bad), bad);
assert.throws(() => cloud.saveCloudConfig({ url: 'https://evil.example', anonKey: 'x'.repeat(40) }));
cloud.saveCloudConfig({ url: 'https://abcdefgh.supabase.co/', anonKey: 'sb_publishable_' + 'x'.repeat(30) });
assert.equal(cloud.cloudConfig()!.url, 'https://abcdefgh.supabase.co');
cloud.saveCloudConfig(null); assert.equal(cloud.cloudConfig(), null);

// ---- people from accounts
const m = cloud.toMember({ id: RIYA, org_id: ORG, email: 'riya.n@x.com', name: '', role: 'member', team_id: 't1' });
assert.equal(m.name, 'riya.n'); assert.equal(m.initials, 'R'); assert.equal(m.teamId, 't1');

// ---- the one-time copy: demo people become the owner, real ones stay
asOwner(); cloud.useCloud.setState({ people: [{ id: RIYA, org_id: ORG, email: 'r@x.com', name: 'Riya', role: 'member', team_id: null }] as any });
mem['bd.data.v2'] = JSON.stringify({ lines: [deal('L1', 'm2', 'm2'), deal('L2', RIYA, 'm1')], comments: [{ id: 'k1', lineId: 'L1', authorId: 'm3', body: 'x', mentions: [], createdAt: '' }], activity: [], attachments: [], transcripts: [], runs: [], rules: [], views: [], sections: [], members: [], intake: { autoRun: true, lastSync: null, team: [], createDeals: 'review' } });
calls.length = 0;
const n = await cloud.importLocalData({ workspaces: [{ id: 'w1', name: 'Growify BD', companyId: 'c1' }], companies: [{ id: 'c1' }] });
assert.ok(n > 0);
const sent = calls.filter(c => c.op === 'insert').flatMap(c => c.v);
const L1 = sent.find((r: any) => r.id === 'L1'), L2 = sent.find((r: any) => r.id === 'L2'), k1 = sent.find((r: any) => r.id === 'k1');
assert.equal(L1.owner_id, OWNER); assert.equal(L1.data.createdBy, OWNER);         // demo "m2" was not a person
assert.equal(L2.owner_id, RIYA); assert.equal(L2.data.createdBy, OWNER);          // a real account stays the owner
assert.equal(k1.data.authorId, OWNER);
assert.ok(sent.some((r: any) => r.kind === 'workspace' && r.workspace_id === '_org'));
console.log('cloud OK');
