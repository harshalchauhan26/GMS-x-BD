import type { FieldDef } from '../../config/schema';
import { useData } from '../../data/store';

/** Native form input for any field type, used by the Create dialogs. Switches on field.type only. */
export function FieldInput({ field, value, onChange }: { field: FieldDef; value: unknown; onChange: (v: unknown) => void }) {
  const members = useData(s => s.members);
  const lines = useData(s => s.lines);
  const str = value === undefined || value === null ? '' : String(value);
  let input;
  switch (field.type) {
    case 'select': case 'person': case 'ref': {
      const opts = field.type === 'select' ? (field.options ?? []).map(o => ({ value: o.value, label: o.label }))
        : field.type === 'person' ? members.map(m => ({ value: m.id, label: m.name }))
          : lines.filter(l => !l.deletedAt && l.type === field.refType).map(l => ({ value: l.id, label: l.title }));
      input = <select className="fe-input" value={str} onChange={e => onChange(e.target.value || null)}><option value="" />{opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
      break;
    }
    case 'multiselect': {
      const cur = (value as string[]) ?? [];
      input = <div className="checks">{(field.options ?? []).map(o => (
        <label key={o.value} className="check"><input type="checkbox" checked={cur.includes(o.value)} onChange={() => onChange(cur.includes(o.value) ? cur.filter(x => x !== o.value) : [...cur, o.value])} />{o.label}</label>))}</div>;
      break;
    }
    case 'checkbox': input = <label className="check"><input type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} />{field.label}</label>; break;
    case 'longtext': input = <textarea rows={3} className="fe-input" value={str} onChange={e => onChange(e.target.value || null)} />; break;
    case 'tags': input = <input className="fe-input" placeholder="a, b, c" value={Array.isArray(value) ? (value as string[]).join(', ') : str}
      onChange={e => onChange(e.target.value.split(',').map(x => x.trim()).filter(Boolean))} />; break;
    case 'date': input = <input type="date" className="fe-input" value={str} onChange={e => onChange(e.target.value || null)} />; break;
    case 'number': case 'currency': case 'percent':
      input = <input type="number" min={field.type === 'percent' ? 0 : undefined} max={field.type === 'percent' ? 100 : undefined} className="fe-input" value={str}
        onChange={e => onChange(e.target.value === '' ? null : Number(e.target.value))} />; break;
    default: input = <input type={field.type === 'url' ? 'url' : 'text'} className="fe-input" value={str} onChange={e => onChange(e.target.value || null)} />;
  }
  const wrap = ['multiselect', 'checkbox'].includes(field.type);   // these carry their own labels
  return wrap ? <div className="fi">{field.type === 'multiselect' && <span>{field.label}</span>}{input}</div>
    : <label className="fi"><span>{field.label}</span>{input}</label>;
}
