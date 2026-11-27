// Run: npx tsx src/lib/month.check.ts
// The month strip: which months it lists, and which deals (with everything under them) belong to a month.
import assert from 'node:assert/strict';
(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const { monthOf, monthSpan, keepFor, monthLabel, monthIndex } = await import('./month');

assert.equal(monthOf('2026-11-03'), '2026-11'); assert.equal(monthOf(''), null); assert.equal(monthOf('nope'), null); assert.equal(monthOf(undefined), null);
assert.equal(monthLabel('2026-11'), 'Nov 2026');
// no gaps, oldest first, runs up to this month even when the data stops earlier
assert.deepEqual(monthSpan(['2026-09', null, '2026-07'], new Date(2026, 10, 15)), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11']);
assert.deepEqual(monthSpan(['2025-12'], new Date(2026, 1, 1)), ['2025-12', '2026-01', '2026-02']);
assert.deepEqual(monthSpan([], new Date(2026, 10, 1)), ['2026-11']);

const L = (id: string, type: string, parentId: string | null, createdAt = '2026-11-27T10:00:00Z') => ({ id, type, parentId, createdAt, title: id, fields: {}, order: 0, pipelineKey: null, stageKey: null, updatedAt: createdAt }) as any;
const lines = [L('jul', 'deal', null), L('jul-a', 'action', 'jul'), L('both', 'deal', null), L('nocall', 'deal', null, '2026-10-02T10:00:00Z'), L('undone', 'deal', null), L('tgt', 'target', null)];
const transcripts = [{ id: 't1', date: '2026-07-21T09:30:00Z' }, { id: 't2', date: '2026-07-05T10:00:00Z' }, { id: 't3', date: '2026-11-26T10:00:00Z' }, { id: 't4', date: '2026-07-01T10:00:00Z' }] as any[];
const runs = [{ transcriptId: 't1', lineId: 'jul', status: 'applied' }, { transcriptId: 't2', lineId: 'both', status: 'nothing' }, { transcriptId: 't3', lineId: 'both', status: 'applied' },
  { transcriptId: 't4', lineId: 'undone', status: 'undone' }] as any[];
assert.equal(keepFor(null, { lines, runs, transcripts }), null);                                       // all time: nothing narrowed
const jul = keepFor('2026-07', { lines, runs, transcripts })!;
assert.deepEqual([...jul].sort(), ['both', 'jul', 'jul-a', 'tgt']);   // calls in July, the action goes with its deal, targets always stay
const nov = keepFor('2026-11', { lines, runs, transcripts })!;
assert.deepEqual([...nov].sort(), ['both', 'tgt', 'undone']);         // an undone read does not count as a call; with no calls, the month it was made
assert.ok(keepFor('2026-10', { lines, runs, transcripts })!.has('nocall'));
// the strip's badge for a month is exactly what the board shows after clicking it (deals here)
const of = monthIndex({ lines, runs, transcripts }), badge: Record<string, number> = {};
for (const l of lines) if (l.type === 'deal') of(l)?.forEach(m => { badge[m] = (badge[m] ?? 0) + 1; });
for (const m of ['2026-07', '2026-10', '2026-11', '2026-09'])
  assert.equal(badge[m] ?? 0, lines.filter(l => l.type === 'deal' && keepFor(m, { lines, runs, transcripts })!.has(l.id)).length, m);
assert.equal(badge['2026-09'], undefined);                                                              // nothing there: no badge
console.log('month OK');
