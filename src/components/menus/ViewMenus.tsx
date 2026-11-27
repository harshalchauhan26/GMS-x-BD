import { useState } from 'react';
import { useData } from '../../data/store';
import { useUI } from '../../store/ui';
import { useT } from '../../lib/t';
import { applyDepth, filterChoices, filterOptions, groupOptions, isShown, showOptions, sortOptions } from '../../lib/view';
import { Popover } from './Popover';
import * as Ic from '../shell/Icons';

const Tick = () => <span className="right"><Ic.Check size={14} /></span>;

export function GroupMenu() {
  const t = useT();
  const schema = useData(s => s.schema);
  const { groupBy, thenBy, setView } = useUI();
  const opts = groupOptions(schema, t);
  const label = (k: string) => opts.find(o => o.key === k)?.label ?? t('menu.none');
  return (
    <Popover trigger={(toggle, open) => (
      <button className="tbx" onClick={toggle} aria-expanded={open}>
        <span className="k">{t('top.groupBy')}:</span> {label(groupBy)}{thenBy !== 'none' && groupBy !== 'none' ? ` › ${label(thenBy)}` : ''} <Ic.Caret size={12} />
      </button>
    )}>
      {close => (<>
        <div className="cap">{t('menu.groupBy')}</div>
        {[{ key: 'none', label: t('menu.none') }, ...opts].map(o => (
          <button key={o.key} className="menu-item" onClick={() => { setView({ groupBy: o.key, thenBy: thenBy === o.key ? 'none' : thenBy }); close(); }}>
            {o.label}{groupBy === o.key && <Tick />}
          </button>
        ))}
        {groupBy !== 'none' && <>
          <div className="cap">{t('menu.thenBy')}</div>
          {[{ key: 'none', label: t('menu.nothing') }, ...opts.filter(o => o.key !== groupBy)].map(o => (
            <button key={o.key} className="menu-item" onClick={() => { setView({ thenBy: o.key }); close(); }}>
              {o.label}{thenBy === o.key && <Tick />}
            </button>
          ))}
        </>}
      </>)}
    </Popover>
  );
}

export function SortMenu() {
  const t = useT();
  const schema = useData(s => s.schema);
  const { sort, setView } = useUI();
  const opts = sortOptions(schema, t);
  return (
    <Popover trigger={(toggle, open) => (
      <button className="tbx" onClick={toggle} aria-expanded={open}>{opts.find(o => o.key === sort)?.label ?? t('menu.sortManual')} <Ic.Caret size={12} /></button>
    )}>
      {close => opts.map(o => (
        <button key={o.key} className="menu-item" onClick={() => { setView({ sort: o.key }); close(); }}>{o.label}{sort === o.key && <Tick />}</button>
      ))}
    </Popover>
  );
}

export function FilterMenu() {
  const t = useT();
  const schema = useData(s => s.schema);
  const members = useData(s => s.members);
  const lines = useData(s => s.lines);
  const { filters, setView } = useUI();
  const [open, setOpen] = useState<string | null>(null);
  const count = Object.values(filters).filter(v => v.length).length;
  const toggle = (key: string, v: string) => {
    const cur = filters[key] ?? [];
    setView({ filters: { ...filters, [key]: cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v] } });
  };
  return (
    <Popover trigger={(tg, o) => (
      <button className={'tbx' + (count ? ' active' : '')} onClick={tg} aria-expanded={o}><Ic.Funnel size={14} />{count ? count : t('top.filter.none')} <Ic.Caret size={12} /></button>
    )}>
      {() => (<>
        <div className="cap">{t('menu.filterBy')}</div>
        {filterOptions(schema, t).map(o => {
          const choices = filterChoices(o.key, schema, members, lines, t);
          const sel = filters[o.key] ?? [];
          const summary = sel.length === 0 ? t('menu.any') : sel.length === 1 ? choices.find(c => c.value === sel[0])?.label ?? '1' : `${sel.length}`;
          return (
            <div key={o.key}>
              <button className="menu-item" onClick={() => setOpen(open === o.key ? null : o.key)} aria-expanded={open === o.key}>
                {o.label}<span className="right muted fsum">{summary}<Ic.Chevron size={12} /></span>
              </button>
              {open === o.key && (
                <div className="fsub">
                  {choices.length === 0 && <div className="muted pad">{t('field.noOptions')}</div>}
                  {choices.map(c => (
                    <button key={c.value} role="menuitemcheckbox" aria-checked={sel.includes(c.value)} className="menu-item" onClick={() => toggle(o.key, c.value)}>
                      {c.color && <span className="dot" style={{ background: c.color }} />}{c.label}{sel.includes(c.value) && <Tick />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <button className="menu-item link" onClick={() => setView({ filters: {} })}>{t('menu.clearFilters')}</button>
      </>)}
    </Popover>
  );
}

export function ShowMenu() {
  const t = useT();
  const schema = useData(s => s.schema);
  const cfg = useUI();
  const opts = showOptions(schema, t);
  const shown = opts.filter(o => isShown(cfg, schema, o.key));
  const summary = shown.length === 0 ? t('menu.none') : shown.slice(0, 2).map(o => o.label).join(', ') + (shown.length > 2 ? ` +${shown.length - 2}` : '');
  const set = (show: Record<string, boolean>) => cfg.setView({ show });
  return (
    <Popover trigger={(tg, o) => <button className="tbx" onClick={tg} aria-expanded={o}><Ic.Eye size={14} /> {summary} <Ic.Caret size={12} /></button>}>
      {() => (<>
        <div className="show-actions">
          <button className="tbx" onClick={() => set(Object.fromEntries(opts.map(o => [o.key, true])))}>{t('menu.showAll')}</button>
          <button className="tbx" onClick={() => set(Object.fromEntries(opts.map(o => [o.key, false])))}>{t('menu.hideAll')}</button>
        </div>
        <div className="cap">{t('menu.showOnLine')}</div>
        {opts.map(o => {
          const on = isShown(cfg, schema, o.key);
          return (
            <button key={o.key} role="menuitemcheckbox" aria-checked={on} className="menu-item" onClick={() => set({ ...cfg.show, [o.key]: !on })}>
              {o.label}{on && <Tick />}
            </button>
          );
        })}
      </>)}
    </Popover>
  );
}

export function DepthSeg() {
  const t = useT();
  const depth = useUI(s => s.depth);
  const items: { v: 'none' | '1' | '2' | '3' | 'all'; label: string }[] = [
    { v: 'none', label: t('depth.none') }, { v: '1', label: '1' }, { v: '2', label: '2' }, { v: '3', label: '3' }, { v: 'all', label: t('depth.all') }];
  return (
    <div className="seg" role="group" title={t('top.levels')}>
      {items.map(i => <button key={i.v} className={depth === i.v ? 'on' : ''} onClick={() => applyDepth(i.v)}>{i.label}</button>)}
    </div>
  );
}
