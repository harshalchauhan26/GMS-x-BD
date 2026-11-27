import { useData } from '../../data/store';
import { useUI } from '../../store/ui';
import { useT } from '../../lib/t';
import { Popover } from '../menus/Popover';
import * as Ic from './Icons';

/** Shown while several lines are selected. Field menus are generated from the schema's built-in select/person fields. */
export function BulkBar() {
  const t = useT();
  const { selected, clearSelected, setSelectMode } = useUI();
  const lines = useData(s => s.lines);
  const schema = useData(s => s.schema);
  const members = useData(s => s.members);
  const { updateLine, setField, removeLine, moveLine } = useData.getState();
  const picked = lines.filter(l => selected[l.id] && !l.deletedAt);
  if (!picked.length) return null;
  const ids = picked.map(l => l.id);

  const allDeals = picked.every(l => l.type === 'deal');
  const stages = new Map<string, { label: string; color: string }>();
  picked.forEach(l => schema.pipelines.find(p => p.key === l.pipelineKey)?.stages.forEach(s => stages.set(s.key, { label: s.label, color: s.color })));
  const fieldMenus = schema.fields.filter(f => f.builtin && !f.hidden && ['select', 'person'].includes(f.type) && picked.some(l => f.appliesTo.includes(l.type)));
  const deals = lines.filter(l => !l.deletedAt && l.type === 'deal' && !selected[l.id]);
  const done = () => clearSelected();

  const setStage = (key: string) => picked.forEach(l => { if (schema.pipelines.find(p => p.key === l.pipelineKey)?.stages.some(s => s.key === key)) updateLine(l.id, { stageKey: key }); });
  const menu = (label: string, body: (close: () => void) => React.ReactNode) => (
    <Popover direction="up" trigger={(tg, open) => <button className="tbx" onClick={tg} aria-expanded={open}>{label} <Ic.Caret size={12} /></button>}>{body}</Popover>
  );

  return (
    <div className="bulkbar" role="toolbar" aria-label={t('sel.on')}>
      <b>{t('sel.count', { n: String(picked.length) })}</b>
      {menu(t('sel.set', { name: t('menu.stage').toLowerCase() }), close => [...stages.entries()].map(([k, s]) => (
        <button key={k} className="menu-item" onClick={() => { setStage(k); close(); }}><span className="dot" style={{ background: s.color }} />{s.label}</button>)))}
      {fieldMenus.map(f => menu(t('sel.set', { name: f.label.toLowerCase() }), close => (
        (f.type === 'person' ? members.map(m => ({ value: m.id, label: m.name })) : (f.options ?? [])).map(o => (
          <button key={o.value} className="menu-item" onClick={() => { picked.filter(l => f.appliesTo.includes(l.type)).forEach(l => setField(l.id, f.key, o.value)); close(); }}>{o.label}</button>)))))}
      {menu(t('sel.move'), close => allDeals
        ? schema.pipelines.filter(p => p.entity === 'deal').map(p => (
          <button key={p.key} className="menu-item" onClick={() => { picked.forEach(l => updateLine(l.id, { pipelineKey: p.key, stageKey: p.stages[0].key })); close(); }}>{p.label}</button>))
        : deals.map(d => <button key={d.id} className="menu-item" onClick={() => { picked.filter(l => l.type !== 'deal').forEach(l => moveLine(l.id, d.id)); close(); }}>{d.title || 'Untitled'}</button>))}
      <button className="tbx" onClick={() => { ids.forEach(id => removeLine(id, true)); done(); }}>{t('sel.archive')}</button>
      <button className="tbx danger-btn" onClick={() => { ids.forEach(id => removeLine(id)); done(); }}>{t('sel.delete')}</button>
      <span className="grow" />
      <button className="tbx" onClick={clearSelected}>{t('sel.clear')}</button>
      <button className="tbx" onClick={() => setSelectMode(false)}>{t('sel.done')}</button>
    </div>
  );
}
