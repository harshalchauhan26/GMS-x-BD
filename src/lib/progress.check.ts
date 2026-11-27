// Run: npx tsx src/lib/progress.check.ts
// The read progress bar: how full it is, how long is left, what it learns from past reads, and the stream it is fed by.
import assert from 'node:assert/strict';
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
const { estimate, leftText, recordStep, expectedStepMs, useReading } = await import('./intake/progress');

// ---- before the first step finishes: the guess from past reads drives it, and the bar never claims a step is done
const start = 1_000_000;
let e = estimate({ done: 0, total: 12, startedAt: start, lastAt: start }, start + 10_000, 30_000);
assert.ok(e.fraction > 0 && e.fraction < 1 / 12); assert.equal(e.msLeft, 30_000 * 12 - 10_000);
e = estimate({ done: 0, total: 12, startedAt: start, lastAt: start }, start + 999_000, 30_000);
assert.ok(e.fraction <= 0.9 / 12 + 1e-9);                                       // stuck slow step: creeps to 90% of it, no further
assert.equal(e.msLeft, 3000);                                                     // never "0 s left" while working
// ---- after steps finish: this read's own pace takes over
e = estimate({ done: 4, total: 12, startedAt: start, lastAt: start + 120_000 }, start + 130_000, 30_000);
assert.equal(Math.round(e.msLeft!), 30_000 * 8 - 10_000);                         // 30 s per step measured, 8 to go
assert.ok(e.fraction > 4 / 12 && e.fraction < 5 / 12);
assert.deepEqual(estimate({ done: 12, total: 12, startedAt: start, lastAt: start }, start, 1), { fraction: 1, msLeft: 0 });
// ---- wording
assert.equal(leftText(null), ''); assert.equal(leftText(4000), 'almost done'); assert.equal(leftText(42_000), 'about 40 s left'); assert.equal(leftText(150_000), 'about 3 min left');
// ---- it learns: defaults first, then a running average of real steps per provider
assert.equal(expectedStepMs('groq'), 35_000); assert.equal(expectedStepMs('claude'), 60_000);
recordStep('claude', 40_000); assert.equal(expectedStepMs('claude'), 40_000);
recordStep('claude', 60_000); assert.equal(expectedStepMs('claude'), 50_000);
recordStep('claude', -5); recordStep(undefined, 10); assert.equal(expectedStepMs('claude'), 50_000);   // nonsense ignored
// ---- the store: a read's start, steps and end
useReading.getState().set('t1', { done: 0, total: 3, provider: 'groq' });
const p0 = useReading.getState().byId.t1; assert.equal(p0.done, 0); assert.ok(p0.startedAt > 0);
useReading.getState().set('t1', { done: 1, total: 3, provider: 'groq' });
assert.equal(useReading.getState().byId.t1.startedAt, p0.startedAt);
useReading.getState().clear('t1'); assert.equal(useReading.getState().byId.t1, undefined);

// ---- the app reads the server's stream: progress lines, then the result (or the error)
const { callAgent } = await import('./intake/agent');
const stream = (lines: string[]) => {
  const enc = new TextEncoder(); let i = 0;
  // deliver in awkward chunks, splitting lines, to prove the parser joins them
  const bytes = enc.encode(lines.join('\n') + '\n'), chunks = [bytes.slice(0, 7), bytes.slice(7, 40), bytes.slice(40)];
  return { ok: true, status: 200, headers: new Map([['content-type', 'application/x-ndjson']]), body: { getReader: () => ({ read: async () => (i < chunks.length ? { value: chunks[i++], done: false } : { value: undefined, done: true }) }) } };
};
let sentAccept = '';
(globalThis as any).fetch = async (_u: string, init: any) => { sentAccept = init.headers.Accept; return stream(['{"progress":{"done":0,"total":3,"provider":"groq"}}', '{"progress":{"done":1,"total":3,"provider":"groq"}}', '{"progress":{"done":3,"total":3}}', '{"result":{"relevant":true,"summary":"ok"}}']); };
const seen: number[] = [];
const out = await callAgent({} as any, p => seen.push(p.done));
assert.equal(sentAccept, 'application/x-ndjson'); assert.deepEqual(seen, [0, 1, 3]); assert.deepEqual(out, { relevant: true, summary: 'ok' });
(globalThis as any).fetch = async () => stream(['{"progress":{"done":0,"total":2}}', '{"error":"Groq is rate limiting","status":429}']);
await assert.rejects(callAgent({} as any, () => {}), /rate limiting/);
(globalThis as any).fetch = async () => stream(['{"progress":{"done":0,"total":2}}']);
await assert.rejects(callAgent({} as any, () => {}), /stopped before the read finished/);
// ---- the server's read limit: the app waits for the slot it names and carries on, showing the pause on the bar
let tries = 0; const waits: (number | undefined)[] = [];
(globalThis as any).fetch = async () => (++tries === 1
  ? { ok: false, status: 429, headers: new Map(), json: async () => ({ error: 'Too many agent runs', retryAfterMs: 0 }) }
  : stream(['{"progress":{"done":0,"total":1}}', '{"result":{"relevant":false}}']));
const t0 = Date.now();
assert.deepEqual(await callAgent({} as any, p => waits.push(p.waitUntil)), { relevant: false });
assert.equal(tries, 2); assert.ok(waits[0]! > t0); assert.equal(waits[1], undefined); assert.ok(Date.now() - t0 >= 1400);
// after the pause the bar's clock starts fresh, so the wait is not learned as reading time
useReading.getState().set('w', { done: 0, total: 0, waitUntil: Date.now() + 60_000 });
const paused = useReading.getState().byId.w;
useReading.getState().set('w', { done: 0, total: 3 });
assert.ok(useReading.getState().byId.w.startedAt >= paused.startedAt && !useReading.getState().byId.w.waitUntil);
console.log('progress OK');
