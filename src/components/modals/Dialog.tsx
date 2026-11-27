import { ReactNode, useEffect, useRef } from 'react';
import { useT } from '../../lib/t';
import { Close } from '../shell/Icons';

const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled):not([type=hidden]),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';

/**
 * Shared modal shell: mono caption, serif title, Esc and scrim close.
 * Focus moves in on open, Tab stays inside, and focus goes back to where it was on close.
 */
export function Dialog({ caption, title, onClose, children, width = 520 }: { caption: string; title: string; onClose: () => void; children: ReactNode; width?: number }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (box.current && !box.current.contains(document.activeElement)) (box.current.querySelector<HTMLElement>('[autofocus],input,textarea,select') ?? box.current).focus();
    return () => { if (before && document.contains(before)) before.focus(); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (!(e.target as HTMLElement).closest?.('.popmenu')) onClose(); return; }
      if (e.key !== 'Tab' || !box.current) return;
      const f = Array.from(box.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(x => x.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} className="modal" style={{ width: `min(${width}px,94vw)` }} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-h"><span className="cap">{caption}</span><button className="ico" onClick={onClose} aria-label={t('d.close')}><Close /></button></div>
        <h2 className="modal-title">{title}</h2>
        {children}
      </div>
    </div>
  );
}
