// npx tsx src/lib/insights.check.ts
import assert from 'node:assert/strict';
import { defaultSchema } from '../config/schema';
import type { Line, Run, Transcript } from '../data/types';
import { breakdown, computeInsights, discoveryFields, journey } from './insights';

const schema = defaultSchema();
const L = (id: string, p: Partial<Line>): Line => ({ id, parentId: null, type: 'deal', pipelineKey: 'outbound', stageKey: 'propdue', order: 0, title: id, fields: {}, createdAt: '', updatedAt: '', ...p });
const lines: Line[] = [
  L('d1', { title: 'Brand A', fields: { services: ['seo', 'website'], platform: 'shopify', dealValue: 100000 } }),
  L('d2', { title: 'Brand B', stageKey: 'pitched', fields: { services: ['seo'] } }),
  L('d3', { title: 'Seed deal' }),                                                           // no call: only in "all"
  L('a1', { parentId: 'd1', type: 'action', pipelineKey: 'actions', stageKey: 'todo', fields: { due: '2025-01-01' } }),
  L('a2', { parentId: 'd1', type: 'action', pipelineKey: 'actions', stageKey: 'todo', fields: { waitingOn: 'client' } }),
  L('s1', { parentId: 'a1', type: 'subaction', pipelineKey: 'actions', stageKey: 'done' }),  // done: not counted
  L('a3', { parentId: 'd2', type: 'action', pipelineKey: 'actions', stageKey: 'todo', deletedAt: 'x' }),
];
const transcripts = [{ id: 't1', date: '2025-05-27' }, { id: 't2', date: '2025-08-01' }, { id: 't3', date: '2025-09-01' }].map(t => ({ ...t, status: 'done' })) as Transcript[];
const runs: Run[] = [
  { id: 'r1', transcriptId: 't1', at: '', status: 'applied', lineId: 'd1', changes: [], insights: { unanswered: ['q1', 'q2'], risks: ['comparing agencies'] } },
  { id: 'r2', transcriptId: 't2', at: '', status: 'applied', lineId: 'd2', changes: [], pending: [{ op: { kind: 'addComment', lineId: 'd2', body: '', rule: '', evidence: '' }, reason: '', state: 'pending' }] },
  { id: 'r3', transcriptId: 't3', at: '', status: 'undone', lineId: 'd3', changes: [] },     // undone runs do not count
];
const ins = computeInsights({ lines, runs, transcripts, schema }, 'calls', '2025-06-01');
assert.deepEqual(ins.rows.map(r => r.line.title), ['Brand B', 'Brand A']);                 // latest call first
const a = ins.rows.find(r => r.line.id === 'd1')!;
assert.equal(a.ours, 1); assert.equal(a.theirs, 1); assert.equal(a.overdue, 1);
assert.deepEqual(a.flags, ['comparing agencies']); assert.equal(a.lastCall, '2025-05-27');
assert.equal(a.discovery.total, discoveryFields(schema).length); assert.equal(a.discovery.filled, 2);   // services + platform answer questions; deal value does not
assert.equal(a.unanswered, a.discovery.total - 2);                                         // live from empty fields, not from the run
assert.equal(ins.rows.find(r => r.line.id === 'd2')!.ours, 0);                             // deleted action ignored
assert.deepEqual(ins.flow, { calls: 3, read: 3, review: 1, loaded: 2 });
assert.equal(ins.kpi.value, 100000); assert.equal(ins.kpi.overdue, 1);
assert.deepEqual(ins.byStage.map(s => s.count), [1, 1]);
const svc = breakdown(ins.rows, schema.fields.find(f => f.key === 'services')!);
assert.equal(svc[0].count, 2); assert.equal(svc.length, 2);
assert.equal(computeInsights({ lines, runs, transcripts, schema }, 'all').rows.length, 3);

// journey: where a client is on its pipeline, what happened, what is next
const activity = [{ id: 'e1', at: '2025-06-02T10:00:00Z', actorId: 'm1', lineId: 'd1', kind: 'changed' as const, tag: 'stage Proposal due' }];
const j = journey({ ...lines[0], createdAt: '2025-05-28T09:00:00Z' }, { lines, runs, transcripts, activity, schema });
const st = j.stages.map(s => s.state);
assert.equal(j.stages.find(s => s.state === 'current')!.key, 'propdue');
assert.deepEqual(st.slice(0, st.indexOf('current')).every(s => s === 'done'), true); assert.ok(st.slice(st.indexOf('current') + 1).every(s => s === 'todo'));
assert.ok(!j.stages.some(s => s.key === 'lost'));                                          // Lost only appears when the deal is lost
assert.deepEqual(j.events.map(e => e.kind), ['call', 'added', 'stage']);                   // oldest first
assert.equal(j.next!.id, 'a1'); assert.deepEqual(j.waiting.map(a => a.id), ['a2']);         // done sub-action s1 ignored
const lostJ = journey({ ...lines[0], stageKey: 'lost' }, { lines, runs, transcripts, activity: [], schema });
assert.equal(lostJ.stages[lostJ.stages.length - 1].key, 'lost'); assert.equal(lostJ.stages.find(s => s.key === 'won')!.state, 'todo');
console.log('insights OK');
