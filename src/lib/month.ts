import { useMemo } from 'react';
import { useData } from '../data/store';
import type { Line, Run, Transcript } from '../data/types';
import { useUI } from '../store/ui';

/** "2026-11" in local time, or null when it is not a date. */
export function monthOf(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  const d = new Date(v);
  return isNaN(+d) ? null : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const monthLabel = (k: string) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

/** Every month from the earliest given to the latest given or this month, whichever is later, oldest first, no gaps. */
export function monthSpan(keys: (string | null)[], now = new Date()): string[] {
  const have = keys.filter((k): k is string => !!k).sort();
  const cur = monthOf(now.toISOString())!;
  if (!have.length) return [cur];
  const last = have[have.length - 1] > cur ? have[have.length - 1] : cur;
  const out: string[] = [];
  for (let y = +have[0].slice(0, 4), m = +have[0].slice(5, 7); ; m === 12 ? (y++, m = 1) : m++) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    out.push(k);
    if (k >= last || out.length > 600) break;
  }
  return out;
}

type MonthData = { lines: Line[]; runs: Run[]; transcripts: Transcript[] };

/**
 * The months a line belongs to: a deal belongs to the months it had calls in (or, with no calls, the month it was made),
 * and everything under a deal goes with it. Null for lines not under a deal (targets): they show in every month.
 */
export function monthIndex(d: MonthData): (l: Line) => Set<string> | null {
  const date = new Map(d.transcripts.map(t => [t.id, t.date]));
  const calls = new Map<string, Set<string>>();
  for (const r of d.runs) {
    const m = r.lineId && r.status !== 'undone' ? monthOf(date.get(r.transcriptId)) : null;
    if (m) { if (!calls.has(r.lineId!)) calls.set(r.lineId!, new Set()); calls.get(r.lineId!)!.add(m); }
  }
  const byId = new Map(d.lines.map(l => [l.id, l]));
  return l => {
    let root = l;
    while (root.parentId && byId.get(root.parentId)) root = byId.get(root.parentId)!;
    if (root.type !== 'deal') return null;
    return calls.get(root.id) ?? new Set([monthOf(root.createdAt)].filter((m): m is string => !!m));
  };
}

/** The lines shown for a month (see monthIndex). Null = all time, nothing narrowed. */
export function keepFor(month: string | null, d: MonthData): Set<string> | null {
  if (!month) return null;
  const of = monthIndex(d);
  return new Set(d.lines.filter(l => { const m = of(l); return !m || m.has(month); }).map(l => l.id));
}

export function useMonthKeep() {
  const month = useUI(s => s.month);
  const lines = useData(s => s.lines), runs = useData(s => s.runs), transcripts = useData(s => s.transcripts);
  return useMemo(() => keepFor(month, { lines, runs, transcripts }), [month, lines, runs, transcripts]);
}
