// Run: npx tsx src/lib/schema-migrate.check.ts
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };
const { defaultSchema } = await import('../config/schema');
const { migrateSchema } = await import('./schema-migrate');
const { useData } = await import('../data/store');

const base = defaultSchema();
assert.ok(base.version && base.version >= 2);
assert.equal(base.fields.find(f => f.key === 'platform')!.section, 'Website and tech');
assert.ok(base.fields.find(f => f.key === 'segment')!.options!.some(o => o.value === 'jewellery'));

// an "old" workspace: before the new stages, options and sections existed, with the user's own edits on top
const old = defaultSchema();
delete old.version;
old.pipelines.find(p => p.key === 'outbound')!.stages = old.pipelines.find(p => p.key === 'outbound')!.stages.filter(s => !['pitched', 'propdue'].includes(s.key));
old.pipelines.find(p => p.key === 'outbound')!.stages.find(s => s.key === 'lead')!.label = 'Cold lead';                  // renamed by the user
old.pipelines.find(p => p.key === 'outbound')!.stages.push({ key: 'onhold', label: 'On hold', color: '#999', kind: 'open' }); // added by the user
const svc = old.fields.find(f => f.key === 'services')!; svc.options = svc.options!.filter(o => ['perf', 'seo'].includes(o.value));
const seg = old.fields.find(f => f.key === 'segment')!; seg.options = seg.options!.filter(o => o.value !== 'jewellery' && o.value !== 'luxury' && o.value !== 'designer'); seg.options![0].label = 'Fashion';
old.fields.forEach(f => { delete f.section; delete f.question; });
old.fields = old.fields.filter(f => !['brandAge', 'manufacturing', 'paymentGateway', 'mbos'].includes(f.key));               // a v2 workspace: no questionnaire fields yet
old.fields = old.fields.filter(f => f.key !== 'roas');                                                                    // a field the workspace never got

const m = migrateSchema(old, base);
const keys = m.pipelines.find(p => p.key === 'outbound')!.stages.map(s => s.key);
assert.deepEqual(keys, ['lead', 'contacted', 'demo', 'pitched', 'propdue', 'proposal', 'negotiation', 'won', 'lost', 'onhold']);     // inserted where the defaults put them, user's stage kept at the end
assert.equal(m.pipelines.find(p => p.key === 'outbound')!.stages[0].label, 'Cold lead');                                           // rename survives
const opts = (k: string) => m.fields.find(f => f.key === k)!.options!.map(o => o.value);
assert.ok(['website', 'maintenance', 'push', 'sales', 'social', 'content'].every(v => opts('services').includes(v)));
assert.ok(['jewellery', 'luxury', 'designer'].every(v => opts('segment').includes(v)));
assert.equal(m.fields.find(f => f.key === 'segment')!.options![0].label, 'Fashion');                                               // option rename survives
assert.equal(m.fields.find(f => f.key === 'platform')!.section, 'Website and tech');
assert.equal(m.version, base.version);
assert.deepEqual(migrateSchema(m, base), m);                                                                                      // running again changes nothing
// after the first run a deleted option does not come back
const trimmed = structuredClone(m); trimmed.fields.find(f => f.key === 'segment')!.options = trimmed.fields.find(f => f.key === 'segment')!.options!.filter(o => o.value !== 'jewellery');
assert.ok(!migrateSchema(trimmed, base).fields.find(f => f.key === 'segment')!.options!.some(o => o.value === 'jewellery'));
// a section the user set is not overwritten
const mine = structuredClone(old); mine.fields.find(f => f.key === 'platform')!.section = 'My heading';
assert.equal(migrateSchema(mine, base).fields.find(f => f.key === 'platform')!.section, 'My heading');
// a custom pipeline is left alone, a missing default pipeline is added back
const cust = structuredClone(old); cust.pipelines.push({ key: 'mine', label: 'Mine', entity: 'deal', stages: [{ key: 'a', label: 'A', color: '#000', kind: 'open' }] });
cust.pipelines = cust.pipelines.filter(p => p.key !== 'renewals');
const mc = migrateSchema(cust, base);
assert.ok(mc.pipelines.some(p => p.key === 'mine' && p.stages.length === 1)); assert.ok(mc.pipelines.some(p => p.key === 'renewals'));

// through the real loader: an old stored schema is upgraded on load and saved back
store['bd.schema.v1'] = JSON.stringify(old);
await useData.getState().init();
assert.ok(useData.getState().schema.pipelines.find(p => p.key === 'outbound')!.stages.some(s => s.key === 'propdue'));
assert.equal(JSON.parse(store['bd.schema.v1']).version, base.version);
// v3: old fields gain their onboarding question, the new questionnaire fields arrive with theirs
const loaded = useData.getState().schema.fields;
assert.equal(loaded.find(f => f.key === 'platform')!.question, 'Is the website on Shopify or another platform?');
assert.equal(loaded.find(f => f.key === 'manufacturing')?.question, 'Do you have your own manufacturing?');
assert.equal(loaded.find(f => f.key === 'manufacturing')?.section, 'Brand');
assert.equal(loaded.filter(f => f.question).length, 27);
// a question the user rewrote is kept
const q = structuredClone(old); q.fields.find(f => f.key === 'platform')!.question = 'Which platform?';
assert.equal(migrateSchema(q, base).fields.find(f => f.key === 'platform')!.question, 'Which platform?');
console.log('schema-migrate OK');
