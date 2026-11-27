// How far a read is, and how long is left. The intake server reports each finished step (every part of a split call, then
// the summary); the time left comes from how fast this read is going, or, before its first step, from past reads.
import { create } from 'zustand';

export interface ReadProgress { done: number; total: number; provider?: string; waitUntil?: number; startedAt: number; lastAt: number }
interface Reading { byId: Record<string, ReadProgress>; set: (id: string, p: Omit<ReadProgress, 'startedAt' | 'lastAt'>) => void; clear: (id: string) => void }

const HIST = 'bd.readTimes';
// first guesses per step, before this computer has timed a read (Groq waits for its per-minute window between parts)
const DEFAULT_STEP_MS: Record<string, number> = { groq: 35000, claude: 60000 };
type History = Record<string, { stepMs: number; n: number }>;
const loadHist = (): History => { try { return JSON.parse(localStorage.getItem(HIST) ?? '{}') as History; } catch { return {}; } };
/** Remember how long one step took for this provider (a running average over the last ~10 reads). */
export function recordStep(provider: string | undefined, stepMs: number) {
  if (!provider || !(stepMs > 0)) return;
  const h = loadHist(), cur = h[provider] ?? { stepMs, n: 0 }, n = Math.min(cur.n + 1, 10);
  h[provider] = { stepMs: Math.round(cur.stepMs + (stepMs - cur.stepMs) / n), n };
  try { localStorage.setItem(HIST, JSON.stringify(h)); } catch { /* storage blocked: estimates just stay at the default */ }
}
export const expectedStepMs = (provider?: string) => loadHist()[provider ?? '']?.stepMs ?? DEFAULT_STEP_MS[provider ?? ''] ?? 45000;

export const useReading = create<Reading>((set, get) => ({
  byId: {},
  set: (id, p) => {
    const now = Date.now(), before = get().byId[id];
    if (before && p.done > before.done) recordStep(p.provider ?? before.provider, (now - before.lastAt) / (p.done - before.done));
    set(s => ({ byId: { ...s.byId, [id]: { ...p, startedAt: before && !before.waitUntil ? before.startedAt : now, lastAt: p.done !== before?.done || before?.waitUntil ? now : before.lastAt } } }));
  },
  clear: (id) => set(s => { const { [id]: _gone, ...rest } = s.byId; return { byId: rest }; }),
}));

/**
 * Fraction done (0..1) for the bar, and milliseconds left (null when it cannot be guessed). Pure, for the check.
 * Within a step the bar creeps forward with the time spent, but never past 90% of that step, so it does not claim
 * a step is finished before the server says so.
 */
export function estimate(p: ReadProgress, now: number, stepGuessMs: number): { fraction: number; msLeft: number | null } {
  if (!p.total) return { fraction: 0, msLeft: null };
  if (p.done >= p.total) return { fraction: 1, msLeft: 0 };
  const stepMs = p.done > 0 ? (p.lastAt - p.startedAt) / p.done : stepGuessMs;
  const inStep = Math.min(0.9, Math.max(0, (now - p.lastAt) / stepMs));
  const fraction = Math.min(0.99, (p.done + inStep) / p.total);
  const msLeft = Math.max(0, stepMs * (p.total - p.done) - (now - p.lastAt));
  return { fraction, msLeft: msLeft < 3000 ? 3000 : msLeft };          // never "0 s left" while still working
}

/** "about 2 min left", "about 40 s left", "almost done". */
export function leftText(ms: number | null): string {
  if (ms === null) return '';
  if (ms <= 5000) return 'almost done';
  if (ms < 60000) return `about ${Math.round(ms / 5000) * 5 || 5} s left`;
  const m = Math.round(ms / 60000);
  return `about ${m} min left`;
}
