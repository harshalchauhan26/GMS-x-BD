// The Claude provider for the call-reading agent, through Anthropic's official SDK. Groq stays in agent.mjs; the intake
// server picks whichever provider is selected in the app. Like Groq's answer, Claude's is untrusted: the browser validates it.
import Anthropic from '@anthropic-ai/sdk';
import { AgentError } from './agent.mjs';

export const CLAUDE_MODEL = process.env.BD_CLAUDE_MODEL || 'claude-opus-5-5';

// The agent's answer, as a JSON schema: Claude's structured output guarantees the reply parses and has these keys.
// Values are typed loosely on purpose (a field can be text, a number, yes/no or a list); the app coerces them per field.
const nullable = t => ({ anyOf: [t, { type: 'null' }] });
const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['relevant', 'brand', 'contact', 'summary', 'fields', 'actions', 'stage', 'risks'],
  properties: {
    relevant: { type: 'boolean' },
    brand: nullable({ type: 'string' }),
    contact: nullable({ type: 'string' }),
    summary: { type: 'string' },
    fields: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'value', 'evidence'], properties: {
      key: { type: 'string' },
      value: { anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }, { type: 'array', items: { type: 'string' } }, { type: 'null' }] },
      evidence: { type: 'string' } } } },
    actions: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['title', 'who', 'person', 'due', 'evidence'], properties: {
      title: { type: 'string' }, who: { type: 'string', enum: ['growify', 'client'] },
      person: nullable({ type: 'string' }), due: nullable({ type: 'string' }), evidence: { type: 'string' } } } },
    stage: nullable({ type: 'object', additionalProperties: false, required: ['key', 'evidence'], properties: { key: { type: 'string' }, evidence: { type: 'string' } } }),
    risks: { type: 'array', items: { type: 'string' } },
  },
};
// the summary-merge call (only used if a transcript is ever split) has its own small shape
const SUMMARY_SCHEMA = { type: 'object', additionalProperties: false, required: ['summary'], properties: { summary: { type: 'string' } } };

/**
 * chat(messages) for the agent: system + user messages in, the parsed JSON object out.
 * Effort "medium" (Claude Opus 5.5's default, set explicitly); BD_CLAUDE_EFFORT overrides it (an app-specific name: tools like Claude Code set their own CLAUDE_* variables). Refusal fallback is on: if Claude
 * declines on safety grounds, Anthropic re-runs the request on its fallback model in the same call.
 */
export function createClaudeChat({ key, model = CLAUDE_MODEL, baseURL = process.env.BD_ANTHROPIC_BASE_URL, effort = process.env.BD_CLAUDE_EFFORT || 'medium' } = {}) {
  const client = () => new Anthropic({ apiKey: key(), ...(baseURL ? { baseURL } : {}), maxRetries: 3 });
  async function chat(messages) {
    const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
    const user = messages.filter(m => m.role !== 'system');
    const wantsSummaryOnly = /Reply with ONE JSON object: \{"summary": string\}/.test(user.at(-1)?.content ?? '');
    let res;
    try {
      res = await client().beta.messages.create({
        model, max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort, format: { type: 'json_schema', schema: wantsSummaryOnly ? SUMMARY_SCHEMA : SCHEMA } },
        system, messages: user.map(m => ({ role: 'user', content: m.content })),
      });
    } catch (e) {
      // typed SDK errors, most specific first; never echo the upstream message (it could mention account details)
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AgentError('Claude did not accept the API key.', 502);
      // exhausted: Claude cannot read now (rate limit, no credit left, overloaded); the agent may hand the call to Groq
      const out = (msg, status) => Object.assign(new AgentError(msg, status), { exhausted: true });
      if (e instanceof Anthropic.RateLimitError) throw out('Claude is rate limiting. Try again in a minute.', 429);
      if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) throw out('Claude has no credit left. Add credit in the Claude Console.', 402);
      if (e instanceof Anthropic.BadRequestError) throw new AgentError('Claude rejected the request.', 502);
      if (e instanceof Anthropic.APIError && (e.status === 529 || e.status === 503)) throw out('Claude is overloaded. Try again in a few minutes.', 503);
      if (e instanceof Anthropic.APIError) throw new AgentError(`Claude answered ${e.status ?? 'with an error'}.`, 502);
      throw new AgentError('Could not reach Claude.');
    }
    if (res.stop_reason === 'refusal') throw new AgentError('Claude declined to read this call.', 422);
    if (res.stop_reason === 'max_tokens') throw new AgentError('Claude\'s answer was cut off. Try reading the call again.', 502);
    const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
    try { return JSON.parse(text); } catch { throw new AgentError('Claude did not return valid JSON.'); }
  }
  /** Is this key accepted? Listing models costs no tokens. */
  async function verify(k) {
    try { await new Anthropic({ apiKey: k, ...(baseURL ? { baseURL } : {}), maxRetries: 0 }).models.list({ limit: 1 }); return true; }
    catch (e) {
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return false;
      throw new AgentError('Could not reach Claude to check the key.');
    }
  }
  return { chat, verify, model };
}
