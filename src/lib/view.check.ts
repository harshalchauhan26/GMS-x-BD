// Run: npx tsx src/lib/view.check.ts
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const { useData } = await import('../data/store');
const { useUI } = await import('../store/ui');
const v = await import('./view');
const { defaultLabels } = await import('../config/schema');
await useData.getState().init();
const { lines, schema, members } = useData.getState();
const t = (k: string, vars: Record<string, string> = {}) => (defaultLabels as any)[k]?.replace(/\{(\w+)\}/g, (_: string, n: string) => vars[n] ?? '') ?? k;
const deals = lines.filter(l => l.type === 'deal');

// group by segment, then by owner: every deal lands in exactly one leaf
const g = v.groupItems(deals, ['segment', 'owner'], schema, members, lines, t);
const leaves = g.flatMap(x => x.children.flatMap(c => c.items));
assert.equal(leaves.length, deals.length);
assert.equal(g.find(x => x.value === 'fashion')!.items.length, 4);
// group by stage / by a date field / by type all produce groups
assert.ok(v.groupItems(deals, ['stage'], schema, members, lines, t).length > 3);
assert.ok(v.groupItems(deals, ['expectedClose'], schema, members, lines, t).some(x => x.items.length));
assert.equal(v.groupItems(deals, ['type'], schema, members, lines, t)[0].items.length, deals.length);
// filter: owner m1 keeps a deal if it, or a descendant, matches
const tree = v.buildViewTree(lines, { filters: { owner: ['m3'] }, sort: 'manual' }, '', schema, members);
const roots = (tree.get(null) ?? []).map(l => l.id);
assert.ok(roots.includes('d4') && !roots.includes('d5'));      // d4 is Vikram's; d5 is Riya's
assert.ok(!roots.includes('d3'));                                // m1's deal with only m1 lines
// descendant rule: d1 is m1's but its action a2 is m2's, so filtering owner=m2 keeps d1 (and only that action)
const t2 = v.buildViewTree(lines, { filters: { owner: ['m2'] }, sort: 'manual' }, '', schema, members);
assert.ok((t2.get(null) ?? []).some(l => l.id === 'd1'));
assert.deepEqual((t2.get('d1') ?? []).map(l => l.id), ['a2']);
// search
const s = v.buildViewTree(lines, { filters: {}, sort: 'manual' }, 'meridian', schema, members);
assert.deepEqual((s.get(null) ?? []).map(l => l.id), ['d6']);
// sort by value desc is not offered; sort by priority orders p1 before p4, empties last
const sorted = v.buildViewTree(lines, { filters: {}, sort: 'priority' }, '', schema, members).get(null)!;
const idx = (id: string) => sorted.findIndex(l => l.id === id);
assert.ok(idx('d1') < idx('d5'));
assert.equal(v.groupValue(deals[0], 'none', schema), null);
// Level selector: "1" collapses depth>=1 nodes with children, keeps roots open
v.applyDepth('1');
const c = useUI.getState().collapsed;
assert.equal(c['d1'], undefined); assert.equal(c['a1'], true);
v.applyDepth('none'); assert.equal(useUI.getState().collapsed['d1'], true);
v.applyDepth('all'); assert.deepEqual(useUI.getState().collapsed, {});
// show defaults come from schema, overrides win
assert.equal(v.isShown({ show: {} }, schema, 'priority'), true);
assert.equal(v.isShown({ show: { priority: false } }, schema, 'priority'), false);
console.log('view OK');
