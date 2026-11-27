// Run: npx tsx src/lib/schema-edit.check.ts
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const { defaultSchema } = await import('../config/schema');
const e = await import('./schema-edit');
const { permsFor } = await import('./me');
const { useData } = await import('../data/store');
const { groupItems, filterOptions, groupOptions, showOptions } = await import('./view');
await useData.getState().init();

let s = defaultSchema();
// keys: camelCase, stable and unique
assert.equal(e.camel('Lead score (0-100)'), 'leadScore0100');
assert.equal(e.uniqueKey('Region', s.fields.map(f => f.key)), 'region2');

// a new select field shows up everywhere without code changes
s = e.addField(s, { label: 'Budget band', type: 'select', appliesTo: ['deal'] });
const f = s.fields.find(x => x.label === 'Budget band')!;
assert.equal(f.key, 'budgetBand'); assert.deepEqual(f.options, []);
s = e.updateField(s, f.key, e.addOption(e.addOption(f, 'Under 1L'), 'Over 1L'));
const t = (k: string) => k;
assert.ok(groupOptions(s, t).some(o => o.key === 'budgetBand'));
assert.ok(filterOptions(s, t).some(o => o.key === 'budgetBand'));
assert.ok(showOptions(s, t).some(o => o.key === 'budgetBand'));
assert.ok(s.entities.find(x => x.key === 'deal')!.fields.includes('budgetBand'));
assert.ok(!s.entities.find(x => x.key === 'action')!.fields.includes('budgetBand'));
// renaming the label never changes the key or stored data
s = e.updateField(s, 'budgetBand', { label: 'Budget' });
assert.equal(s.fields.find(x => x.key === 'budgetBand')!.label, 'Budget');
// built-ins and metric fields can't be deleted; custom ones can
assert.equal(e.canDeleteField(s, 'priority'), false);
assert.equal(e.canDeleteField(s, 'dealValue'), false);
assert.equal(e.canDeleteField(s, 'budgetBand'), true);
assert.ok(!e.deleteField(s, 'budgetBand').fields.some(x => x.key === 'budgetBand'));
// reorder
const order = s.fields.map(x => x.key);
assert.deepEqual(e.moveBy(order, 0, 1).slice(0, 2), [order[1], order[0]]);
assert.deepEqual(e.moveBy(order, 0, -1), order);

// pipelines: add, duplicate (new unique stage keys), guards
s = e.addPipeline(s, 'Events', 'deal');
const ev = s.pipelines.find(p => p.key === 'events')!;
assert.equal(ev.entity, 'deal'); assert.ok(ev.stages.some(x => x.kind === 'won') && ev.stages.some(x => x.kind === 'lost'));
s = e.duplicatePipeline(s, 'outbound');
const copy = s.pipelines.find(p => p.key === 'outboundSalesCopy' || p.label === 'Outbound Sales copy')!;
const all = s.pipelines.flatMap(p => p.stages.map(x => x.key));
assert.equal(new Set(all).size, all.length);                      // stage keys stay globally unique
assert.equal(copy.stages.length, 9);
const lines = useData.getState().lines;
assert.equal(e.canDeletePipeline(s, lines, 'outbound'), false);   // has deals
assert.equal(e.canDeletePipeline(s, lines, copy.key), true);
assert.equal(e.canDeletePipeline(s, lines, 'actions'), false);    // last action pipeline
assert.equal(e.canDeleteStage(s, lines, 'outbound', 'lead'), false);
s = e.addStage(s, 'events', 'Venue booked');
assert.ok(s.pipelines.find(p => p.key === 'events')!.stages.some(x => x.label === 'Venue booked'));
assert.equal(e.canDeleteStage(s, lines, 'events', 'venueBooked'), true);

// a renamed pipeline still groups the same lines (grouping is by key)
const g = groupItems(lines.filter(l => l.type === 'deal'), ['stage'], s, useData.getState().members, lines, t);
assert.ok(g.some(x => x.value === 'proposal' && x.items.length));

// roles
assert.equal(permsFor('owner').purge, true); assert.equal(permsFor('admin').purge, false);
assert.equal(permsFor('admin').manageSettings, true); assert.equal(permsFor('member').manageSettings, false);
assert.equal(permsFor('member').seeAll, false); assert.equal(permsFor('admin').seeAll, true);
assert.equal(permsFor('admin').assignOwner, false);
console.log('schema-edit OK');
