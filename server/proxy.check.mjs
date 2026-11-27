// Run: node server/proxy.check.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProxy } from './proxy.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));

// a stand-in for Fireflies that records what it was sent; "good-key-..." keys are valid
const seen = [];
const upstream = http.createServer((req, res) => {
  let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
    const q = JSON.parse(b); seen.push({ auth: req.headers.authorization, q });
    const ok = /^Bearer (sekret-key-123|good-key-[\w]+)$/.test(req.headers.authorization ?? '');
    const out = !ok ? { errors: [{ message: 'Invalid API key' }] }
      : q.query.includes('user{') ? { data: { user: { name: 'Rishab Mehra' } } }
      : q.query.includes('transcripts(') ? { data: { transcripts: [{ id: 'a1', title: 'One', date: 1, duration: 32.5, participants: ['a@x.com'] }] } }
      : q.variables.id === 'missing' ? { data: { transcript: null } }
      : q.variables.id === 'boom' ? { errors: [{ message: 'rate limited' }] }
      : { data: { transcript: { id: q.variables.id, title: 'One', sentences: [{ speaker_name: 'A', text: 'hi' }] } } };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(out));
  });
});
const up = await listen(upstream);
const endpoint = `http://127.0.0.1:${up}/graphql`;

const withKey = createProxy({ key: 'sekret-key-123', endpoint, origin: 'http://localhost:5173', keyFile: null, agentKeyFile: null, claudeKeyFile: null, providerFile: null });
const noKey = createProxy({ key: '', endpoint, keyFile: null, agentKeyFile: null, claudeKeyFile: null, providerFile: null });
const pk = await listen(withKey), pn = await listen(noKey);
const call = async (port, path, opt = {}) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, opt); const text = await r.text(); return { status: r.status, text, json: JSON.parse(text), headers: r.headers }; };

assert.deepEqual((await call(pk, '/api/fireflies/status')).json, { configured: true, source: 'env', account: 'Rishab Mehra' });
assert.deepEqual((await call(pn, '/api/fireflies/status')).json, { configured: false, source: null });

const list = await call(pk, '/api/fireflies/transcripts?limit=5');
assert.equal(list.status, 200); assert.equal(list.json.transcripts[0].id, 'a1'); assert.equal(list.json.transcripts[0].duration, 32.5);
assert.equal(seen[seen.length - 1].auth, 'Bearer sekret-key-123');            // the key goes upstream...
assert.equal(seen[seen.length - 1].q.variables.limit, 5); assert.equal(seen[seen.length - 1].q.variables.skip, 0);
await call(pk, '/api/fireflies/transcripts?limit=9999&skip=50'); assert.equal(seen[seen.length - 1].q.variables.limit, 50); assert.equal(seen[seen.length - 1].q.variables.skip, 50);   // clamped, paged
const one = await call(pk, '/api/fireflies/transcripts/abc-123');
assert.equal(one.json.transcript.sentences[0].text, 'hi');
for (const r of [list, one]) assert.ok(!r.text.includes('sekret-key-123'));   // ...and never comes back

assert.equal((await call(pk, '/api/fireflies/transcripts/missing')).status, 404);
const boom = await call(pk, '/api/fireflies/transcripts/boom');
assert.equal(boom.status, 502); assert.match(boom.json.error, /rate limited/);
assert.equal((await call(pk, '/api/fireflies/transcripts/..%2Fetc')).status, 404);        // ids are validated
assert.equal((await call(pk, '/api/fireflies/transcripts', { method: 'POST' })).status, 405);
assert.equal((await call(pn, '/api/fireflies/transcripts')).status, 503);
assert.match((await call(pn, '/api/fireflies/transcripts')).json.error, /not connected/);

// ---- connecting Fireflies from the app
const dir = mkdtempSync(join(tmpdir(), 'ff-')), keyFile = join(dir, '.fireflies-key');
const app = createProxy({ key: '', endpoint, origin: 'http://localhost:5173', keyFile, agentKeyFile: null, claudeKeyFile: null, providerFile: null });
const pa = await listen(app);
const post = (port, body, headers = {}) => call(port, '/api/fireflies/key', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', ...headers }, body: JSON.stringify(body) });
assert.equal((await post(pa, { key: 'short' })).status, 400);                                          // not a key
const bad = await post(pa, { key: 'wrong-key-0123456789abcdef' });
assert.equal(bad.status, 400); assert.match(bad.json.error, /did not accept/); assert.ok(!existsSync(keyFile));   // checked with Fireflies first, not saved
assert.equal((await post(pa, { key: 'good-key-0123456789abcdef' }, { Origin: 'http://evil.example' })).status, 403);   // other sites cannot set it
assert.equal((await call(pa, '/api/fireflies/key', { method: 'POST', headers: { Origin: 'http://localhost:5173', 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
const good = await post(pa, { key: 'good-key-0123456789abcdef' });
assert.deepEqual(good.json, { configured: true, source: 'app', account: 'Rishab Mehra' });
assert.ok(!good.text.includes('good-key-0123456789abcdef'));                                           // never echoed
assert.equal(readFileSync(keyFile, 'utf8'), 'good-key-0123456789abcdef');                              // kept on the server
assert.equal((await call(pa, '/api/fireflies/transcripts')).status, 200);                              // and used
assert.equal(seen[seen.length - 1].auth, 'Bearer good-key-0123456789abcdef');
const status = await call(pa, '/api/fireflies/status');
assert.equal(status.json.source, 'app'); assert.ok(!status.text.includes('good-key'));
// a restarted server picks the saved key up again
const again = createProxy({ key: '', endpoint, keyFile, agentKeyFile: null, claudeKeyFile: null, providerFile: null }), pg = await listen(again);
assert.equal((await call(pg, '/api/fireflies/status')).json.configured, true);
again.close();
// disconnect removes it
assert.deepEqual((await call(pa, '/api/fireflies/key', { method: 'DELETE', headers: { Origin: 'http://localhost:5173' } })).json, { configured: false, source: null });
assert.ok(!existsSync(keyFile)); assert.equal((await call(pa, '/api/fireflies/status')).json.configured, false);
// a key added in the app wins over the .env key; removing it falls back to the .env key
assert.equal((await post(pk, { key: 'good-key-0123456789abcdef' })).json.source, 'app');
await call(pk, '/api/fireflies/transcripts'); assert.equal(seen[seen.length - 1].auth, 'Bearer good-key-0123456789abcdef');
assert.deepEqual((await call(pk, '/api/fireflies/key', { method: 'DELETE', headers: { Origin: 'http://localhost:5173' } })).json, { configured: true, source: 'env' });
await call(pk, '/api/fireflies/transcripts'); assert.equal(seen[seen.length - 1].auth, 'Bearer sekret-key-123');
// repeated guessing is slowed down
writeFileSync(keyFile, '');
let last; for (let i = 0; i < 12; i++) last = await post(pa, { key: 'wrong-key-0123456789abcdef' });
assert.equal(last.status, 429);
app.close();

// ---- the gate: local names only (DNS rebinding), no cross-site browser requests, our origins only
const raw = (port, headers) => new Promise(r => http.get({ host: '127.0.0.1', port, path: '/api/fireflies/status', headers }, res => { res.resume(); r(res.statusCode); }));
assert.equal(await raw(pk, { Host: 'evil.example:8787' }), 403);                                   // a rebinding attacker's domain
assert.equal(await raw(pk, { Host: 'localhost:5173' }), 200);                                      // through Vite's proxy
assert.equal(await raw(pk, { Host: '[::1]:8787' }), 200);
assert.equal(await raw(pk, { 'Sec-Fetch-Site': 'cross-site' }), 403);                              // <img src> or fetch from another site
assert.equal(await raw(pk, { 'Sec-Fetch-Site': 'same-site' }), 403);
assert.equal(await raw(pk, { 'Sec-Fetch-Site': 'same-origin' }), 200);
assert.equal(await raw(pk, { Origin: 'http://evil.example' }), 403);                               // even for reads
const hdr = (await call(pk, '/api/fireflies/status')).headers;
assert.equal(hdr.get('x-content-type-options'), 'nosniff'); assert.equal(hdr.get('cross-origin-resource-policy'), 'same-origin'); assert.equal(hdr.get('cache-control'), 'no-store');
// ---- keys move out of the project folder; the new copy wins; the old one is deleted
{
  const { migrateKeys } = await import('./proxy.mjs');
  const d2 = mkdtempSync(join(tmpdir(), 'mig-')), oldF = join(d2, 'old'), newF = join(d2, 'store', 'sub', 'new');
  writeFileSync(oldF, 'key-from-project-folder' + String.fromCharCode(10));
  assert.deepEqual(migrateKeys([[oldF, newF]]), [newF]);
  assert.equal(readFileSync(newF, 'utf8'), 'key-from-project-folder'); assert.ok(!existsSync(oldF));
  writeFileSync(oldF, 'older'); migrateKeys([[oldF, newF]]);
  assert.equal(readFileSync(newF, 'utf8'), 'key-from-project-folder'); assert.ok(!existsSync(oldF));
  assert.deepEqual(migrateKeys([[oldF, newF]]), []);
}

// CORS only for the allowed origin
assert.equal((await call(pk, '/api/fireflies/status', { headers: { Origin: 'http://localhost:5173' } })).headers.get('access-control-allow-origin'), 'http://localhost:5173');
assert.equal((await call(pk, '/api/fireflies/status', { headers: { Origin: 'http://evil.example' } })).status, 403);

// upstream unreachable: generic message, no key
upstream.close();
const dead = await call(pk, '/api/fireflies/transcripts');
assert.equal(dead.status, 502); assert.ok(!dead.text.includes('sekret'));
withKey.close(); noKey.close();
console.log('proxy OK');
