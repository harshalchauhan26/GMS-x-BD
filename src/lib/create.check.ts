// Run: npx tsx src/lib/create.check.ts
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const { parseOutline, countNodes, toText } = await import('./parse-outline');
const { useData } = await import('../data/store');

// ---- parser
const tree = parseOutline(`
Launch plan
  - Brief the team
    - Draft deck
      - too deep gets clamped
  - Book venue
Follow-ups
* one
* two
`, 2);
assert.deepEqual(tree.map(n => n.title), ['Launch plan', 'Follow-ups']);
assert.deepEqual(tree[0].children.map(n => n.title), ['Brief the team', 'Book venue']);
assert.equal(tree[0].children[0].children[0].title, 'Draft deck');
assert.equal(tree[0].children[0].children[0].children.length, 0);            // max depth 2: deeper line stays at depth 2
assert.equal(tree[0].children[0].children.length, 2);
assert.equal(countNodes(tree), 8);
// markdown: headings own the bullets under them; numbered lists and checkboxes are stripped
const md = parseOutline('# Q1\n## Deals\n- [ ] Call Aarav\n1. Send deck\n## Admin\n- File taxes', 2);
assert.equal(md[0].title, 'Q1'); assert.equal(md[0].children.length, 2);
assert.deepEqual(md[0].children[0].children.map(n => n.title), ['Call Aarav', 'Send deck']);
// tabs, 4-space indents, skipped levels never skip
const odd = parseOutline('a\n\t\tb\n    c', 2);
assert.equal(odd[0].children.length >= 1, true);
assert.ok(toText(tree).startsWith('- Launch plan\n  - Brief the team'));

// ---- addTree builds typed lines in one go
await useData.getState().init();
const d = useData.getState();
const roots = d.addTree(tree, { pipelineKey: 'partnerships', stageKey: 'intro', fields: { segment: 'agencies' } });
const lines = useData.getState().lines;
const r = lines.find(l => l.id === roots[0])!;
assert.equal(r.type, 'deal'); assert.equal(r.pipelineKey, 'partnerships'); assert.equal(r.stageKey, 'intro'); assert.equal(r.fields.segment, 'agencies');
const kid = lines.find(l => l.parentId === r.id && l.title === 'Brief the team')!;
assert.equal(kid.type, 'action'); assert.equal(kid.pipelineKey, 'actions');
assert.equal(lines.find(l => l.parentId === kid.id)!.type, 'subaction');
assert.equal(roots.length, 2);

// ---- trash: delete takes the subtree, restore brings back exactly what went with it
const before = useData.getState().lines.filter(l => !l.deletedAt).length;
useData.getState().removeLine('d1');
const gone = useData.getState().lines.filter(l => l.deletedAt && ['d1', 'a1', 'a2'].includes(l.id));
assert.equal(gone.length, 3);
assert.ok(useData.getState().lines.find(l => l.id === 'a1')!.deletedAt);
useData.getState().removeLine('a3', true);                          // a child deleted on its own earlier/later keeps its own stamp
assert.equal(useData.getState().lines.find(l => l.id === 'a3')!.archived, true);
useData.getState().restoreLine('d1');
assert.ok(!useData.getState().lines.find(l => l.id === 'a1')!.deletedAt);
assert.ok(useData.getState().lines.find(l => l.id === 'a3')!.deletedAt);   // untouched
// purge: owner only, removes subtree and attached records
useData.getState().addComment('d3', 'm1', 'hello');
useData.getState().removeLine('d3');
useData.setState({ members: useData.getState().members.map(m => (m.id === 'm1' ? { ...m, role: 'member' } : m)) });
useData.getState().purgeLine('d3');
assert.ok(useData.getState().lines.some(l => l.id === 'd3'));                // a non-owner can't purge
useData.setState({ members: useData.getState().members.map(m => (m.id === 'm1' ? { ...m, role: 'owner' } : m)) });
useData.getState().purgeLine('d3');
assert.ok(!useData.getState().lines.some(l => l.id === 'd3' || l.id === 'a4'));
assert.ok(!useData.getState().comments.some(c => c.lineId === 'd3'));
assert.ok(before > 0);

// ---- workspaces keep separate data
await useData.getState().init('w2');
assert.equal(useData.getState().lines.length, 0);
useData.getState().addLine({ type: 'deal', title: 'Only in w2' });
await useData.getState().init('w1');
assert.ok(!useData.getState().lines.some(l => l.title === 'Only in w2'));
await useData.getState().init('w2');
assert.ok(useData.getState().lines.some(l => l.title === 'Only in w2'));
console.log('create OK');
