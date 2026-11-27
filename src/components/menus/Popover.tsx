import { ReactNode, useEffect, useRef, useState } from 'react';

const ITEMS = '.menu-item:not(:disabled)';

/**
 * Minimal popover. Closes on outside click, Esc (focus returns to the trigger) or when focus leaves.
 * Keyboard: opens with focus on the first item; Up/Down/Home/End move between items.
 */
export function Popover({ trigger, children, align = 'left', direction = 'down' }: {
  trigger: (toggle: () => void, open: boolean) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  direction?: 'down' | 'up';
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', down);
    return () => document.removeEventListener('mousedown', down);
  }, [open]);

  // after the menu renders: give plain items a menu role, and move focus in unless an editor already took it
  useEffect(() => {
    if (!open || !menu.current) return;
    menu.current.querySelectorAll('.menu-item:not([role])').forEach(el => el.setAttribute('role', 'menuitem'));
    if (!menu.current.contains(document.activeElement)) (menu.current.querySelector<HTMLElement>(ITEMS) ?? menu.current).focus();
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); wrap.current?.querySelector<HTMLElement>(':scope > button')?.focus(); return; }
    const items = Array.from(menu.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
    const on = (e.target as HTMLElement).closest(ITEMS) as HTMLElement | null;
    if (!items.length || (!on && e.target !== menu.current)) return;
    const i = on ? items.indexOf(on) : -1;
    const next = e.key === 'ArrowDown' ? items[(i + 1) % items.length] : e.key === 'ArrowUp' ? items[(i - 1 + items.length) % items.length]
      : e.key === 'Home' ? items[0] : e.key === 'End' ? items[items.length - 1] : null;
    if (next) { e.preventDefault(); next.focus(); }
  };

  return (
    <span className="popwrap" ref={wrap} onBlur={e => { if (open && !wrap.current?.contains(e.relatedTarget as Node) && e.relatedTarget) setOpen(false); }}>
      {trigger(() => setOpen(o => !o), open)}
      {open && <div ref={menu} tabIndex={-1} className={'pop popmenu ' + align + (direction === 'up' ? ' up' : '')} role="menu" onKeyDown={onKeyDown}>{children(() => setOpen(false))}</div>}
    </span>
  );
}
