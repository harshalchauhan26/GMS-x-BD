// Run: npx tsx src/lib/outline-keys.check.ts
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
(globalThis as any).document = { querySelectorAll: () => [] };

const { useData } = await import('../data/store');
const k = await import('./outline-keys');
await useData.getState().init();
const get = (id: string) => useData.getState().lines.find(l => l.id === id)!;
const kids = (p: string | null) => useData.getState().lines.filter(l => l.parentId === p && !l.deletedAt && l.type !== 'target');

// Tab: d4 (Sundar, d2c) is the 2nd d2c deal -> child of d2, re-typed to an action
k.indent('d4');
assert.equal(get('d4').parentId, 'd2'); assert.equal(get('d4').type, 'action'); assert.equal(get('d4').pipelineKey, 'actions');
assert.equal(get('a5').type, 'subaction'); // its child moved down a level too
// Shift+Tab: back to a deal in the same group, right after d2
k.outdent('d4');
assert.equal(get('d4').parentId, null); assert.equal(get('d4').type, 'deal'); assert.equal(get('d4').fields.segment, 'd2c');
const roots = kids(null).sort((a, b) => a.order - b.order).map(l => l.id);
assert.equal(roots[roots.indexOf('d2') + 1], 'd4');
// Tab refused when the subtree would exceed 3 levels (d3 has actions with sub-actions)
k.indent('d3'); assert.equal(get('d3').parentId, null);
// Tab on the first line of a group does nothing
k.indent('d1'); assert.equal(get('d1').parentId, null);
// Ctrl+Enter toggles done
k.toggleDone('d1'); assert.equal(get('d1').stageKey, 'won'); k.toggleDone('d1'); assert.equal(get('d1').stageKey, 'lead');
// Enter: new empty sibling right below, same group
k.enter('d1');
const n = kids(null).find(l => l.title === '' )!;
assert.equal(n.fields.segment, 'fashion');
const order = kids(null).sort((a, b) => a.order - b.order).map(l => l.id);
assert.equal(order[order.indexOf('d1') + 1], n.id);
// Ctrl+Cmd+Down moves it below its next neighbour in the group
const next = order[order.indexOf(n.id) + 1];
k.move(n.id, 1);
const order2 = kids(null).sort((a, b) => a.order - b.order).map(l => l.id);
assert.ok(order2.indexOf(n.id) > order2.indexOf(next) || next === undefined);
// Backspace on empty deletes
assert.equal(k.removeEmpty(n.id), true); assert.ok(get(n.id).deletedAt);
// Backspace on a line with children is refused
assert.equal(k.removeEmpty('a1'), false);
// Add child under deal -> action; under action -> subaction; under subaction -> nothing
k.addChild('d2'); const c = kids('d2').slice(-1)[0]; assert.equal(c.type, 'action');
k.addChild(c.id); assert.equal(kids(c.id)[0].type, 'subaction');
k.addChild(kids(c.id)[0].id); assert.equal(kids(kids(c.id)[0].id).length, 0);
console.log('outline-keys OK');
