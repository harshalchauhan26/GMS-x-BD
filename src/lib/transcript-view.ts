// How the Transcripts page arranges calls: grouping, sorting and a date range. Pure, so it is checkable.
import { brandFromTitle } from './intake/agent';

export type GroupBy = 'none' | 'month' | 'day' | 'company' | 'status' | 'source';
export type SortBy = 'new' | 'old' | 'name' | 'long';
/** Which group a call falls in, and the label shown. Groups sort newest first for dates, A–Z otherwise. */
export function groupOf(r: { date: string; title: string; source: string; status?: string }, by: GroupBy): { key: string; label: string } {
  const d = new Date(r.date), valid = !isNaN(+d);
  if (by === 'month') return valid ? { key: d.toISOString().slice(0, 7), label: d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) } : { key: '0000', label: 'No date' };
  if (by === 'day') return valid ? { key: d.toISOString().slice(0, 10), label: d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) } : { key: '0000', label: 'No date' };
  if (by === 'company') { const b = brandFromTitle(r.title); return b ? { key: 'b:' + b.toLowerCase(), label: b } : { key: 'zz', label: 'Other calls' }; }
  if (by === 'status') return { key: r.status ?? 'zz', label: r.status ?? '' };
  if (by === 'source') return { key: r.source, label: r.source };
  return { key: '', label: '' };
}
export function sortRows<T extends { date: string; title: string; minutes?: number }>(rows: T[], by: SortBy): T[] {
  const c = [...rows];
  if (by === 'old') return c.sort((a, b) => a.date.localeCompare(b.date));
  if (by === 'name') return c.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }));
  if (by === 'long') return c.sort((a, b) => (b.minutes ?? -1) - (a.minutes ?? -1));
  return c.sort((a, b) => b.date.localeCompare(a.date));
}
/** from / to are YYYY-MM-DD from date inputs; both ends included. */
export const inRange = (iso: string, from: string, to: string) => { const d = iso.slice(0, 10); return (!from || d >= from) && (!to || d <= to); };
