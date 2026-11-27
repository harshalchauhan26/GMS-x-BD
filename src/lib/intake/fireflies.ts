import type { Transcript } from '../../data/types';

/**
 * Fireflies client. It never talks to Fireflies directly: it calls our own small proxy (server/proxy.mjs),
 * which holds the API key. In dev, Vite forwards /api to it, so there is no CORS and no key in the browser.
 */
type NewTranscript = Omit<Transcript, 'id' | 'createdAt' | 'status'>;
const base = () => ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_INTAKE_API ?? '').replace(/\/$/, '');

export interface FirefliesStatus { reachable: boolean; configured: boolean; source?: 'env' | 'app' | null; account?: string }
/** One row of the Fireflies library (no transcript text). duration is in minutes. */
export interface FirefliesListItem { id: string; title?: string; date?: number | string; duration?: number; participants?: string[]; organizer_email?: string }
interface RawSummary { overview?: string; action_items?: string | string[] }
export interface FirefliesRaw {
  id: string; title?: string; date?: number | string; participants?: string[];
  sentences?: { speaker_name?: string; text?: string }[]; summary?: RawSummary;
}

/** Fireflies' shape -> ours. Speakers become "Name: text" lines so the agent can see who said what. */
export function fromFireflies(r: FirefliesRaw): NewTranscript {
  const text = (r.sentences ?? []).map(s => `${s.speaker_name ?? 'Speaker'}: ${s.text ?? ''}`).join('\n');
  const items = Array.isArray(r.summary?.action_items) ? r.summary!.action_items.join('\n') : r.summary?.action_items;
  const summary = [r.summary?.overview, items].filter(Boolean).join('\n\n') || undefined;
  const d = r.date ? new Date(r.date) : new Date();
  return { source: 'fireflies', externalId: r.id, title: r.title || 'Untitled call', date: isNaN(+d) ? new Date().toISOString() : d.toISOString(),
    participants: r.participants ?? [], text: text || summary || '', summary };
}

async function get<T>(path: string, f: typeof fetch): Promise<T> {
  const res = await f(base() + path, { headers: { Accept: 'application/json' } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || `The intake server answered ${res.status}.`);
  return body as T;
}

export async function firefliesStatus(f: typeof fetch = fetch): Promise<FirefliesStatus> {
  try { return { reachable: true, ...(await get<Omit<FirefliesStatus, 'reachable'>>('/api/fireflies/status', f)) }; }
  catch { return { reachable: false, configured: false }; }
}

/** Send a key to the intake server, which checks it with Fireflies and keeps it there. The key is never stored in the browser. */
export async function connectFireflies(key: string, f: typeof fetch = fetch): Promise<FirefliesStatus> {
  const res = await f(base() + '/api/fireflies/key', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || `The intake server answered ${res.status}.`);
  return { reachable: true, ...(body as Omit<FirefliesStatus, 'reachable'>) };
}
export async function disconnectFireflies(f: typeof fetch = fetch): Promise<void> {
  const res = await f(base() + '/api/fireflies/key', { method: 'DELETE' });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || 'Could not disconnect.');
}

/** A page of the Fireflies library, newest first (Fireflies allows 50 per request). */
export const listFireflies = (skip = 0, limit = 50, f: typeof fetch = fetch) =>
  get<{ transcripts: FirefliesListItem[] }>(`/api/fireflies/transcripts?limit=${limit}&skip=${skip}`, f).then(x => x.transcripts);
/** One call with its full text. */
export const getFireflies = (id: string, f: typeof fetch = fetch) =>
  get<{ transcript: FirefliesRaw }>(`/api/fireflies/transcripts/${encodeURIComponent(id)}`, f).then(x => x.transcript);

/** Newest calls we have not seen. `known` holds the externalIds already imported; their detail is not fetched again. */
export async function fetchFireflies(known: Set<string>, limit = 20, f: typeof fetch = fetch): Promise<NewTranscript[]> {
  const list = await get<{ transcripts: { id: string }[] }>(`/api/fireflies/transcripts?limit=${limit}`, f);
  const fresh = list.transcripts.filter(t => !known.has(t.id));
  const full = await Promise.all(fresh.map(t => get<{ transcript: FirefliesRaw }>(`/api/fireflies/transcripts/${encodeURIComponent(t.id)}`, f)));
  return full.map(x => fromFireflies(x.transcript));
}
