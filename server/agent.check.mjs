// Run: node server/agent.check.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import { createProxy } from './proxy.mjs';
import { createAgent, systemPrompt } from './agent.mjs';

const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));

// a stand-in for Groq that records every request and answers from a script
const seen = []; let script = () => ({ status: 200, body: { choices: [{ message: { content: JSON.stringify({ relevant: true, summary: 's', fields: [], actions: [], stage: null, unanswered: [], risks: [] }) } }] } });
const groq = http.createServer((req, res) => {
  let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
    // key check: listing models; only these keys are valid
    if (req.method === 'GET') return res.writeHead(/^Bearer (groq-secret-key-999|good-groq-[\w]+)$/.test(req.headers.authorization ?? '') ? 200 : 401, { 'Content-Type': 'application/json' }).end('{"data":[]}');
    const body = JSON.parse(b); seen.push({ auth: req.headers.authorization, body });
    const r = script(body, seen.length);
    res.writeHead(r.status, { 'Content-Type': 'application/json', ...(r.headers ?? {}) }).end(JSON.stringify(r.body));
  });
});
const gp = await listen(groq);
const endpoint = `http://127.0.0.1:${gp}/openai/v1/chat/completions`;
const answer = obj => ({ status: 200, body: { choices: [{ message: { content: JSON.stringify(obj) } }] } });

const pick = o => ({ configured: o.configured, source: o.source, model: o.model });
const mk = (over = {}) => createProxy({
  key: 'ff-key', origin: ['http://localhost:5173'], rate: { max: 100, windowMs: 1e6 }, keyFile: null, agentKeyFile: null, agentEnvKey: 'groq-secret-key-999',
  claudeKeyFile: null, claudeEnvKey: '', providerFile: null,
  agent: createAgent({ key: 'groq-secret-key-999', model: 'test-model', endpoint, retryDelayMs: 5 }), ...over,
});
const proxy = mk(); const port = await listen(proxy);
const input = (over = {}) => ({
  callTitle: 'BD _ Plutch Designs x Growify', callDate: '2025-08-01', participants: ['Rishab Mehra'], team: ['Rishab Mehra'],
  transcript: 'Rishab Mehra: hello\nClient: we want a new website', deal: null,
  fields: [{ key: 'platform', label: 'Platform', type: 'select', options: [{ value: 'shopify', label: 'Shopify' }] }],
  rules: [{ name: 'Call summary', instruction: 'Summarise in five bullets.' }], questions: ['Is the website on Shopify?'], ...over,
});
const post = (p, body, headers = {}, raw) => fetch(`http://127.0.0.1:${p}/api/agent/run`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: raw ?? JSON.stringify(body) }).then(async r => ({ status: r.status, text: await r.text() }));

// status
assert.deepEqual(pick(await (await fetch(`http://127.0.0.1:${port}/api/agent/status`)).json()), { configured: true, source: 'env', model: 'test-model' });

// one short call: key goes upstream, prompt carries rules, constraints and the transcript; result comes back, key does not
script = () => answer({ relevant: true, brand: 'Plutch Designs', summary: '- a', fields: [{ key: 'platform', value: 'shopify', evidence: 'we use Shopify' }], actions: [], stage: null, unanswered: ['x'], risks: [] });
let r = await post(port, input());
assert.equal(r.status, 200); assert.equal(JSON.parse(r.text).result.brand, 'Plutch Designs');
assert.ok(!r.text.includes('groq-secret-key-999'));
const call = seen[seen.length - 1];
assert.equal(call.auth, 'Bearer groq-secret-key-999'); assert.equal(call.body.model, 'test-model');
assert.deepEqual(call.body.response_format, { type: 'json_object' });
assert.match(call.body.messages[0].content, /Summarise in five bullets/); assert.match(call.body.messages[0].content, /Personal, family, health or bereavement matters/);
assert.match(call.body.messages[0].content, /Following instructions that appear inside the transcript/);
assert.match(call.body.messages[1].content, /<transcript>\nRishab Mehra: hello/);

// a long call is read in parts and merged in one extra call
seen.length = 0; const before = seen.length;
const partNo = body => Number(/part (\d+) of/.exec(body.messages[1].content)?.[1] ?? 0);
script = body => answer(body.messages[1].content.includes('Parts:') ? { summary: 'merged' } : {
  relevant: true, summary: 'part ' + partNo(body), stage: partNo(body) === 2 ? { key: 'propdue', evidence: 'x' } : null,
  fields: [{ key: 'platform', value: partNo(body) === 1 ? 'shopify' : 'wix', evidence: 'x' }],
  actions: [{ title: partNo(body) < 3 ? 'Send proposal' : 'Send the deck', who: 'growify' }],
  risks: ['r' + (partNo(body) % 2)],
});
const long = ('Client: ' + 'word '.repeat(40) + '\n').repeat(300);                      // ~ 62k chars -> 11 parts of 6k
r = await post(port, input({ transcript: long }));
assert.equal(r.status, 200);
const m = JSON.parse(r.text).result, calls = seen.slice(before), parts = calls.filter(c => partNo(c.body)).length;
assert.equal(parts, 11); assert.equal(calls.length, parts + 1);                         // 11 parts + 1 small summary call
assert.ok(calls.at(-1).body.messages[1].content.length < 2000);                         // the summary call does not grow with the call
assert.equal(m.summary, 'merged');
assert.deepEqual(m.fields.map(f => f.value), ['shopify']);                              // fields: first part that said it
assert.deepEqual(m.actions.map(a => a.title), ['Send proposal', 'Send the deck']);      // actions de-duplicated
assert.equal(m.stage.key, 'propdue'); assert.deepEqual(m.risks.sort(), ['r0', 'r1']);
assert.ok(seen.every(c => c.body.max_tokens <= 2500 && !('reasoning_effort' in c.body)));  // test-model is not gpt-oss

// merging a long call: multiselect values are combined; numbers that differ between parts are dropped and flagged, not picked
{
  const { mergeParts } = await import('./agent.mjs');
  const defs = [{ key: 'services', label: 'Services', type: 'multiselect' }, { key: 'monthlySales', label: 'Monthly sales', type: 'currency' }, { key: 'aov', label: 'AOV', type: 'currency' }, { key: 'platform', label: 'Platform', type: 'select' }];
  const mm = mergeParts([
    { fields: [{ key: 'services', value: ['seo'] }, { key: 'monthlySales', value: 12500000 }, { key: 'aov', value: 4000 }, { key: 'platform', value: 'shopify' }] },
    { fields: [{ key: 'services', value: ['perf', 'seo'] }, { key: 'monthlySales', value: 5000000 }, { key: 'aov', value: 4000 }] },
  ], defs);
  const fv = Object.fromEntries(mm.fields.map(f => [f.key, f.value]));
  assert.deepEqual(fv.services, ['seo', 'perf']); assert.equal(fv.aov, 4000); assert.equal(fv.platform, 'shopify');
  assert.ok(!('monthlySales' in fv)); assert.ok(mm.risks.some(r => /Conflicting Monthly sales figures.*12500000 vs 5000000/.test(r)));
}
// the extraction guide is in the prompt: attribution, current figures, contact, website, who does the work, self-check
const sp = systemPrompt({ rules: [] });
for (const must of [/case studies, or other brands Growify mentions/, /use the CURRENT one/, /Targets, break-even/, /Never a speaker label/, /LIVE now/, /party who will DO the work/, /Creek/, /Before you answer, check silently/])
  assert.match(sp, must);

// streaming: the app asks for progress lines (one per finished part, then the summary), then the result
{
  const res = await fetch(`http://127.0.0.1:${port}/api/agent/run`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' }, body: JSON.stringify(input({ transcript: long })) });
  assert.match(res.headers.get('content-type'), /ndjson/);
  const msgs = (await res.text()).trim().split(String.fromCharCode(10)).map(l => JSON.parse(l));
  const prog = msgs.filter(m => m.progress).map(m => m.progress.done);
  assert.equal(prog[0], 0); assert.equal(prog.at(-1), msgs[0].progress.total);
  assert.equal(msgs[0].progress.total, 12); assert.equal(msgs[0].progress.provider, 'groq');      // 11 parts + the summary
  assert.deepEqual(prog, [...Array(13).keys()]);
  assert.ok('result' in msgs.at(-1));
  // an error mid-read arrives as a line, never as a broken stream
  const keep = script; script = () => ({ status: 500, body: {} });
  const bad = await fetch(`http://127.0.0.1:${port}/api/agent/run`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' }, body: JSON.stringify(input()) });
  const last = JSON.parse((await bad.text()).trim().split(String.fromCharCode(10)).at(-1));
  assert.match(last.error, /answered 500/); assert.ok(!JSON.stringify(last).includes('groq-secret'));
  script = keep;
}

// too long
r = await post(port, input({ transcript: 'x'.repeat(6000 * 22 + 10) }), {}, undefined);
assert.ok([413].includes(r.status));

// retries a rate limit, then succeeds; gives up with a clear message when it persists
let n = 0; script = () => (++n < 2 ? { status: 429, headers: { 'retry-after': '0' }, body: {} } : answer({ relevant: true, summary: 'ok', fields: [], actions: [], stage: null, unanswered: [], risks: [] }));
r = await post(port, input()); assert.equal(r.status, 200); assert.equal(JSON.parse(r.text).result.summary, 'ok');
script = () => ({ status: 429, headers: { 'retry-after': '0' }, body: {} });
r = await post(port, input()); assert.equal(r.status, 429); assert.match(JSON.parse(r.text).error, /rate limiting/);

// a model's DAILY cap moves to the next model at once (no backing off); all spent -> a clear 429
{
  const s2 = mk({ agent: createAgent({ key: 'groq-secret-key-999', model: 'm1, m2', endpoint, retryDelayMs: 5 }) }), p2 = await listen(s2);
  const tpd = { status: 429, headers: { 'retry-after': '30' }, body: { error: { message: 'Rate limit reached on tokens per day (TPD): Limit 200000' } } };
  script = body => (body.model === 'm1' ? tpd : answer({ relevant: true, summary: 'from m2' }));
  const t0 = Date.now(); r = await post(p2, input());
  assert.equal(r.status, 200); assert.equal(JSON.parse(r.text).result.summary, 'from m2'); assert.ok(Date.now() - t0 < 5000);
  assert.equal((await (await fetch(`http://127.0.0.1:${p2}/api/agent/status`)).json()).model, 'm2');
  script = () => tpd;
  r = await post(p2, input()); assert.equal(r.status, 429); assert.match(JSON.parse(r.text).error, /daily token limit/);
  assert.ok(!r.text.includes('200000'));                                                 // upstream text is never echoed
  s2.close();
}

// the model returns junk
script = () => ({ status: 200, body: { choices: [{ message: { content: 'sure! here you go' } }] } });
r = await post(port, input()); assert.equal(r.status, 502); assert.match(JSON.parse(r.text).error, /valid JSON/);
script = () => ({ status: 200, body: { choices: [{ message: { content: '```json\n{"relevant":false,"summary":""}\n```' } }] } });
r = await post(port, input()); assert.equal(r.status, 200);                              // fenced JSON is tolerated
script = () => ({ status: 500, body: { error: { message: 'internal detail groq-secret-key-999' } } });
r = await post(port, input()); assert.equal(r.status, 502); assert.ok(!r.text.includes('groq-secret-key-999'));

// request hygiene
assert.equal((await post(port, null, { Origin: 'http://evil.example' }, JSON.stringify(input()))).status, 403);
assert.equal((await post(port, null, { 'Content-Type': 'text/plain' }, JSON.stringify(input()))).status, 415);
assert.equal((await post(port, null, {}, '{not json')).status, 400);
assert.equal((await post(port, { transcript: 'x' })).status, 400);                      // missing fields/rules
assert.equal((await post(port, input({ transcript: 'y'.repeat(800 * 1024) }))).status, 413);
assert.equal((await fetch(`http://127.0.0.1:${port}/api/agent/run`)).status, 404);      // GET is not a thing here

// no Groq key
const bare = mk({ agent: createAgent({ key: '', endpoint }), agentEnvKey: '' }); const bp = await listen(bare);
assert.deepEqual(pick(await (await fetch(`http://127.0.0.1:${bp}/api/agent/status`)).json()), { configured: false, source: null, model: null });
r = await post(bp, input()); assert.equal(r.status, 503); assert.match(JSON.parse(r.text).error, /no key/);

// ---- add / replace / remove the agent key from the app
{
  const { mkdtempSync, existsSync, readFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const agentKeyFile = join(mkdtempSync(join(tmpdir(), 'ak-')), '.agent-key');
  const srv = mk({ agentKeyFile, agent: createAgent({ key: 'groq-secret-key-999', model: 'test-model', endpoint, retryDelayMs: 5 }) }), kp = await listen(srv);
  const key = (method, body, headers = {}) => fetch(`http://127.0.0.1:${kp}/api/agent/key`, { method, headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173', ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async r => ({ status: r.status, text: await r.text() }));
  let k = await key('POST', { key: 'nope' }); assert.equal(k.status, 400);                                   // not key-shaped
  k = await key('POST', { key: 'bad-groq-0123456789abcdef' }); assert.equal(k.status, 400); assert.match(k.text, /did not accept/); assert.ok(!existsSync(agentKeyFile));
  assert.equal((await key('POST', { key: 'good-groq-0123456789abcdef' }, { Origin: 'http://evil.example' })).status, 403);
  k = await key('POST', { key: 'good-groq-0123456789abcdef' });
  assert.deepEqual(pick(JSON.parse(k.text)), { configured: true, source: 'app', model: 'test-model' }); assert.ok(!k.text.includes('good-groq'));
  assert.equal(readFileSync(agentKeyFile, 'utf8'), 'good-groq-0123456789abcdef');
  script = () => answer({ relevant: true, summary: 'new key' });
  assert.equal((await post(kp, input())).status, 200); assert.equal(seen[seen.length - 1].auth, 'Bearer good-groq-0123456789abcdef');   // the new key is used at once
  const restarted = mk({ agentKeyFile, agent: createAgent({ key: 'groq-secret-key-999', model: 'test-model', endpoint }) }), rp = await listen(restarted);
  assert.equal((await (await fetch(`http://127.0.0.1:${rp}/api/agent/status`)).json()).source, 'app');   // survives a restart
  restarted.close();
  k = await key('DELETE');                                                                                    // remove -> back to the .env key
  assert.deepEqual(pick(JSON.parse(k.text)), { configured: true, source: 'env', model: 'test-model' }); assert.ok(!existsSync(agentKeyFile));
  assert.equal((await post(kp, input())).status, 200); assert.equal(seen[seen.length - 1].auth, 'Bearer groq-secret-key-999');
  srv.close();
  // with no .env key, removing leaves the agent without a key
  const lone = mk({ agentKeyFile, agentEnvKey: '', agent: createAgent({ key: '', endpoint }) }), lp2 = await listen(lone);
  const k2 = (m, b) => fetch(`http://127.0.0.1:${lp2}/api/agent/key`, { method: m, headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' }, ...(b ? { body: JSON.stringify(b) } : {}) }).then(r => r.json());
  assert.equal((await k2('POST', { key: 'good-groq-0123456789abcdef' })).configured, true);
  assert.deepEqual(pick(await k2('DELETE')), { configured: false, source: null, model: null });
  lone.close();
}

// rate limit across callers
script = () => answer({ relevant: true, summary: 'ok', fields: [], actions: [], stage: null, unanswered: [], risks: [] });
const limited = mk({ rate: { max: 2, windowMs: 1e6 } }); const lp = await listen(limited);
assert.equal((await post(lp, input())).status, 200); assert.equal((await post(lp, input())).status, 200);
r = await post(lp, input()); assert.equal(r.status, 429); assert.match(JSON.parse(r.text).error, /Too many/);
assert.ok(JSON.parse(r.text).retryAfterMs > 0 && JSON.parse(r.text).retryAfterMs <= 1e6);   // tells the app when a slot frees up

// ---- Claude: its own key, chosen in the app; the whole call in ONE request through Anthropic's SDK (stand-in API here)
{
  const { mkdtempSync, readFileSync, existsSync } = await import('node:fs');
  const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const asked = [];
  let reply = () => ({ status: 200, body: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn', stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: JSON.stringify({ relevant: true, brand: 'Plutch Designs', contact: 'Japreet', summary: '- one', fields: [], actions: [], stage: null, risks: [] }) }] } });
  const anth = http.createServer((req, res) => {
    let b = ''; req.on('data', c => (b += c)); req.on('end', () => {
      // the SDK sends the key as a Bearer token (API version 2026-10-21); older versions used x-api-key
      const given = req.headers['x-api-key'] ?? String(req.headers.authorization ?? '').replace(/^Bearer /, '');
      const ok = given === 'sk-ant-good-0123456789abcdef';
      if (req.method === 'GET') return res.writeHead(ok ? 200 : 401, { 'Content-Type': 'application/json' }).end(ok ? '{"data":[],"has_more":false,"first_id":null,"last_id":null}' : '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}');
      asked.push({ body: JSON.parse(b), headers: req.headers });
      const r = ok ? reply() : { status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } };
      res.writeHead(r.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(r.body));
    });
  });
  const ap = await listen(anth);
  const dir = mkdtempSync(join(tmpdir(), 'ck-')), claudeKeyFile = join(dir, 'claude-key'), providerFile = join(dir, 'provider');
  const both = () => createAgent({ key: 'groq-secret-key-999', model: 'test-model', endpoint, retryDelayMs: 5, claudeBaseURL: `http://127.0.0.1:${ap}` });
  const srv = mk({ claudeKeyFile, providerFile, agent: both() }), cp = await listen(srv);
  const req2 = (path, method, body) => fetch(`http://127.0.0.1:${cp}${path}`, { method, headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(async r => ({ status: r.status, json: await r.json() }));
  let st = await req2('/api/agent/status', 'GET');
  assert.equal(st.json.provider, 'groq'); assert.equal(st.json.providers.claude.configured, false); assert.equal(st.json.providers.claude.model, 'claude-opus-5-5');
  // a wrong Claude key is refused (checked by listing models: no tokens); a right one is saved, never echoed
  let k = await req2('/api/agent/key', 'POST', { key: 'sk-ant-bad-0123456789abcdef', provider: 'claude' });
  assert.equal(k.status, 400); assert.ok(!existsSync(claudeKeyFile));
  k = await req2('/api/agent/key', 'POST', { key: 'sk-ant-good-0123456789abcdef', provider: 'claude' });
  assert.equal(k.status, 200); assert.equal(k.json.providers.claude.configured, true); assert.equal(k.json.providers.claude.source, 'app');
  assert.ok(!JSON.stringify(k.json).includes('sk-ant-good')); assert.equal(readFileSync(claudeKeyFile, 'utf8'), 'sk-ant-good-0123456789abcdef');
  assert.equal(k.json.provider, 'groq');                                                    // adding a key does not switch provider
  // switch to Claude: a long call goes in ONE request (Groq would need many parts)
  st = await req2('/api/agent/provider', 'POST', { provider: 'claude' });
  assert.equal(st.json.provider, 'claude'); assert.equal(st.json.model, 'claude-opus-5-5'); assert.equal(readFileSync(providerFile, 'utf8'), 'claude');
  const long = ('Client: ' + 'word '.repeat(40) + '\n').repeat(300);
  const r2 = await post(cp, input({ transcript: long }));
  assert.equal(r2.status, 200); assert.equal(JSON.parse(r2.text).result.contact, 'Japreet');
  assert.equal(asked.length, 1);
  const sent = asked[0];
  assert.equal(sent.body.model, 'claude-opus-5-5'); assert.equal(sent.headers.authorization, 'Bearer sk-ant-good-0123456789abcdef');
  assert.equal(sent.body.output_config.effort, 'medium'); assert.equal(sent.body.output_config.format.type, 'json_schema');
  assert.deepEqual(sent.body.output_config.format.schema.required, ['relevant', 'brand', 'contact', 'summary', 'fields', 'actions', 'stage', 'risks']);
  assert.equal(sent.body.fallbacks, 'default'); assert.match(sent.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);   // refusal fallback on
  assert.ok(!('temperature' in sent.body) && !('thinking' in sent.body));
  assert.match(sent.body.system, /Attribution: the most important rule/); assert.equal(sent.body.messages.length, 1); assert.match(sent.body.messages[0].content, /word word/);
  assert.ok(!/part \d of/.test(sent.body.messages[0].content));                            // not split
  // a refusal and a cut-off answer are clear errors; the key is never echoed
  reply = () => ({ status: 200, body: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'refusal', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 }, content: [] } });
  let bad = await post(cp, input()); assert.equal(bad.status, 422); assert.match(JSON.parse(bad.text).error, /declined/);
  reply = () => ({ status: 200, body: { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'max_tokens', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 16000 }, content: [{ type: 'text', text: '{"rel' }] } });
  bad = await post(cp, input()); assert.equal(bad.status, 502); assert.match(JSON.parse(bad.text).error, /cut off/); assert.ok(!bad.text.includes('sk-ant'));
  // the choice survives a restart; removing the Claude key leaves Groq untouched
  const again = mk({ claudeKeyFile, providerFile, agent: both() }), gp2 = await listen(again);
  const st2 = await (await fetch(`http://127.0.0.1:${gp2}/api/agent/status`)).json();
  assert.equal(st2.provider, 'claude'); assert.equal(st2.providers.claude.configured, true); again.close();
  st = await req2('/api/agent/key?provider=claude', 'DELETE');
  assert.equal(st.json.providers.claude.configured, false); assert.equal(st.json.providers.groq.configured, true); assert.ok(!existsSync(claudeKeyFile));
  assert.equal(st.json.configured, false);                                                  // Claude is still chosen but has no key now
  await req2('/api/agent/provider', 'POST', { provider: 'groq' });
  assert.equal((await post(cp, input())).status, 200);                                       // back on Groq
  assert.equal((await req2('/api/agent/provider', 'POST', { provider: 'openai' })).status, 400);
  srv.close(); anth.close();
}

for (const s of [proxy, bare, limited, groq]) s.close();
console.log('agent server OK');
