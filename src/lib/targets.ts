import type { AppSchema } from '../config/schema';
import type { Line } from '../data/types';
import { stageKind } from './tree';

export type TargetStatus = 'achieved' | 'on' | 'risk' | 'none';
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : 0);

export interface TargetStats { linked: Line[]; achieved: number; amount: number; pct: number; expected: number; forecast: number; status: TargetStatus }

/**
 * Target progress comes from the deals linked to it (deal.fields.target).
 * - measure 'value': sum of metrics.value over won deals; 'count': number of won deals
 * - expected = share of the time window (target created -> due) that has passed
 * - status: none (nothing linked or no goal amount) | achieved (>= 100%) | on track (>= 90% of expected) | at risk
 */
export function targetStats(target: Line, lines: Line[], schema: AppSchema, now = Date.now()): TargetStats {
  const { value, probability } = schema.metrics;
  const linked = lines.filter(l => !l.deletedAt && l.type === 'deal' && l.fields.target === target.id);
  const metric = target.fields.goalMetric === 'count' ? 'count' : 'value';
  const won = linked.filter(l => stageKind(schema, l) === 'won');
  const open = linked.filter(l => ['open', 'backlog'].includes(stageKind(schema, l) ?? ''));
  const achieved = metric === 'count' ? won.length : won.reduce((a, l) => a + num(l.fields[value]), 0);
  const forecast = metric === 'count'
    ? open.reduce((a, l) => a + num(l.fields[probability]) / 100, 0)
    : open.reduce((a, l) => a + num(l.fields[value]) * num(l.fields[probability]) / 100, 0);
  const amount = num(target.fields.goalAmount);
  const pct = amount ? achieved / amount : 0;
  const start = +new Date(target.createdAt), end = +new Date(String(target.fields.due ?? ''));
  // past its due date counts as the whole window elapsed, even if it was created after that date
  const expected = !isFinite(end) ? 0 : now >= end ? 1 : end > start ? Math.max(0, (now - start) / (end - start)) : 0;
  const status: TargetStatus = !linked.length || !amount ? 'none' : pct >= 1 ? 'achieved' : pct >= expected * 0.9 ? 'on' : 'risk';
  return { linked, achieved, amount, pct, expected, forecast, status };
}

// ---------------------------------------------------------------- time filter
export type Range = 'all' | 'month' | 'quarter' | 'next' | 'year' | 'custom';
const quarterStart = (d: Date) => new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);

export function quarterLabel(offset: number, now = new Date()) {
  const q = Math.floor(now.getMonth() / 3) + offset;
  return `Q${((q % 4) + 4) % 4 + 1} ${now.getFullYear() + Math.floor(q / 4)}`;
}

/** [from, to) in ms, or null for "all time". */
export function rangeBounds(r: Range, custom: { from: string; to: string }, now = new Date()): [number, number] | null {
  const y = now.getFullYear();
  switch (r) {
    case 'month': return [+new Date(y, now.getMonth(), 1), +new Date(y, now.getMonth() + 1, 1)];
    case 'quarter': { const s = quarterStart(now); return [+s, +new Date(s.getFullYear(), s.getMonth() + 3, 1)]; }
    case 'next': { const s = quarterStart(now); return [+new Date(s.getFullYear(), s.getMonth() + 3, 1), +new Date(s.getFullYear(), s.getMonth() + 6, 1)]; }
    case 'year': return [+new Date(y, 0, 1), +new Date(y + 1, 0, 1)];
    case 'custom': {
      const f = +new Date(custom.from), t = +new Date(custom.to);
      return isFinite(f) || isFinite(t) ? [isFinite(f) ? f : -Infinity, isFinite(t) ? t + 864e5 : Infinity] : null;
    }
    default: return null;
  }
}
