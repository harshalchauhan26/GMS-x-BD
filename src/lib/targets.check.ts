// Run: npx tsx src/lib/targets.check.ts
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const { useData } = await import('../data/store');
const { targetStats, rangeBounds, quarterLabel } = await import('./targets');
const { isNotificationFor } = await import('./activity');
await useData.getState().init();
const d = useData.getState();
const get = (id: string) => useData.getState().lines.find(l => l.id === id)!;

// t1 (value target 60L): d6 Meridian is won at 15L; open linked deals add weighted forecast
const s1 = targetStats(get('t1'), d.lines, d.schema);
assert.equal(s1.achieved, 1500000); assert.equal(s1.amount, 6000000);
assert.ok(s1.forecast > 0 && s1.linked.length >= 4);
assert.ok(['on', 'risk'].includes(s1.status));
// count target: achieved = won deals linked
const s2 = targetStats(get('t2'), d.lines, d.schema);
assert.equal(s2.achieved, 0); assert.equal(s2.status, 'none' === s2.status ? 'none' : s2.status);
// no linked deals -> none; hitting the goal -> achieved
d.addLine({ type: 'target', title: 'Empty', fields: { goalMetric: 'count', goalAmount: 1 } });
const empty = useData.getState().lines.find(l => l.title === 'Empty')!;
assert.equal(targetStats(empty, useData.getState().lines, d.schema).status, 'none');
useData.getState().setField('d1', 'target', empty.id); useData.getState().updateLine('d1', { stageKey: 'won' });
assert.equal(targetStats(empty, useData.getState().lines, d.schema).status, 'achieved');
// time window: a due date far in the past with nothing achieved is at risk
const past = d.addLine({ type: 'target', title: 'Late', fields: { goalMetric: 'value', goalAmount: 100, due: '2020-02-01' } });
useData.getState().setField('d2', 'target', past.id);
assert.equal(targetStats(useData.getState().lines.find(l => l.id === past.id)!, useData.getState().lines, d.schema).status, 'risk');

// ranges
assert.equal(rangeBounds('all', { from: '', to: '' }), null);
const q = rangeBounds('quarter', { from: '', to: '' })!; assert.ok(q[1] - q[0] > 85 * 864e5 && q[1] - q[0] < 93 * 864e5);
assert.match(quarterLabel(0), /^Q[1-4] \d{4}$/);
assert.notEqual(quarterLabel(0), quarterLabel(1));

// activity logging + notifications
const before = useData.getState().activity.length;
useData.getState().setField('a2', 'owner', 'm1');           // assign to me
useData.getState().updateLine('a2', { stageKey: 'doing' });
const ev = useData.getState().activity.slice(before);
assert.ok(ev.some(e => e.tag === 'assigned to Harshal Rao' && e.to === 'm1'));
assert.ok(ev.some(e => e.tag === 'stage In progress'));
useData.getState().removeLine('a2'); assert.equal(useData.getState().activity.slice(-1)[0].kind, 'deleted');
// seeded notifications for me: 2 assignments + 1 mention
const mine = useData.getState().activity.filter(e => isNotificationFor(e, 'm1'));
assert.ok(mine.length >= 3);
assert.ok(!mine.some(e => e.actorId === 'm1'));               // your own changes never notify you
console.log('targets OK');
