import type { FieldDef, Option } from '../../config/schema';
import { useData, progressOf } from '../../data/store';
import type { Line } from '../../data/types';
import { useT } from '../../lib/t';
import { useUI } from '../../store/ui';
import { Popover } from '../menus/Popover';
import { Avatar } from './Avatar';
import { FieldEditor } from './FieldEditor';
import { host, isEmpty, money, shortDate } from './format';

export function ProgressPie({ done, total }: { done: number; total: number }) {
  const pct = total ? done / total : 0;
  return (
    <span className="prog" title={`${done} of ${total} done`}>
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <circle cx="7" cy="7" r="6" fill="var(--gray-bg)" />
        {pct >= 1 ? <circle cx="7" cy="7" r="6" fill="var(--green-d)" />
          : pct > 0 && <path d={`M7 7V1a6 6 0 ${pct > .5 ? 1 : 0} 1 ${(6 * Math.sin(2 * Math.PI * pct)).toFixed(2)} ${(7 - 6 * Math.cos(2 * Math.PI * pct)).toFixed(2)}Z`} fill="var(--green-d)" />}
      </svg>
      <span className="mono">{done}/{total}</span>
    </span>
  );
}

const tint = (c: string) => ({ background: `color-mix(in srgb, ${c} 14%, var(--paper-raised))`, color: `color-mix(in srgb, ${c} 80%, #1C1A17)`, borderColor: `color-mix(in srgb, ${c} 30%, transparent)` });

function OptionChip({ o, mode }: { o: Option; mode: 'dot' | 'tint' }) {
  if (mode === 'tint' && o.color) return <span className="chip mono-chip" style={tint(o.color)}>{o.label}</span>;
  return <span className="chip">{o.color && <span className="dot" style={{ background: o.color }} />}{o.label}</span>;
}

/** Read-only rendering of a value for any field type. */
export function FieldValue({ field, line }: { field: FieldDef; line: Line }) {
  const t = useT();
  const schema = useData(s => s.schema);
  const lines = useData(s => s.lines);
  const members = useData(s => s.members);
  const v = line.fields[field.key];

  if (field.type === 'progress') {
    const p = progressOf(lines, schema, line.id);
    return p.total ? <ProgressPie {...p} /> : null;
  }
  if (isEmpty(v) && field.type !== 'checkbox') {
    const ghost = field.type === 'tags' ? `+ ${field.label}` : field.label;
    return <span className="chip ghost">{ghost}</span>;
  }
  const opt = (x: unknown) => field.options?.find(o => o.value === x) ?? { value: String(x), label: String(x) };
  switch (field.type) {
    case 'select': return <OptionChip o={opt(v)} mode={field.display ?? 'dot'} />;
    case 'multiselect': {
      const arr = v as string[];
      return <>{arr.slice(0, 2).map(x => <OptionChip key={x} o={opt(x)} mode="dot" />)}{arr.length > 2 && <span className="chip">+{arr.length - 2}</span>}</>;
    }
    case 'person': return members.some(m => m.id === v)
      ? <span className="who-chip"><Avatar id={v as string} /><span>{members.find(m => m.id === v)!.name}</span></span> : null;
    case 'tags': return <>{(v as string[]).map(x => <span key={x} className="chip tag">{x}</span>)}</>;
    case 'currency': return <span className="chip num">{money(Number(v), t('fmt.currency'))}</span>;
    case 'percent': return <span className="chip num">{String(v)}%</span>;
    case 'number': return <span className="chip num">{String(v)}</span>;
    case 'date': return <span className="chip num">{shortDate(String(v))}</span>;
    case 'url': return <span className="chip">{host(String(v))}</span>;
    case 'checkbox': return <span className="chip">{v ? '✓' : '○'} {field.label}</span>;
    case 'ref': return <span className="chip">{lines.find(l => l.id === v)?.title ?? '…'}</span>;
    default: return <span className="chip trunc">{String(v)}</span>;
  }
}

/** Chip that shows a field's value and opens its editor on click. */
export function FieldChip({ field, line, editable = true }: { field: FieldDef; line: Line; editable?: boolean }) {
  const setField = useData(s => s.setField);
  const display = <FieldValue field={field} line={line} />;
  if (!editable || field.type === 'progress') return display;
  return (
    <Popover trigger={(toggle, open) => (
      <button className="chipbtn" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-label={field.label}>{display}</button>
    )}>
      {close => <FieldEditor field={field} value={line.fields[field.key]} onChange={v => setField(line.id, field.key, v)} onDone={close} />}
    </Popover>
  );
}

/** Fields to show for a line: applies to its type, not hidden, and stage-gated ones only on their stage. */
export function useLineFields(line: Line, onlyOnLine = false) {
  const fields = useData(s => s.schema.fields);
  const show = useUI(s => s.show);
  return fields.filter(f =>
    f.appliesTo.includes(line.type) && !f.hidden && (!onlyOnLine || (show[f.key] ?? f.showOnLine)) &&
    (!f.showOnStage || (line.stageKey && f.showOnStage.includes(line.stageKey))));
}
