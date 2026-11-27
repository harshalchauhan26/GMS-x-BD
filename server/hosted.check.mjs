// Check for the hosted intake API (server/hosted.mjs): the sign-in gate, owner/admin-only key changes, keys never echoed,
// and a background read from queue to result. Blobs and every upstream service are stand-ins.  node server/hosted.check.mjs
import assert from 'node:assert/strict';
Object.assign(process.env, { SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: 'anon-key-0123456789abcdef', FIREFLIES_ENDPOINT: 'https://ff.test/graphql', GROQ_ENDPOINT: 'https://groq.test/v1/chat/completions', BD_ANTHROPIC_BASE_URL: 'https://claude.test' });
delete process.env.FIREFLIES_API_KEY; delete process.env.GROQ_API_KEY; delete process.env.BD_CLAUDE_API_KEY; delete process.env.BD_AGENT_PROVIDER;
const { handle, runJob } = await import('./hosted.mjs');

const ROLES = { 'tok-member-0123456789abcdef': 'member', 'tok-admin-0123456789abcdefgh': 'admin' };
const FF_KEY = 'ff-good-0123456789abcdef';
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), auth = init.headers?.Authorization ?? '';
  if (u === 'https://db.test/rest/v1/rpc/my_role') { const r = ROLES[auth.slice(7)]; return r ? Response.json(r) : new Response('{}', { status: 401 }); }
  if (u === 'https://ff.test/graphql') return auth === `Bearer ${FF_KEY}` ? Response.json({ data: { user: { name: 'Harshal' }, transcripts: [{ id: 't1' }] } }) : Response.json({ errors: [{ message: 'bad key' }] });
  // Claude is out of capacity; x-should-retry stops the SDK's own retries
  if (u.startsWith('https://claude.test/')) return u.includes('/models') ? Response.json({ data: [], has_more: false }) : new Response(JSON.stringify({ type: 'error', error: { type: 'rate_limit_error', message: 'rate limited' } }), { status: 429, headers: { 'content-type': 'application/json', 'x-should-retry': 'false' } });
  if (u === 'https://groq.test/v1/models') return new Response('{}', { status: 200 });
  if (u === 'https://groq.test/v1/chat/completions') return Response.json({ choices: [{ message: { content: JSON.stringify({ relevant: true, summary: 'ok', fields: [], actions: [], stage: null, risks: [] }) } }] });
  throw new Error('unexpected fetch ' + u);
};
const store = () => { const m = new Map(); return { m, get: async k => (m.has(k) ? JSON.parse(m.get(k)) : null), setJSON: async (k, v) => void m.set(k, JSON.stringify(v)), delete: async k => void m.delete(k) }; };
const keys = store(), jobs = store(), started = [];
const deps = { keys, jobs, startJob: async id => void started.push(id) };
const call = async (path, { method = 'GET', token, body } = {}) => {
  const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) };
  const r = await handle(new Request('https://app.test' + path, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) }), deps);
  return { status: r.status, text: await r.text() };
};
const member = 'tok-member-0123456789abcdef', admin = 'tok-admin-0123456789abcdefgh';

// the gate: no token, or a token that is not a team member, gets nothing
assert.equal((await call('/api/agent/status')).status, 401);
assert.equal((await call('/api/agent/status', { token: 'tok-stranger-0123456789abcdef' })).status, 401);
assert.equal((await call('/api/fireflies/transcripts', { token: 'tok-stranger-0123456789abcdef' })).status, 401);
// members use it, but cannot change keys
assert.equal(JSON.parse((await call('/api/agent/status', { token: member })).text).configured, false);
assert.equal((await call('/api/fireflies/key', { method: 'POST', token: member, body: { key: FF_KEY } })).status, 403);
assert.equal((await call('/api/agent/provider', { method: 'POST', token: member, body: { provider: 'claude' } })).status, 403);
// an admin adds keys: checked upstream first, saved, never sent back
assert.equal((await call('/api/fireflies/key', { method: 'POST', token: admin, body: { key: 'ff-bad-0123456789abcdefgh' } })).status, 400);
let r = await call('/api/fireflies/key', { method: 'POST', token: admin, body: { key: FF_KEY } });
assert.equal(r.status, 200); assert.ok(!r.text.includes(FF_KEY)); assert.equal(JSON.parse(r.text).account, 'Harshal');
assert.equal(JSON.parse(keys.m.get('keys')).fireflies, FF_KEY);
assert.equal(JSON.parse((await call('/api/fireflies/transcripts', { token: member })).text).transcripts[0].id, 't1');
r = await call('/api/agent/key', { method: 'POST', token: admin, body: { key: 'gsk-0123456789abcdefghij', provider: 'groq' } });
assert.equal(r.status, 200); assert.ok(!r.text.includes('gsk-0123')); assert.equal(JSON.parse(r.text).configured, true);
// a member reads a call: queued at once, run in the background, result handed over once
assert.equal((await call('/api/agent/run', { method: 'POST', token: member, body: { nope: 1 } })).status, 400);
r = await call('/api/agent/run', { method: 'POST', token: member, body: { transcript: 'Client: we sell shoes', fields: [], rules: [] } });
assert.equal(r.status, 202); const { job } = JSON.parse(r.text); assert.deepEqual(started, [job]);
assert.equal(JSON.parse((await call(`/api/agent/job/${job}`, { token: member })).text).state, 'queued');
await runJob('not-a-job', deps); await runJob(job, deps);
assert.equal(jobs.m.has(`${job}/input`), false);
await runJob(job, deps);                          // a second start does nothing
let j = JSON.parse((await call(`/api/agent/job/${job}`, { token: member })).text);
assert.equal(j.state, 'done'); assert.equal(j.result.summary, 'ok');
assert.equal((await call(`/api/agent/job/${job}`, { token: member })).status, 404);
assert.equal((await call(`/api/agent/job/${job}`)).status, 401);
// removing the key falls back to nothing (no env key here)
assert.equal(JSON.parse((await call('/api/fireflies/key', { method: 'DELETE', token: admin })).text).configured, false);
// Claude runs out → the call is read with Groq (the toggle is on by default); with the toggle off, the error comes back
await call('/api/fireflies/key', { method: 'POST', token: admin, body: { key: FF_KEY } });
assert.equal((await call('/api/agent/key', { method: 'POST', token: admin, body: { key: 'sk-ant-0123456789abcdefghij', provider: 'claude' } })).status, 200);
let st = JSON.parse((await call('/api/agent/provider', { method: 'POST', token: admin, body: { provider: 'claude' } })).text);
assert.equal(st.provider, 'claude'); assert.equal(st.fallback, true);
const read = async () => { const { job } = JSON.parse((await call('/api/agent/run', { method: 'POST', token: member, body: { transcript: 'Client: we sell shoes', fields: [], rules: [] } })).text); await runJob(job, deps); return JSON.parse((await call(`/api/agent/job/${job}`, { token: member })).text); };
j = await read(); assert.equal(j.state, 'done'); assert.equal(j.result.summary, 'ok');
assert.equal((await call('/api/agent/provider', { method: 'POST', token: member, body: { fallback: false } })).status, 403);
st = JSON.parse((await call('/api/agent/provider', { method: 'POST', token: admin, body: { fallback: false } })).text); assert.equal(st.fallback, false);
j = await read(); assert.equal(j.state, 'error'); assert.match(j.error, /rate limiting/);
console.log('hosted OK');
