// Run: npx tsx src/lib/dnd.check.ts
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const { useData } = await import('../data/store');
const { dropLine, dropOnGroup } = await import('./dnd');
await useData.getState().init();
const get = (id: string) => useData.getState().lines.find(l => l.id === id)!;

// inside: deal d5 (no children) dropped into d2 becomes its action
assert.equal(dropLine('d5', 'd2', 'inside', { adoptGroup: true }), true);
assert.equal(get('d5').parentId, 'd2'); assert.equal(get('d5').type, 'action');
// cycle: d2 into its own child is refused
assert.equal(dropLine('d2', 'd5', 'inside'), false);
// depth: d1 (actions with sub-actions) cannot go inside another deal
assert.equal(dropLine('d1', 'd2', 'inside'), false);
// before: action a7 dropped before a1 with sameParent is refused (different parents), re-parenting allowed otherwise
assert.equal(dropLine('a7', 'a1', 'before', { sameParent: true }), false);
assert.equal(dropLine('a7', 'a1', 'before'), true); assert.equal(get('a7').parentId, 'd1');
assert.ok(get('a7').order < get('a1').order);
// adoptGroup: action a7 dropped before root deal d3 becomes a deal in d3's group
assert.equal(dropLine('a7', 'd3', 'before', { adoptGroup: true }), true);
assert.equal(get('a7').type, 'deal'); assert.equal(get('a7').fields.segment, 'fashion');
// group header drop
dropOnGroup('a7', [{ key: 'segment', value: 'agencies' }]); assert.equal(get('a7').fields.segment, 'agencies');
console.log('dnd OK');
