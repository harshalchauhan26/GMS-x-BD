// The intake API online (Netlify Functions): the same /api routes as server/proxy.mjs, for the team app on the web.
//   netlify/functions/api.mjs              every /api request
//   netlify/functions/agent-background.mjs reads a call (up to 15 minutes; a normal function stops at 30-60 s)
// Security (see SECURITY.md):
// - every request needs a signed-in member of the team: the Supabase token is checked against the database (rpc my_role)
// - only an owner or admin may add, replace or remove keys, or switch the AI provider
// - keys added in the app are kept in Netlify Blobs; otherwise the Netlify environment variables are used. Never sent back.
import { AgentError, createAgent } from './agent.mjs';
import { ffQuery, KEY_SHAPE, LIST, ONE, WHO } from './fireflies.mjs';

const MAX_BODY = 700 * 1024;
const FF = () => process.env.FIREFLIES_ENDPOINT || 'https://api.fireflies.ai/graphql';
const SB = () => (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
const ANON = () => process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const JOB_ID = /^[0-9a-f-]{36}$/;

export const json = (status, obj) => new Response(JSON.stringify(obj), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' },
});

/** The caller's role in the team ('owner' | 'admin' | 'member'), or null when not signed in or not a member. */
export async function roleOf(req) {
  const token = /^Bearer ([\w.-]{20,4096})$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token || !SB() || !ANON()) return null;
  try {
    const r = await fetch(`${SB()}/rest/v1/rpc/my_role`, {
      method: 'POST', body: '{}', signal: AbortSignal.timeout(10000),
      headers: { apikey: ANON(), Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    if (!r.ok) return null;
    const role = await r.json();
    return ['owner', 'admin', 'member'].includes(role) ? role : null;
  } catch { return null; }
}

/** Keys and provider: one saved from the app (Netlify Blobs) wins over the Netlify environment variable. */
export async function settings(keys) {
  const saved = (await keys.get('keys', { type: 'json' })) ?? {};
  const env = { fireflies: process.env.FIREFLIES_API_KEY || '', groq: process.env.GROQ_API_KEY || '', claude: process.env.BD_CLAUDE_API_KEY || '' };
  const k = { fireflies: saved.fireflies || env.fireflies, groq: saved.groq || env.groq, claude: saved.claude || env.claude };
  const chosen = saved.provider || process.env.BD_AGENT_PROVIDER || (k.claude && !k.groq ? 'claude' : 'groq');
  const source = w => (saved[w] ? 'app' : env[w] ? 'env' : null);
  const fallback = typeof saved.fallback === 'boolean' ? saved.fallback : process.env.BD_AGENT_FALLBACK !== 'off';
  return { saved, ...k, provider: chosen === 'claude' ? 'claude' : 'groq', fallback, source };
}
export const agentFor = s => createAgent({ key: s.groq, claudeKey: s.claude, provider: s.provider, fallback: s.fallback });

function agentStatus(s) {
  const agent = agentFor(s), ps = agent.providers();
  return { configured: agent.configured, provider: agent.provider, fallback: agent.fallback, source: s.source(agent.provider), model: agent.configured ? agent.model : null,
    providers: { groq: { ...ps.groq, source: s.source('groq') }, claude: { ...ps.claude, source: s.source('claude') } } };
}

async function body(req) {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new AgentError('That request is too large.', 413);
  try { return JSON.parse(text); } catch { throw new AgentError('That request was not valid JSON.', 400); }
}

/**
 * One /api request. keys/jobs are Netlify Blobs stores (tests pass in-memory ones); startJob hands a job to the background
 * function. Reading a call returns 202 { job } at once; the app then polls /api/agent/job/<id> for progress and the result.
 */
export async function handle(req, { keys, jobs, startJob }) {
  try {
    const role = await roleOf(req);
    if (!role) return json(401, { error: 'Sign in to the team app to use call intake.' });
    const staff = role === 'owner' || role === 'admin';
    const url = new URL(req.url), path = url.pathname, method = req.method;
    // a page on another site must not be able to call us with a member's token (tokens are not cookies, but be strict)
    const site = req.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') return json(403, { error: 'Not allowed from another site.' });
    if (method === 'POST' && !String(req.headers.get('content-type') ?? '').startsWith('application/json')) return json(415, { error: 'Send JSON.' });
    const isKeyChange = ((path === '/api/fireflies/key' || path === '/api/agent/key') && (method === 'POST' || method === 'DELETE')) || (path === '/api/agent/provider' && method === 'POST');
    if (isKeyChange && !staff) return json(403, { error: 'Only an owner or admin can change the keys.' });
    const s = await settings(keys);
    const save = patch => keys.setJSON('keys', { ...s.saved, ...patch });

    if (path === '/api/fireflies/key' && method === 'DELETE') {
      await save({ fireflies: undefined });
      return json(200, { configured: !!(process.env.FIREFLIES_API_KEY), source: process.env.FIREFLIES_API_KEY ? 'env' : null });
    }
    if (path === '/api/fireflies/key' && method === 'POST') {
      const k = String((await body(req))?.key ?? '').trim();
      if (!KEY_SHAPE.test(k)) return json(400, { error: 'That does not look like a Fireflies API key.' });
      let who;
      try { who = await ffQuery(FF(), k, WHO, {}); } catch (e) { return json(e?.upstream ? 400 : 502, { error: e?.upstream ? 'Fireflies did not accept this key.' : 'Could not reach Fireflies to check the key.' }); }
      await save({ fireflies: k });
      return json(200, { configured: true, source: 'app', account: who?.user?.name ?? null });
    }
    if (path === '/api/agent/key' && method === 'DELETE') {
      const which = url.searchParams.get('provider') === 'claude' ? 'claude' : 'groq';
      await save({ [which]: undefined });
      return json(200, agentStatus(await settings(keys)));
    }
    if (path === '/api/agent/key' && method === 'POST') {
      const b = await body(req), which = b?.provider === 'claude' ? 'claude' : 'groq', k = String(b?.key ?? '').trim();
      if (!KEY_SHAPE.test(k)) return json(400, { error: 'That does not look like an API key.' });
      if (!(await agentFor(s).verify(k, which))) return json(400, { error: 'The model provider did not accept this key.' });
      await save({ [which]: k });
      return json(200, agentStatus(await settings(keys)));
    }
    if (path === '/api/agent/provider' && method === 'POST') {
      const b = await body(req), p = b?.provider;
      if (typeof b?.fallback === 'boolean') await save({ fallback: b.fallback });
      else if (p !== 'groq' && p !== 'claude') return json(400, { error: 'Unknown provider.' });
      else await save({ provider: p });
      return json(200, agentStatus(await settings(keys)));
    }
    if (path === '/api/agent/run' && method === 'POST') {
      if (!agentFor(s).configured) return json(503, { error: 'The AI agent has no key. Add one in Call intake → Sources.' });
      const input = await body(req);
      if (!input || typeof input.transcript !== 'string' || !Array.isArray(input.fields) || !Array.isArray(input.rules)) return json(400, { error: 'Missing transcript, fields or rules.' });
      // ponytail: no per-window cap like the local server's; only signed-in members get here. Add a Blobs counter if spend needs a hard cap.
      const id = crypto.randomUUID();
      await jobs.setJSON(`${id}/input`, input);
      await jobs.setJSON(id, { state: 'queued' });
      await startJob(id);
      return json(202, { job: id });
    }
    const jm = /^\/api\/agent\/job\/([\w-]+)$/.exec(path);
    if (jm && method === 'GET') {
      if (!JOB_ID.test(jm[1])) return json(404, { error: 'No such read.' });
      const job = await jobs.get(jm[1], { type: 'json' });
      if (!job) return json(404, { error: 'No such read.' });
      if (job.state === 'done' || job.state === 'error') await jobs.delete(jm[1]);   // handed over once, then gone
      return json(200, job);
    }

    if (method !== 'GET') return json(405, { error: 'Not allowed.' });
    if (path === '/api/agent/status') return json(200, agentStatus(s));
    if (path === '/api/fireflies/status') {
      if (!s.fireflies) return json(200, { configured: false, source: null });
      let account = null;
      try { account = (await ffQuery(FF(), s.fireflies, WHO, {}))?.user?.name ?? null; } catch { /* shown as connected without a name */ }
      return json(200, { configured: true, source: s.source('fireflies'), ...(account ? { account } : {}) });
    }
    if (!s.fireflies) return json(503, { error: 'Fireflies is not connected. Add the API key in Call intake → Sources.' });
    if (path === '/api/fireflies/transcripts') {
      const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get('limit') ?? '20', 10) || 20));
      const skip = Math.min(10000, Math.max(0, parseInt(url.searchParams.get('skip') ?? '0', 10) || 0));
      return json(200, { transcripts: (await ffQuery(FF(), s.fireflies, LIST, { limit, skip })).transcripts ?? [] });
    }
    const m = /^\/api\/fireflies\/transcripts\/([\w-]{1,64})$/.exec(path);
    if (m) {
      const t = (await ffQuery(FF(), s.fireflies, ONE, { id: m[1] })).transcript;
      return t ? json(200, { transcript: t }) : json(404, { error: 'No such transcript.' });
    }
    return json(404, { error: 'Not found.' });
  } catch (e) {
    // never echo anything that could contain a key: our own errors and Fireflies' messages are safe, everything else is generic
    if (e instanceof AgentError) return json(e.status, { error: e.message });
    return json(502, { error: e?.upstream ? `Fireflies said: ${e.message}` : 'Could not reach Fireflies.' });
  }
}

/** The background read: only a job a signed-in member queued (its input is in Blobs), and only once. */
export async function runJob(id, { keys, jobs }) {
  if (typeof id !== 'string' || !JOB_ID.test(id)) return;
  const [job, input] = await Promise.all([jobs.get(id, { type: 'json' }), jobs.get(`${id}/input`, { type: 'json' })]);
  if (job?.state !== 'queued' || !input) return;
  await jobs.delete(`${id}/input`);
  await jobs.setJSON(id, { state: 'running' });
  let writes = Promise.resolve();   // progress writes in order, all finished before the result is written
  try {
    const result = await agentFor(await settings(keys)).run(input, p => { writes = writes.then(() => jobs.setJSON(id, { state: 'running', progress: p })); });
    await writes;
    await jobs.setJSON(id, { state: 'done', result });
  } catch (e) {
    await writes.catch(() => {});
    await jobs.setJSON(id, { state: 'error', error: e instanceof AgentError ? e.message : 'The agent failed.', status: e instanceof AgentError ? e.status : 502 });
  }
}
