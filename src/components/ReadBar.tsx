import { useEffect, useState } from 'react';
import { estimate, expectedStepMs, leftText, useReading } from '../lib/intake/progress';

/** "Part 3 of 11 · about 2 min left" with a bar, for a call the AI agent is reading. Nothing when it is not being read. */
export function ReadBar({ id, compact = false }: { id: string; compact?: boolean }) {
  const p = useReading(s => s.byId[id]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!p) return; const h = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(h); }, [!!p]);
  if (!p) return <span className="readbar-wait small muted">Starting…</span>;
  if (p.waitUntil && p.waitUntil > now) return <span className="readbar-wait small muted" role="status">Paused for the read limit (20 per 10 min) · resumes in {Math.max(1, Math.ceil((p.waitUntil - now) / 60_000))} min</span>;
  const { fraction, msLeft } = estimate(p, now, expectedStepMs(p.provider));
  const pct = Math.round(fraction * 100);
  const step = p.total > 1 ? (p.done >= p.total - 1 && p.done > 0 ? 'Summarising' : `Part ${Math.min(p.done + 1, p.total - 1)} of ${p.total - 1}`) : 'Reading';
  return (
    <div className={'readbar' + (compact ? ' compact' : '')} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`Reading the call: ${pct}%`}>
      <div className="readbar-track"><i style={{ width: `${pct}%` }} /></div>
      <span className="small">{step} · {leftText(msLeft)}</span>
    </div>
  );
}
