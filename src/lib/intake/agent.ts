import type { AppSchema, FieldDef } from '../../config/schema';
import type { AgentRule, Intake, Line, Member, Op, Pending, Transcript } from '../../data/types';

/**
 * The agent layer. A model (Groq, behind the intake server) reads the transcript and returns JSON. That JSON is UNTRUSTED:
 * everything below validates it against the real schema, drops what does not fit, and decides what applies automatically
 * and what waits for a person. The model can never delete anything, change people, or touch a field or stage that does not exist.
 */
export interface AgentContext { lines: Line[]; schema: AppSchema; members: Member[]; rules: AgentRule[]; intake: Intake }
export interface AgentResult { lineId: string | null; ops: Op[]; pending: Pending[]; note?: string; insights?: { unanswered: string[]; risks: string[] } }
export interface AgentInput {
  callTitle: string; callDate: string; participants: string[]; team: string[]; transcript: string; summaryHint?: string;
  deal: { title: string; stage: { key: string; label: string }; fields: Record<string, unknown> } | null;
  pipelineStages: { key: string; label: string; kind: string }[];
  fields: { key: string; label: string; type: string; question?: string; options?: { value: string; label: string }[] }[];
  rules: { name: string; instruction: string }[];
}
/** waitUntil: paused for the intake server's read limit until then (ms since epoch). */
export interface StepProgress { done: number; total: number; provider?: string; waitUntil?: number }
export type AgentModel = (input: AgentInput, onProgress?: (p: StepProgress) => void) => Promise<unknown>;

import { api } from './api';

export type Provider = 'groq' | 'claude';
export interface ProviderStatus { configured: boolean; model?: string; source?: 'env' | 'app' | null }
export interface AgentStatus { reachable: boolean; configured: boolean; model?: string | null; source?: 'env' | 'app' | null; provider?: Provider; fallback?: boolean; providers?: Record<Provider, ProviderStatus> }
async function keyCall(method: 'POST' | 'DELETE', body?: unknown, provider?: Provider) {
  const res = await api('/api/agent/key' + (provider ? `?provider=${provider}` : ''), { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((out as { error?: string }).error || `The intake server answered ${res.status}.`);
  return out;
}
/** Send a model API key to the intake server, which checks it with the provider and keeps it there (never in the browser). */
export const connectAgentKey = (key: string, provider: Provider = 'groq') => keyCall('POST', { key, provider });
/** Remove the key added in the app; the agent falls back to the .env key, if there is one. */
export const removeAgentKey = (provider: Provider = 'groq') => keyCall('DELETE', undefined, provider);
/** Which provider reads calls. Each keeps its own key, so switching back and forth needs no re-entry. */
export async function setAgentProvider(provider: Provider) {
  const res = await api('/api/agent/provider', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider }) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || 'Could not switch provider.');
}
/** When Claude runs out (rate limit, credit, overloaded), read with Groq instead. */
export async function setAgentFallback(on: boolean) {
  const res = await api('/api/agent/provider', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fallback: on }) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || 'Could not change the setting.');
}
export async function agentStatus(f: typeof fetch = fetch): Promise<AgentStatus> {
  try { const r = await api('/api/agent/status', {}, f); return { reachable: true, ...(await r.json()) }; } catch { return { reachable: false, configured: false }; }
}

/** The real model: POST to our intake server. */
/** The real model: POST to our intake server. With onProgress it asks for a stream: one JSON line per finished step, then the result. */
export const callAgent: AgentModel = async (input, onProgress) => {
  let res: Response;
  // the intake server caps reads per 10 minutes (a spending guard); a bulk read waits for a free slot instead of failing
  for (let tries = 0; ; tries++) {
    res = await api('/api/agent/run', {
      method: 'POST', body: JSON.stringify(input),
      headers: { 'Content-Type': 'application/json', ...(onProgress ? { Accept: 'application/x-ndjson' } : {}) },
    });
    if (res.status !== 429 || tries >= 6) break;
    const body = await res.json().catch(() => ({})) as { retryAfterMs?: number };
    const ms = Math.min(Math.max(Number(body.retryAfterMs) || 60_000, 0), 11 * 60_000) + 1500;
    onProgress?.({ done: 0, total: 0, waitUntil: Date.now() + ms });
    await new Promise(r => setTimeout(r, ms));
  }
  // the hosted app reads in the background: 202 { job }, then poll until it is done (a background read may take up to 15 minutes)
  if (res.status === 202) {
    const { job } = await res.json() as { job: string };
    for (const until = Date.now() + 16 * 60_000; Date.now() < until;) {
      await new Promise(r => setTimeout(r, 2000));
      const r = await api(`/api/agent/job/${encodeURIComponent(job)}`);
      const b = await r.json().catch(() => ({})) as { state?: string; progress?: StepProgress; result?: unknown; error?: string };
      if (!r.ok) throw new Error(b.error || `The intake server answered ${r.status}.`);
      if (b.progress) onProgress?.(b.progress);
      if (b.state === 'done') return b.result;
      if (b.state === 'error') throw new Error(b.error || 'The agent failed.');
    }
    throw new Error('The read took too long. Try again.');
  }
  if (!onProgress || !res.ok || !res.body || !(res.headers.get('content-type') ?? '').includes('ndjson')) {
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body as { error?: string }).error || `The intake server answered ${res.status}.`);
    return (body as { result: unknown }).result;
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    buf += dec.decode(value ?? new Uint8Array(), { stream: !done });
    let nl: number;
    while ((nl = buf.indexOf(String.fromCharCode(10))) >= 0) {
      const raw = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!raw) continue;
      const msg = JSON.parse(raw) as { progress?: StepProgress; result?: unknown; error?: string };
      if (msg.progress) onProgress(msg.progress);
      else if (msg.error) throw new Error(msg.error);
      else if ('result' in msg) return msg.result;
    }
    if (done) throw new Error('The intake server stopped before the read finished.');
  }
};

// ---------------------------------------------------------------- finding the deal
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'deal', 'call', 'meeting', 'group', 'designs', 'design', 'digital', 'studio', 'house']);

/** "BD _ Plutch Designs x Growify" -> "Plutch Designs". Null when the title does not follow the pattern. */
export function brandFromTitle(title: string): string | null {
  // not \b: after "BD_" the underscore is a word character, so use a lookahead on letters and digits
  const a = /^\s*(?:BD(?![A-Za-z0-9])[\s_:|-]*)?(?:Discussion(?![A-Za-z0-9])[\s_:|-]*)?(.+?)\s+x\s+Growify/i.exec(title);
  const b = /Growify(?:\s+Digital)?\s+x\s+(.+)$/i.exec(title);
  const raw = (a?.[1] ?? b?.[1] ?? '').replace(/[_:|-]+$/g, '').trim()
    .replace(/^(?:(?:BD|Access|Audit|Onboarding|Discovery|Intro(?:ductory)?|Kick-?off|Strategy|Follow[- ]?up|Branding|Meeting|Call|Discussion|Pitch|Demo)(?:\s+(?:call|meeting|discussion))?\s*[-:_|]+\s*)+/i, '')
    .replace(/^(.+?)\s*\/.*$/, '$1').trim();
  return raw || null;
}

/** Edit distance up to 1, enough to forgive "Pluch" for "Plutch". */
const close = (a: string, b: string) => {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
};

export interface Match { line: Line | null; ambiguous?: Line[]; brand: string | null }

export function matchDeal(t: Pick<Transcript, 'title' | 'text' | 'participants'>, ctx: Pick<AgentContext, 'lines'>): Match {
  const brand = brandFromTitle(t.title);
  const brandTokens = brand ? norm(brand).split(' ').filter(w => w.length >= 3 && !STOP.has(w)) : [];
  const hay = ' ' + norm(`${t.title} ${t.text} ${t.participants.join(' ')}`) + ' ';
  // The title names a brand that no deal carries: this is a NEW brand. Then a name, email or site found in the call's TEXT proves
  // nothing (a team member or a shared founder is mentioned in many calls), so only the title and participant list may match.
  const brandKnown = ctx.lines.some(l => l.type === 'deal' && !l.deletedAt && norm(l.title.split(':')[0]).split(' ').some(n => brandTokens.some(bt => n === bt || close(n, bt))));
  const newBrand = brandTokens.length > 0 && !brandKnown;
  const scored: { line: Line; score: number }[] = [];
  for (const l of ctx.lines) {
    if (l.deletedAt || l.type !== 'deal') continue;
    const name = norm(l.title.split(':')[0]).split(' ').filter(w => w.length >= 3 && !STOP.has(w));
    // strong signals identify the deal; a long call mentions everyday words ("media", "commerce"), so those only break ties
    let strong = 0;
    for (const bt of brandTokens) if (name.some(n => n === bt)) strong += 5; else if (name.some(n => close(n, bt))) strong += 4;
    const contact = norm(String(l.fields.contactName ?? ''));
    const head = ' ' + norm(`${t.title} ${t.participants.join(' ')}`) + ' ';
    if (contact.includes(' ') && (newBrand ? head : hay).includes(' ' + contact + ' ')) strong += 4;
    const email = String(l.fields.contactEmail ?? '').toLowerCase(), site = String(l.fields.website ?? '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
    const rawHay = `${t.participants.join(' ')} ${newBrand ? t.title : t.text}`.toLowerCase();
    if (email && rawHay.includes(email)) strong += 6;
    if (site && rawHay.includes(site)) strong += 4;
    if (strong < 4) continue;
    const weak = name.filter(w => hay.includes(' ' + w + ' ')).length;
    scored.push({ line: l, score: strong * 10 + weak });
  }
  scored.sort((a, b) => b.score - a.score);
  if (!scored.length) return { line: null, brand };
  if (scored[1] && scored[1].score >= scored[0].score) return { line: null, ambiguous: scored.filter(s => s.score === scored[0].score).map(s => s.line), brand };
  return { line: scored[0].line, brand };
}

// ---------------------------------------------------------------- what the model may fill
/** The onboarding questionnaire = deal fields that carry a question. "Still to ask" = those that are empty. */
export const questionFields = (schema: AppSchema): FieldDef[] => schema.fields.filter(f => f.question && !f.hidden && f.appliesTo.includes('deal'));
const blank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
export const stillToAsk = (schema: AppSchema, values: Record<string, unknown>): string[] => questionFields(schema).filter(f => blank(values[f.key])).map(f => f.question!);

const SKIP_KEYS = new Set(['owner', 'target', 'progress', 'summary', 'tags', 'due', 'goalMetric', 'goalAmount', 'priority']);
export const fillableFields = (schema: AppSchema): FieldDef[] =>
  schema.fields.filter(f => !f.hidden && f.appliesTo.includes('deal') && !SKIP_KEYS.has(f.key) && ['text', 'number', 'currency', 'percent', 'date', 'select', 'multiselect', 'url'].includes(f.type));

export function buildInput(t: Transcript, deal: Line | null, ctx: AgentContext): AgentInput {
  const fields = fillableFields(ctx.schema);
  const pipeline = ctx.schema.pipelines.find(p => p.key === (deal?.pipelineKey ?? ctx.schema.pipelines.find(x => x.entity === 'deal')?.key));
  const stage = pipeline?.stages.find(s => s.key === deal?.stageKey);
  return {
    callTitle: t.title, callDate: String(t.date).slice(0, 10), participants: t.participants, team: ctx.intake.team,
    transcript: t.text.slice(0, 190000), ...(t.summary ? { summaryHint: t.summary.slice(0, 1500) } : {}),
    deal: deal ? { title: deal.title, stage: { key: stage?.key ?? '', label: stage?.label ?? '' },
      fields: Object.fromEntries(fields.filter(f => deal.fields[f.key] != null && deal.fields[f.key] !== '').map(f => [f.key, deal.fields[f.key]])) } : null,
    pipelineStages: (pipeline?.stages ?? []).map(s => ({ key: s.key, label: s.label, kind: s.kind })),
    fields: fields.map(f => ({ key: f.key, label: f.label, type: f.type, ...(f.question ? { question: f.question } : {}), ...(f.options ? { options: f.options.map(o => ({ value: o.value, label: o.label })) } : {}) })),
    rules: ctx.rules.filter(r => r.enabled).map(r => ({ name: r.name, instruction: r.instruction })),
  };
}

// ---------------------------------------------------------------- who said it
/** Every speaker whose line contains the evidence quote ("Name: text" lines). Too-short quotes (a bare name) place nobody. */
export function speakersOf(text: string, evidence: string): string[] {
  const e = norm(evidence); if (e.length < 15) return [];
  const probe = e.slice(0, 60), who = new Set<string>();
  for (const line of text.split('\n')) {
    const m = /^([^:\n]{1,60}):\s(.*)$/.exec(line);
    if (m && norm(m[2]).includes(probe)) who.add(m[1].trim());
  }
  return [...who];
}
/** The one speaker a quote comes from, or null when it cannot be placed or several people said it. */
export const speakerOf = (text: string, evidence: string): string | null => { const s = speakersOf(text, evidence); return s.length === 1 ? s[0] : null; };
/** Is this speaker on Growify's side? Anyone on the team list (by first name), or a label that says Growify. */
export const isOurSide = (speaker: string, team: string[]) => {
  const s = norm(speaker);
  return /growify/.test(s) || team.some(n => { const t = norm(n); const f = t.split(' ')[0]; return s === t || (f.length > 2 && s.split(' ').includes(f)); });
};
/** Speaker labels, devices and accounts are not people: "Speaker 3", "Unknown", "Designs Pluch" (the brand's Zoom account)... */
export function notAPerson(name: string, brand: string | null, team: string[]): boolean {
  const n = norm(name);
  if (!n || n.length < 2 || /\d/.test(n)) return true;
  if (/^(speaker|unknown|participant|guest|user|host|client|customer|admin|team)\b/.test(n) || /\b(zoom|iphone|android|ipad|meet|teams|phone|laptop|macbook|growify)\b/.test(name.toLowerCase()) || /[()@]/.test(name)) return true;
  if (isOurSide(name, team)) return true;
  const bt = norm(brand ?? '').split(' ').filter(w => w.length > 3);
  return n.split(' ').some(w => w.length > 3 && bt.some(b => b === w || close(b, w)));
}

// ---------------------------------------------------------------- cleaning what the model said
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE = /\+?\d[\d\s-]{8,}\d/g;
const SENSITIVE = /\b(passed away|passing of|funeral|died|death|bereave\w*|hospital\w*|illness|cancer|surgery|family emergency|condolence\w*|tragic)\b/i;

/** Contact details out, and any sentence about personal or health matters dropped entirely. */
export function scrub(s: string): string {
  return s.split(/(?<=[.!?])\s+|\n/).filter(x => !SENSITIVE.test(x)).join('\n')
    .replace(EMAIL, '[email removed]').replace(PHONE, m => (m.replace(/\D/g, '').length >= 10 ? '[number removed]' : m)).trim();
}
const isSensitive = (s: string) => SENSITIVE.test(s);

const validDate = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(+new Date(v)) ? v : null);

/** One model value -> a value the field can hold, or undefined to drop it. */
export function coerce(f: FieldDef, v: unknown): unknown {
  switch (f.type) {
    case 'select': {
      const o = f.options?.find(x => x.value === v || norm(x.label) === norm(String(v ?? '')));
      return o?.value;
    }
    case 'multiselect': {
      const arr = (Array.isArray(v) ? v : [v]).map(x => f.options?.find(o => o.value === x || norm(o.label) === norm(String(x ?? '')))?.value).filter((x): x is string => !!x);
      return arr.length ? [...new Set(arr)] : undefined;
    }
    case 'number': case 'currency': case 'percent': {
      const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, ''));
      if (!isFinite(n) || n < 0 || v === null || v === '') return undefined;
      return f.type === 'percent' ? Math.min(100, n) : n;
    }
    case 'date': return validDate(v) ?? undefined;
    case 'url': {
      const s = String(v ?? '').trim();
      if (!s || /\s/.test(s)) return undefined;
      const u = /^https?:\/\//i.test(s) ? s : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(s) ? 'https://' + s : '';
      return u || undefined;
    }
    case 'text': { const s = scrub(String(v ?? '')).slice(0, 300); return s && !isSensitive(s) ? s : undefined; }
    default: return undefined;
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

interface Raw { relevant?: unknown; brand?: unknown; contact?: unknown; summary?: unknown; fields?: unknown; actions?: unknown; stage?: unknown; risks?: unknown }
const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** Turn the model's JSON into operations. Pure: no store access, so it can be tested with a made-up model answer. */
export function toOps(rawIn: unknown, t: Pick<Transcript, 'text' | 'date' | 'title'>, deal: Line | null, brand: string | null, ctx: AgentContext): AgentResult {
  const raw = (rawIn && typeof rawIn === 'object' ? rawIn : {}) as Raw;
  const ops: Op[] = [], pending: Pending[] = [];
  const modeCreate = ctx.intake.createDeals;
  const hay = norm(t.text);
  const quoted = (e: string) => { const n = norm(e); return n.length >= 8 && (hay.includes(n) || hay.includes(n.slice(0, 40))); };
  // "unanswered" is filled in below, from which question-fields are still empty after this call (never from the model's say-so)
  const insights = { unanswered: [] as string[], risks: arr<unknown>(raw.risks).map(x => scrub(str(x)).slice(0, 140)).filter(Boolean).slice(0, 8) };
  if (raw.relevant === false) return { lineId: deal?.id ?? null, ops, pending, note: 'The agent judged this is not a sales or prospect call, so it changed nothing.' };

  const dealStages = ctx.schema.pipelines.find(p => p.key === (deal?.pipelineKey ?? ctx.schema.pipelines.find(x => x.entity === 'deal')?.key))?.stages ?? [];
  const fields = fillableFields(ctx.schema);
  const memberByName = (name: string) => { const f = norm(name).split(' ')[0]; return f ? ctx.members.find(m => norm(m.name).split(' ')[0] === f) : undefined; };
  const route = (op: Op, evidence: string, reason?: string) => {
    const why = reason ?? (evidence && !quoted(evidence) ? 'The quote could not be found in the transcript.' : '');
    if (why) pending.push({ op, reason: why, state: 'pending' }); else ops.push(op);
  };

  // fields (the model's "contact" counts as the contact-name field, unless it names someone on our side)
  const newFields: Record<string, unknown> = {};
  const contact = scrub(str(raw.contact)).slice(0, 80);
  const rawFields = arr<{ key?: unknown; value?: unknown; evidence?: unknown }>(raw.fields);
  const brandName = brand ?? (str(raw.brand) || null);
  if (contact && !rawFields.some(e => e.key === 'contactName') && fields.some(f => f.key === 'contactName'))
    rawFields.push({ key: 'contactName', value: contact, evidence: contact });
  const said: Record<string, unknown> = {};               // every valid value the call gave, applied or held for review
  const heldBack: { key: string; value: unknown; evidence: string; by: string }[] = [];
  for (const e of rawFields) {
    const f = fields.find(x => x.key === e.key); if (!f) continue;
    const value = coerce(f, e.value); if (value === undefined) continue;
    // a contact must be a person: not a speaker label, a device or account, the brand, or one of us
    if (f.key === 'contactName' && notAPerson(String(value), brandName, ctx.intake.team)) continue;
    const ev = str(e.evidence);
    // attribution: a figure the transcript shows one of US saying (an example, another brand, a projection) is not the client's
    // held only when EVERY line the quote appears in is ours: a phrase the client also said is the client's
    const who = f.key !== 'contactName' && ev ? speakersOf(t.text, ev) : [];
    const ours = who.length > 0 && who.every(s => isOurSide(s, ctx.intake.team));
    const by = who[0];
    if (ours && !deal) { heldBack.push({ key: f.key, value, evidence: ev, by: by! }); continue; }
    said[f.key] = value;
    if (!deal) { newFields[f.key] = value; continue; }
    const cur = deal.fields[f.key];
    if (same(cur, value)) continue;
    route({ kind: 'setField', lineId: deal.id, key: f.key, value, rule: 'Discovery fields', evidence: ev }, ev,
      ours ? `Said by ${by} (Growify), not the client: check it is about this brand.` : empty(cur) ? undefined : 'Replaces a value that is already there.');
  }
  insights.unanswered = stillToAsk(ctx.schema, { ...(deal?.fields ?? {}), ...said });

  // commitments
  const have = new Set(ctx.lines.filter(l => l.parentId === deal?.id && !l.deletedAt).map(l => norm(l.title)));
  const actions: { title: string; due?: string; waitingOn?: 'client'; ownerId?: string; evidence: string }[] = [];
  for (const e of arr<{ title?: unknown; who?: unknown; person?: unknown; due?: unknown; evidence?: unknown }>(raw.actions).slice(0, 8)) {
    const title = scrub(str(e.title)).replace(/\s+/g, ' ').slice(0, 120);
    if (title.length < 4 || isSensitive(title) || have.has(norm(title))) continue;
    have.add(norm(title));
    const client = e.who === 'client';
    const owner = !client && typeof e.person === 'string' ? memberByName(e.person) : undefined;
    const ownerId = client ? undefined : owner?.id ?? (typeof deal?.fields.owner === 'string' ? deal.fields.owner : undefined);
    actions.push({ title: title[0].toUpperCase() + title.slice(1), ...(validDate(e.due) ? { due: validDate(e.due)! } : {}), ...(client ? { waitingOn: 'client' as const } : {}), ...(ownerId ? { ownerId } : {}), evidence: str(e.evidence) });
  }

  // summary
  const summary = scrub(str(raw.summary)).slice(0, 1500);

  // stage
  const st = raw.stage && typeof raw.stage === 'object' ? (raw.stage as { key?: unknown; evidence?: unknown }) : null;
  const stage = st && dealStages.find(s => s.key === st.key);

  if (deal) {
    if (summary) ops.push({ kind: 'addComment', lineId: deal.id, body: `Call summary: ${t.title}\n${summary}`, rule: 'Call summary', evidence: t.title });
    for (const a of actions) route({ kind: 'addAction', parentId: deal.id, title: a.title, due: a.due, waitingOn: a.waitingOn, ownerId: a.ownerId, rule: 'Commitments', evidence: a.evidence }, a.evidence);
    if (stage && stage.key !== deal.stageKey) {
      const lost = stage.kind === 'lost';
      pending.push({ op: { kind: 'setStage', lineId: deal.id, stageKey: stage.key, rule: 'Stage', evidence: str(st!.evidence) }, reason: lost ? 'Marks the deal Lost. Always reviewed.' : 'Stage changes are reviewed.', state: 'pending' });
    }
    return { lineId: deal.id, ops, pending, insights, ...(!ops.length && !pending.length ? { note: 'Nothing in the call needed recording.' } : {}) };
  }

  // no deal yet
  const name = brand ?? str(raw.brand);
  if (modeCreate === 'off' || !name) return { lineId: null, ops, pending, insights, note: modeCreate === 'off' ? 'No deal matched this call, and creating deals is turned off.' : 'No deal matched, and the call title does not name the brand. Name it "Brand x Growify" or create the deal first.' };
  const pipeline = ctx.schema.pipelines.find(p => p.entity === 'deal');
  if (!pipeline) return { lineId: null, ops, pending, insights, note: 'There is no deal pipeline to create a deal in.' };
  const start = stage ?? pipeline.stages.find(s => /pitch|call|contacted/i.test(s.label)) ?? pipeline.stages[0];
  const op: Op = {
    kind: 'createDeal', title: name, pipelineKey: pipeline.key, stageKey: start.key, fields: newFields, ...(summary ? { comment: `Call summary: ${t.title}\n${summary}` } : {}),
    ...(heldBack.length ? { heldBack } : {}),
    actions: actions.map(({ evidence: _e, ...a }) => a), rule: 'New deal', evidence: t.title,
  };
  if (modeCreate === 'auto') ops.push(op); else pending.push({ op, reason: 'No deal matched this call: create it?', state: 'pending' });
  return { lineId: null, ops, pending, insights };
}

/** Read one transcript: find or create the deal, ask the model, validate. */
export async function runAgent(t: Transcript, ctx: AgentContext, model: AgentModel = callAgent, onProgress?: (p: StepProgress) => void): Promise<AgentResult> {
  const m = matchDeal(t, ctx);
  if (m.ambiguous) return { lineId: null, ops: [], pending: [], note: `Two deals matched this call equally (${m.ambiguous.map(l => l.title).join(' / ')}). Rename one or add a contact to tell them apart.` };
  if (!m.line && ctx.intake.createDeals === 'off') return { lineId: null, ops: [], pending: [], note: 'No deal matched this call, and creating deals is turned off.' };
  const raw = await model(buildInput(t, m.line, ctx), onProgress);
  return toOps(raw, t, m.line, m.brand, ctx);
}

