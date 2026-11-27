import { ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../../lib/t';

const MIN = 0.25, MAX = 2;
const clamp = (s: number) => Math.min(MAX, Math.max(MIN, s));
const SKIP = 'button,input,textarea,select,a,[draggable="true"],.card,.ol-row,.lrow,.fnode,.fbub,.fadd,.canvas-ctl';

/** Pan and zoom surface with a dotted grid. Anything can be shown inside: board, outline, flowchart. */
export function CanvasShell({ children, extra, fitKey, height = 'calc(100vh - 210px)' }: { children: ReactNode; extra?: ReactNode; fitKey?: unknown; height?: string }) {
  const t = useT();
  const shell = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [v, setV] = useState({ x: 24, y: 24, s: 1 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    const r = shell.current?.getBoundingClientRect(); if (!r) return;
    const px = cx ?? r.width / 2, py = cy ?? r.height / 2;
    setV(o => { const s = clamp(o.s * factor), k = s / o.s; return { s, x: px - (px - o.x) * k, y: py - (py - o.y) * k }; });
  }, []);

  // floor: on first show, never open smaller than this (anchored top left) so big charts stay readable; the Fit button always fits all
  const fit = useCallback((floor = 0) => {
    const r = shell.current?.getBoundingClientRect(), c = content.current;
    if (!r || !c || !c.offsetWidth || !c.offsetHeight) return;
    const s = clamp(Math.min(1.25, (r.width - 80) / c.offsetWidth, (r.height - 80) / c.offsetHeight));
    if (s < floor) return setV({ s: floor, x: 20, y: 20 });
    setV({ s, x: Math.max(20, (r.width - c.offsetWidth * s) / 2), y: Math.max(20, (r.height - c.offsetHeight * s) / 2) });
  }, []);

  useLayoutEffect(() => { const id = requestAnimationFrame(() => fit(0.6)); return () => cancelAnimationFrame(id); }, [fit, fitKey]);

  // Ctrl + wheel zooms around the pointer; plain wheel pans. Needs a non-passive listener to stop page scroll.
  useEffect(() => {
    const el = shell.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { const r = el.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }
      else setV(o => ({ ...o, x: o.x - e.deltaX, y: o.y - e.deltaY }));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(SKIP)) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: v.x, vy: v.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => { const d = drag.current; if (d) setV(o => ({ ...o, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y })); };
  const up = () => { drag.current = null; };

  return (
    <div className="canvas" ref={shell} style={{ height }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="canvas-grid" style={{ backgroundSize: `${24 * v.s}px ${24 * v.s}px`, backgroundPosition: `${v.x}px ${v.y}px` }} />
      <div className="canvas-world" style={{ transform: `translate(${v.x}px,${v.y}px) scale(${v.s})` }}>
        <div className="canvas-content" ref={content}>{children}</div>
      </div>
      <span className="canvas-hint mono">{t('canvas.hint')}</span>
      <div className="canvas-ctl">
        {extra}
        <button className="ico" onClick={() => zoomAt(1 / 1.2)} aria-label={t('canvas.zoomOut')}>−</button>
        <button className="mono zoom" onClick={() => setV(o => ({ ...o, s: 1 }))} aria-label="100%">{Math.round(v.s * 100)}%</button>
        <button className="ico" onClick={() => zoomAt(1.2)} aria-label={t('canvas.zoomIn')}>+</button>
        <button className="fit" onClick={() => fit()}>{t('canvas.fit')}</button>
      </div>
    </div>
  );
}
