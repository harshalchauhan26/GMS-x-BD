// Run: npx tsx src/lib/transcript-view.check.ts
import assert from 'node:assert/strict';
import { groupOf, inRange, sortRows } from './transcript-view';

const calls = [
  { title: 'BD Discussion_ Talwarsons x Growify', date: '2025-05-27T10:32:00.000Z', source: 'upload', minutes: 86 },
  { title: 'BD_ Shehla Khan x Growify Digital', date: '2025-06-17T10:56:00.000Z', source: 'upload', minutes: 33 },
  { title: 'BD _ Plutch Designs x Growify', date: '2025-08-01T09:28:00.000Z', source: 'fireflies', minutes: 59 },
  { title: 'Internal weekly sync', date: '2025-08-01T15:00:00.000Z', source: 'fireflies' },
];
// month and day groups
assert.equal(groupOf(calls[0], 'month').key, '2025-05'); assert.equal(groupOf(calls[0], 'month').label, 'May 2025');
assert.equal(groupOf(calls[2], 'day').key, groupOf(calls[3], 'day').key);                       // same day, one group
assert.equal(groupOf({ ...calls[0], date: '' }, 'month').label, 'No date');
// company from the "Brand x Growify" title; anything else is "Other calls"
assert.equal(groupOf(calls[2], 'company').label, 'Plutch Designs');
assert.equal(groupOf(calls[1], 'company').label, 'Shehla Khan');
assert.equal(groupOf(calls[3], 'company').label, 'Other calls');
// sorting
assert.deepEqual(sortRows(calls, 'new').map(c => c.minutes ?? 0), [0, 59, 33, 86]);
assert.deepEqual(sortRows(calls, 'old')[0].title, calls[0].title);
assert.deepEqual(sortRows(calls, 'name').map(c => c.title[0]), ['B', 'B', 'B', 'I']);
assert.deepEqual(sortRows(calls, 'long').map(c => c.minutes ?? null), [86, 59, 33, null]);
assert.equal(calls[0].title, 'BD Discussion_ Talwarsons x Growify');                           // input not mutated
// date range, both ends included
assert.ok(inRange(calls[2].date, '2025-08-01', '2025-08-01'));
assert.ok(!inRange(calls[0].date, '2025-06-01', ''));
assert.ok(inRange(calls[0].date, '', '2025-05-27'));
assert.ok(inRange(calls[0].date, '', ''));
console.log('transcript-view OK');
