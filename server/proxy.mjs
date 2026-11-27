// Intake server: holds the Fireflies and Groq keys so they never reach the browser.
//   npm run proxy          (reads .env, see .env.example)
// The app calls /api/*; Vite forwards /api to this server in dev.
// Security: see SECURITY.md. Local names only, no cross-site callers, keys kept outside the project and never echoed.
import http from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AgentError, createAgent } from './agent.mjs';

// duration is in minutes per Fireflies' docs; participants are email addresses
const LIST = 'query($limit:Int,$skip:Int){ transcripts(limit:$limit,skip:$skip){ id title date duration participants organizer_email } }';
const WHO = 'query{ user{ name } }';
/**
 * Keys added in the app live in a per-user folder OUTSIDE the project, because the project may sit in a cloud-synced folder
 * (OneDrive, Dropbox...): %LOCALAPPDATA%\\bd-dashboard on Windows, ~/.bd-dashboard elsewhere, or BD_KEYS_DIR. They are never
 * sent back to the browser.
 */
export const KEYS_DIR = process.env.BD_KEYS_DIR || (process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'bd-dashboard') : join(homedir(), '.bd-dashboard'));
const KEY_FILE = join(KEYS_DIR, 'fireflies-key');
const AGENT_KEY_FILE = join(KEYS_DIR, 'agent-key');
const CLAUDE_KEY_FILE = join(KEYS_DIR, 'claude-key');
const PROVIDER_FILE = join(KEYS_DIR, 'agent-provider');
// where earlier versions kept them, inside the project folder; moved out on start
const LEGACY = [[fileURLToPath(new URL('./.fireflies-key', import.meta.url)), KEY_FILE], [fileURLToPath(new URL('./.agent-key', import.meta.url)), AGENT_KEY_FILE]];
const writeKey = (f, v) => { mkdirSync(dirname(f), { recursive: true, mode: 0o700 }); writeFileSync(f, v, { mode: 0o600 }); };
/** Move keys from old locations to new ones (the new one wins if both exist), then delete the old copy. */
export function migrateKeys(pairs = LEGACY) {
  const moved = [];
  for (const [from, to] of pairs) {
    if (!existsSync(from)) continue;
    if (!existsSync(to)) writeKey(to, readFileSync(from, 'utf8').trim());
    rmSync(from, { force: true });
    moved.push(to);
  }
  return moved;
}
// who may talk to this server at all: only requests addressed to this machine by a local name (blocks DNS rebinding)
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const KEY_SHAPE = /^[\w.:-]{16,256}$/;
const ONE = 'query($id:String!){ transcript(id:$id){ id title date participants sentences{ speaker_name text } summary{ overview action_items } } }';
const DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173', 'http://127.0.0.1:4173'];
const MAX_BODY = 700 * 1024;
const RATE = { max: 20, windowMs: 10 * 60 * 1000 };   // model calls per window, across all callers

export function createProxy({
  key: envKey = process.env.FIREFLIES_API_KEY,
  endpoint = process.env.FIREFLIES_ENDPOINT || 'https://api.fireflies.ai/graphql',
  origin = process.env.ALLOW_ORIGIN ? process.env.ALLOW_ORIGIN.split(',') : DEV_ORIGINS,
  agent = createAgent(),
  rate = RATE,
  keyFile = KEY_FILE,                       // null = do not persist (tests)
  agentKeyFile = AGENT_KEY_FILE,
  agentEnvKey = process.env.GROQ_API_KEY,
  claudeKeyFile = CLAUDE_KEY_FILE,
  claudeEnvKey = process.env.BD_CLAUDE_API_KEY,
  providerFile = PROVIDER_FILE,
} = {}) {
  const origins = [].concat(origin);
  const calls = [], keyTries = [];
  if (keyFile === KEY_FILE || agentKeyFile === AGENT_KEY_FILE) migrateKeys();
  // a key added in the app (saved on this server) wins over .env; removing it falls back to the .env key
  const readKey = f => { if (!f) return null; try { return readFileSync(f, 'utf8').trim() || null; } catch { return null; } };
  let saved = readKey(keyFile);
  const current = () => saved || envKey;
  // the agent's two providers, each with its own key (app key wins over .env), and which one reads calls
  const saved2 = { groq: readKey(agentKeyFile), claude: readKey(claudeKeyFile) };
  const envOf = { groq: agentEnvKey, claude: claudeEnvKey };
  const fileOf = { groq: agentKeyFile, claude: claudeKeyFile };
  if (saved2.groq) agent.setKey(saved2.groq, 'groq');
  if (saved2.claude) agent.setKey(saved2.claude, 'claude');
  const chosen = readKey(providerFile);
  if (chosen) agent.setProvider(chosen);
  const sourceOf = which => (saved2[which] ? 'app' : envOf[which] && agent.providers()[which].configured ? 'env' : null);
  const agentStatus = () => {
    const ps = agent.providers();
    return { configured: agent.configured, provider: agent.provider, source: sourceOf(agent.provider), model: agent.configured ? agent.model : null,
      providers: { groq: { ...ps.groq, source: sourceOf('groq') }, claude: { ...ps.claude, source: sourceOf('claude') } } };
  };
  let account = null;                       // the Fireflies user's name, for "Connected as ..."

  async function gql(query, variables, key = current()) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(15000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.errors?.length) throw Object.assign(new Error(body.errors?.[0]?.message || `Fireflies answered ${res.status}.`), { upstream: true });
    return body.data;
  }

  const readBody = (req) => new Promise((resolve, reject) => {
    let size = 0, over = false; const chunks = [];
    // past the cap: keep reading and throwing the data away, so the client still receives our 413 instead of a dropped connection
    req.on('data', c => { size += c.length; if (over) return; if (size > MAX_BODY) { over = true; chunks.length = 0; reject(new AgentError('That request is too large.', 413)); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => reject(new AgentError('Could not read the request.', 400)));
  });

  return http.createServer(async (req, res) => {
    const send = (code, obj) => {
      const h = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer' };
      if (req.headers.origin && origins.includes(req.headers.origin)) h['Access-Control-Allow-Origin'] = req.headers.origin;   // same-origin via Vite needs none
      res.writeHead(code, h).end(JSON.stringify(obj));
    };
    try {
      // ---- the gate, before any route. Only this machine, by a local name (a rebinding attacker's domain is refused).
      const host = String(req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '');
      if (!LOCAL_HOSTS.has(host)) return send(403, { error: 'Not allowed.' });
      // a page on another site must not be able to make the browser call us, even for reads that cost Fireflies quota
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin' && site !== 'none') return send(403, { error: 'Not allowed from another site.' });
      if (req.headers.origin && !origins.includes(req.headers.origin)) return send(403, { error: 'Not allowed from this origin.' });
      const url = new URL(req.url, 'http://x');
      // anything that changes state or spends a key: our origin only, and JSON (which forces a CORS preflight from other sites)
      const guarded = () => {
        if (req.headers.origin && !origins.includes(req.headers.origin)) return send(403, { error: 'Not allowed from this origin.' }), false;
        if (req.method === 'POST' && !String(req.headers['content-type'] ?? '').startsWith('application/json')) return send(415, { error: 'Send JSON.' }), false;
        return true;
      };
      // a key sent from the app: rate-limited (10 tries per 10 minutes, both keys together); '' if it is not key-shaped
      const keyFromBody = async () => {
        const now = Date.now();
        while (keyTries.length && now - keyTries[0] > 10 * 60 * 1000) keyTries.shift();
        if (keyTries.length >= 10) { send(429, { error: 'Too many attempts. Try again in a few minutes.' }); return null; }
        keyTries.push(now);
        let body;
        try { body = JSON.parse(await readBody(req)); } catch (e) { if (e instanceof AgentError) throw e; send(400, { error: 'That request was not valid JSON.' }); return null; }
        const k = typeof body?.key === 'string' ? body.key.trim() : '';
        return KEY_SHAPE.test(k) ? k : '';
      };

      // the agent-key form sends { key, provider }: parsed once, rate-limited like any key
      const providerFromBody = async () => {
        const now = Date.now();
        while (keyTries.length && now - keyTries[0] > 10 * 60 * 1000) keyTries.shift();
        if (keyTries.length >= 10) { send(429, { error: 'Too many attempts. Try again in a few minutes.' }); return null; }
        keyTries.push(now);
        let body;
        try { body = JSON.parse(await readBody(req)); } catch (e) { if (e instanceof AgentError) throw e; send(400, { error: 'That request was not valid JSON.' }); return null; }
        const k = typeof body?.key === 'string' ? body.key.trim() : '';
        return { key: KEY_SHAPE.test(k) ? k : '', provider: body?.provider === 'claude' ? 'claude' : 'groq' };
      };

      // ---- add / replace / remove the AI agent's key from the app. Checked with the provider first, never sent back.
      if (url.pathname === '/api/agent/key' && (req.method === 'POST' || req.method === 'DELETE')) {
        if (!guarded()) return;
        if (req.method === 'DELETE') {
          const which = url.searchParams.get('provider') === 'claude' ? 'claude' : 'groq';
          saved2[which] = null; agent.setKey(envOf[which], which);
          if (fileOf[which]) rmSync(fileOf[which], { force: true });
          return send(200, agentStatus());
        }
        const which = await providerFromBody();
        if (which === null) return;
        const candidate = which.key;
        if (!candidate) return send(400, { error: 'That does not look like an API key.' });
        if (!(await agent.verify(candidate, which.provider))) return send(400, { error: 'The model provider did not accept this key.' });
        saved2[which.provider] = candidate; agent.setKey(candidate, which.provider);
        if (fileOf[which.provider]) writeKey(fileOf[which.provider], candidate);
        return send(200, agentStatus());
      }
      // ---- which provider reads calls
      if (url.pathname === '/api/agent/provider' && req.method === 'POST') {
        if (!guarded()) return;
        let body;
        try { body = JSON.parse(await readBody(req)); } catch (e) { if (e instanceof AgentError) throw e; return send(400, { error: 'That request was not valid JSON.' }); }
        if (body?.provider !== 'groq' && body?.provider !== 'claude') return send(400, { error: 'Unknown provider.' });
        agent.setProvider(body.provider);
        if (providerFile) writeKey(providerFile, body.provider);
        return send(200, agentStatus());
      }

      // ---- connect / disconnect Fireflies from the app. The key is checked with Fireflies first and never sent back.
      if (url.pathname === '/api/fireflies/key' && (req.method === 'POST' || req.method === 'DELETE')) {
        if (!guarded()) return;
        if (req.method === 'DELETE') {
          saved = null; account = null;
          if (keyFile) rmSync(keyFile, { force: true });
          return send(200, { configured: !!current(), source: envKey ? 'env' : null });
        }
        const candidate = await keyFromBody();
        if (candidate === null) return;
        if (!candidate) return send(400, { error: 'That does not look like a Fireflies API key.' });
        let who;
        try { who = await gql(WHO, {}, candidate); } catch (e) { return send(e?.upstream ? 400 : 502, { error: e?.upstream ? 'Fireflies did not accept this key.' : 'Could not reach Fireflies to check the key.' }); }
        saved = candidate; account = who?.user?.name ?? null;
        if (keyFile) writeKey(keyFile, candidate);
        return send(200, { configured: true, source: 'app', account });
      }

      if (req.method === 'POST' && url.pathname === '/api/agent/run') {
        // a cross-site page must not be able to spend the model key
        if (!guarded()) return;
        if (!agent.configured) return send(503, { error: 'The AI agent has no key. Add one in Call intake → Sources.' });
        const now = Date.now();
        while (calls.length && now - calls[0] > rate.windowMs) calls.shift();
        if (calls.length >= rate.max) return send(429, { error: 'Too many agent runs in a short time. Try again in a few minutes.', retryAfterMs: Math.max(0, rate.windowMs - (now - calls[0])) });
        let input;
        try { input = JSON.parse(await readBody(req)); } catch (e) { if (e instanceof AgentError) throw e; return send(400, { error: 'That request was not valid JSON.' }); }
        if (!input || typeof input.transcript !== 'string' || !Array.isArray(input.fields) || !Array.isArray(input.rules)) return send(400, { error: 'Missing transcript, fields or rules.' });
        calls.push(now);
        // the app asks for a stream (Accept: application/x-ndjson) to show a progress bar: one JSON line per finished
        // step, then the result (or the error). Plain JSON otherwise.
        if (!String(req.headers.accept ?? '').includes('application/x-ndjson')) return send(200, { result: await agent.run(input) });
        const h = { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer' };
        if (req.headers.origin && origins.includes(req.headers.origin)) h['Access-Control-Allow-Origin'] = req.headers.origin;
        res.writeHead(200, h);
        const line = o => res.write(JSON.stringify(o) + String.fromCharCode(10));
        try { line({ result: await agent.run(input, p => line({ progress: p })) }); }
        catch (e) { line({ error: e instanceof AgentError ? e.message : 'The agent failed.', status: e instanceof AgentError ? e.status : 502 }); }
        return void res.end();
      }

      if (req.method !== 'GET') return send(405, { error: 'Not allowed.' });
      if (url.pathname === '/api/fireflies/status') {
        if (current() && !account) try { account = (await gql(WHO, {}))?.user?.name ?? null; } catch { /* shown as connected without a name */ }
        return send(200, { configured: !!current(), source: saved ? 'app' : envKey ? 'env' : null, ...(current() && account ? { account } : {}) });
      }
      if (url.pathname === '/api/agent/status') return send(200, agentStatus());
      if (!current()) return send(503, { error: 'Fireflies is not connected. Add the API key in Call intake → Sources.' });
      if (url.pathname === '/api/fireflies/transcripts') {
        const limit = Math.min(50, Math.max(1, parseInt(url.searchParams.get('limit') ?? '20', 10) || 20));
        const skip = Math.min(10000, Math.max(0, parseInt(url.searchParams.get('skip') ?? '0', 10) || 0));
        return send(200, { transcripts: (await gql(LIST, { limit, skip })).transcripts ?? [] });
      }
      const m = /^\/api\/fireflies\/transcripts\/([\w-]{1,64})$/.exec(url.pathname);
      if (m) {
        const t = (await gql(ONE, { id: m[1] })).transcript;
        return t ? send(200, { transcript: t }) : send(404, { error: 'No such transcript.' });
      }
      send(404, { error: 'Not found.' });
    } catch (e) {
      // never echo anything that could contain a key: our own errors and Fireflies' messages are safe, everything else is generic
      if (e instanceof AgentError) return send(e.status, { error: e.message });
      send(502, { error: e?.upstream ? `Fireflies said: ${e.message}` : 'Could not reach Fireflies.' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 8787;
  createProxy().listen(port, '127.0.0.1', () => console.log(
    `Intake server on http://127.0.0.1:${port}  (keys from .env, or added in the app under Call intake → Sources; an app key wins)`));
}
