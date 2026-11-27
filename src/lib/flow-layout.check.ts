// Run: npx tsx src/lib/flow-layout.check.ts
import assert from 'node:assert/strict';
import { bubbleAt, elbow, FlowNode, GAP_CROSS, GAP_MAIN, HEADER, layoutFlow } from './flow-layout';

const n = (id: string, children: FlowNode[] = [], collapsed = false): FlowNode => ({ id, children, collapsed });
const dims = (d: number) => (d === 0 ? { w: 260, h: 88 } : { w: 240, h: 70 });
const tree = n('a', [n('b', [n('b1'), n('b2')]), n('c'), n('d')]);
const overlap = (p: any, q: any) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

for (const dir of ['lr', 'tb'] as const) {
  const L = layoutFlow([{ key: 'g', roots: [tree, n('e')] }], dims, dir);
  assert.equal(L.placed.length, 7);
  for (let i = 0; i < L.placed.length; i++) for (let j = i + 1; j < L.placed.length; j++) assert.ok(!overlap(L.placed[i], L.placed[j]), `${dir}: ${L.placed[i].id}/${L.placed[j].id} overlap`);
  const by = (id: string) => L.placed.find(p => p.id === id)!;
  // a parent is centred on its children along the cross axis
  const c1 = by('b1'), c2 = by('b2'), b = by('b');
  if (dir === 'lr') assert.equal(b.y + b.h / 2, (c1.y + c1.h / 2 + c2.y + c2.h / 2) / 2);
  else assert.equal(b.x + b.w / 2, (c1.x + c1.w / 2 + c2.x + c2.w / 2) / 2);
  // depth runs along the main axis, with the gap between levels
  if (dir === 'lr') assert.equal(by('b').x, by('a').x + 260 + GAP_MAIN); else assert.equal(by('b').y, by('a').y + 88 + GAP_MAIN);
  assert.ok(L.width > 0 && L.height > 0);
  assert.ok(L.placed.every(p => p.x + p.w <= L.width && p.y + p.h <= L.height));
}
// collapsing hides descendants but keeps the count
const col = layoutFlow([{ key: 'g', roots: [n('a', [n('b', [n('b1'), n('b2')]), n('c')], true)] }], dims, 'lr');
assert.deepEqual(col.placed.map(p => p.id), ['a']);
assert.equal(col.placed[0].childCount, 2); assert.equal(col.placed[0].collapsed, true);
// groups stack with a header each; lr pushes nodes below the header
const two = layoutFlow([{ key: 'x', label: 'X', roots: [n('p')] }, { key: 'y', label: 'Y', roots: [n('q')] }], dims, 'lr');
assert.equal(two.headers.length, 2);
assert.equal(two.placed[0].y, HEADER);
assert.ok(two.placed[1].y > two.placed[0].y + 88 + GAP_CROSS);
assert.equal(two.headers[1].y < two.placed[1].y, true);
// tb puts groups side by side and drops depth 0 below the header
const tbTwo = layoutFlow([{ key: 'x', label: 'X', roots: [n('p')] }, { key: 'y', label: 'Y', roots: [n('q')] }], dims, 'tb');
assert.equal(tbTwo.placed[0].y, HEADER); assert.ok(tbTwo.placed[1].x > tbTwo.placed[0].x);
// connectors
const L = layoutFlow([{ key: 'g', roots: [n('a', [n('b')])] }], dims, 'lr');
const [pb, pa] = [L.placed.find(p => p.id === 'b')!, L.placed.find(p => p.id === 'a')!];
assert.match(elbow(pa, pb, 'lr'), /^M\d+(\.\d+)? \d+(\.\d+)?H.+V.+H/);
assert.equal(bubbleAt(pa, 'lr').y, pa.y + pa.h / 2);
console.log('flow-layout OK');
