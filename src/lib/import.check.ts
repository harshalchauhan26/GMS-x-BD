// Run: npx tsx src/lib/import.check.ts
// Import from Fireflies and reading are separate steps: import all (paged, paced, without reading), then read one, some or all.
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } };

// a stand-in for our intake server's Fireflies routes: 120 calls in the account; "boom" ids fail like a rate limit
let library = Array.from({ length: 120 }, (_, i) => ({ id: 'c' + i, title: `Call ${i}`, date: Date.UTC(2026, 10, 1) + i * 3600e3 }));
const asked: string[] = [];
(globalThis as any).fetch = async (url: string) => {
  asked.push(url);
  const u = new URL(url, 'http://x');
  const json = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
  if (u.pathname === '/api/fireflies/transcripts') {
    const skip = +u.searchParams.get('skip')!, limit = +u.searchParams.get('limit')!;
    return json(200, { transcripts: library.slice(skip, skip + limit) });
  }
  const id = decodeURIComponent(u.pathname.split('/').pop()!);
  if (id.startsWith('boom')) return json(502, { error: 'Fireflies said: Too many requests' });
  const c = library.find(x => x.id === id)!;
  return json(200, { transcript: { ...c, sentences: [{ speaker_name: 'Client', text: 'We sell shoes.' }] } });
};

const { useData } = await import('../data/store');
const { importAllFireflies, importFireflies, readTranscripts } = await import('./intake/process');
await useData.getState().init();
const d = () => useData.getState();
let reads = 0;
const model = async () => { reads++; return { relevant: false }; };   // a call the agent judges not a sales call: nothing applied, status "done"

// import all: every page is listed (50 at a time), every call imported, none read
d().setIntake({ autoRun: true });                                      // even with auto-read on, "import all" does not read
const seen: number[] = [];
const n = await importAllFireflies({ paceMs: 0, onProgress: p => seen.push(p.done) }, model);
assert.equal(n, 120); assert.equal(reads, 0);
assert.equal(asked.filter(u => u.includes('?limit=50&skip=')).length, 3);                       // 0, 50, 100
assert.equal(d().transcripts.filter(t => t.source === 'fireflies').length, 120);
assert.ok(d().transcripts.every(t => t.status === 'new'));
assert.equal(seen[seen.length - 1], 120);
// running it again imports nothing new (no detail fetched twice)
const before = asked.length;
assert.equal(await importAllFireflies({ paceMs: 0 }, model), 0);
assert.ok(asked.slice(before).every(u => u.includes('?limit=')));

// read one, then several, then "all waiting"
const ids = d().transcripts.slice(0, 5).map(t => t.id);
await readTranscripts([ids[0]], undefined, model);
assert.equal(reads, 1); assert.equal(d().transcripts.find(t => t.id === ids[0])!.status, 'done');
const prog: string[] = [];
await readTranscripts(ids.slice(1), p => prog.push(`${p.done}/${p.total}`), model);
assert.equal(reads, 5); assert.deepEqual(prog, ['0/4', '1/4', '2/4', '3/4', '4/4']);
// reading an already-read call reads it again (an earlier run that changed things is undone first; others stay as history)
await readTranscripts([ids[0]], undefined, model);
assert.equal(reads, 6); assert.equal(d().runs.filter(r => r.transcriptId === ids[0]).length, 2);
assert.ok(!d().runs.some(r => r.transcriptId === ids[0] && r.status === 'applied'));

// import chosen calls: with read: true they are read straight after
library = [...library, { id: 'x1', title: 'New call', date: Date.UTC(2026, 10, 20) }];
assert.equal(await importFireflies(['x1', 'c0'], { read: true, paceMs: 0 }, model), 1);           // c0 is already in
assert.equal(reads, 7); assert.equal(d().transcripts.find(t => t.externalId === 'x1')!.status, 'done');
// and with read: false they wait
library = [...library, { id: 'x2', title: 'Another', date: Date.UTC(2026, 10, 21) }];
await importFireflies(['x2'], { read: false, paceMs: 0 }, model);
assert.equal(reads, 7); assert.equal(d().transcripts.find(t => t.externalId === 'x2')!.status, 'new');

// Fireflies refusing partway: what came in stays, and the message says how far it got
library = [...library, { id: 'y1', title: 'Y1', date: 1 }, { id: 'boom1', title: 'B', date: 2 }, { id: 'y2', title: 'Y2', date: 3 }];
await assert.rejects(importFireflies(['y1', 'boom1', 'y2'], { read: false, paceMs: 0 }, model), /Imported 1 of 3, then Fireflies stopped: .*Too many requests.*Run it again/);
assert.ok(d().transcripts.some(t => t.externalId === 'y1')); assert.ok(!d().transcripts.some(t => t.externalId === 'y2'));

// pacing: by default a pause between calls keeps inside Fireflies' 30 requests a minute
library = [...library, { id: 'p1', title: 'P1', date: 4 }, { id: 'p2', title: 'P2', date: 5 }];
const t0 = Date.now();
await importFireflies(['p1', 'p2'], { read: false }, model);
assert.ok(Date.now() - t0 >= 2000, 'paced');
console.log('import OK');
