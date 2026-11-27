import { useState } from 'react';
import type { FieldDef, Option } from '../../config/schema';
import { useData, liveLines } from '../../data/store';
import { useT } from '../../lib/t';
import { Avatar } from './Avatar';
import { Check } from '../shell/Icons';

interface Props { field: FieldDef; value: unknown; onChange: (v: unknown) => void; onDone: () => void }

/** One editor, switching on field.type. Renders inside a popover. No domain names in here. */
export function FieldEditor({ field, value, onChange, onDone }: Props) {
  const t = useT();
  const members = useData(s => s.members);
  const lines = useData(s => s.lines);
  const [draft, setDraft] = useState(String(value ?? ''));
  const pick = (v: unknown, close = true) => { onChange(v); if (close) onDone(); };

  const list = (opts: { value: string; label: string; color?: string; lead?: React.ReactNode }[], multi = false) => {
    const sel = multi ? ((value as string[]) ?? []) : [value];
    return (
      <>
        <div className="cap">{field.label}</div>
        {opts.length === 0 && <div className="muted pad">{t('field.noOptions')}</div>}
        {opts.map(o => {
          const on = sel.includes(o.value);
          return (
            <button key={o.value} role="menuitemcheckbox" aria-checked={on} className="menu-item"
              onClick={() => multi ? pick(on ? sel.filter(x => x !== o.value) : [...sel, o.value], false) : pick(o.value)}>
              {o.lead ?? (o.color && <span className="dot" style={{ background: o.color }} />)}{o.label}
              {on && <span className="right"><Check size={14} /></span>}
            </button>
          );
        })}
        {!field.required && <button className="menu-item muted" onClick={() => pick(multi ? [] : null)}>{t('field.clear')}</button>}
      </>
    );
  };

  switch (field.type) {
    case 'select': return list(field.options ?? []);
    case 'multiselect': return list(field.options ?? [], true);
    case 'person': return list(members.map(m => ({ value: m.id, label: m.name, lead: <Avatar id={m.id} size={18} /> })));
    case 'ref': {
      const opts = liveLines(lines).filter(l => l.type === field.refType).map(l => ({ value: l.id, label: l.title }));
      return list(opts);
    }
    case 'checkbox':
      return <button className="menu-item" onClick={() => pick(!value)}>{value ? 'On' : 'Off'}</button>;
    case 'tags': {
      const tags = (value as string[]) ?? [];
      return (
        <div className="pad">
          <div className="cap">{field.label}</div>
          <div className="tagrow">{tags.map(x => <button key={x} className="chip" onClick={() => onChange(tags.filter(y => y !== x))}>{x} ×</button>)}</div>
          <input autoFocus className="fe-input" placeholder={t('field.addTag')} value={draft} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && draft.trim()) { onChange([...tags, draft.trim()]); setDraft(''); }
              if (e.key === 'Escape') onDone();
            }} />
        </div>
      );
    }
    case 'progress': return <div className="pad muted">Calculated from child lines.</div>;
    default: {
      const kind = field.type === 'date' ? 'date' : ['number', 'currency', 'percent'].includes(field.type) ? 'number' : 'text';
      const commit = () => {
        if (kind === 'number') onChange(draft === '' ? null : Number(draft)); else onChange(draft || null);
        onDone();
      };
      const common = {
        autoFocus: true, className: 'fe-input', value: draft, onChange: (e: React.ChangeEvent<any>) => setDraft(e.target.value),
        onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Escape') onDone(); if (e.key === 'Enter' && (field.type !== 'longtext' || e.ctrlKey)) commit(); },
        onBlur: commit,
      };
      return (
        <div className="pad">
          <div className="cap">{field.label}</div>
          {field.type === 'longtext' ? <textarea rows={4} {...common} /> : <input type={kind} {...common} />}
        </div>
      );
    }
  }
}

export type { Option };
