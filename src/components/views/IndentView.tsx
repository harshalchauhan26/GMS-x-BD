import { useMonthKeep } from '../../lib/month';
import { useMemo, useState } from 'react';
import { groupPalette } from '../../config/schema';
import { useData } from '../../data/store';
import { useUI } from '../../store/ui';
import { useT } from '../../lib/t';
import { applyGroup, buildViewTree, GroupNode, groupItems, matcher } from '../../lib/view';
import { drag, dropOnGroup, endDrag } from '../../lib/dnd';
import { LineNode } from '../lines/LineNode';
import { LinePopup } from '../lines/LinePopup';
import { RoadmapEmpty } from '../EmptyState';
import { Caret, Chevron, Plus } from '../shell/Icons';

/** Outline grouped by Group by / Then by (any select, person, ref or date field, stage or type). */
export function IndentView() {
  const t = useT();
  const lines = useData(s => s.lines);
  const schema = useData(s => s.schema);
  const members = useData(s => s.members);
  const addLine = useData(s => s.addLine);
  const setSchema = useData(s => s.setSchema);
  const { groupBy, thenBy, sort, filters, search, collapsed, setCollapsed, focus, popupId } = useUI();
  const keep = useMonthKeep();
  const tree = useMemo(() => buildViewTree(keep ? lines.filter(l => keep.has(l.id)) : lines, { filters, sort }, search, schema, members), [lines, keep, filters, sort, search, schema, members]);
  const filtering = matcher({ filters }, search).active;
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');

  const roots = tree.get(null) ?? [];
  const groups = useMemo(() => groupItems(roots, [groupBy, thenBy], schema, members, lines, t), [roots, groupBy, thenBy, schema, members, lines, t]);
  const gf = schema.fields.find(f => f.key === groupBy && f.type === 'select');

  const addGroupOption = () => {
    const label = name.trim();
    if (gf && label) {
      const n = gf.options?.length ?? 0;
      const value = label.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + n;
      setSchema({ fields: schema.fields.map(f => (f.key === gf.key ? { ...f, options: [...(f.options ?? []), { value, label, color: groupPalette[n % groupPalette.length] }] } : f)) });
    }
    setName(''); setAdding(false);
  };

  const addDeal = (path: GroupNode['path'] = []) => {
    const p = schema.pipelines.find(x => x.entity === 'deal')!;
    const n = addLine({ type: 'deal', title: '', pipelineKey: p.key, stageKey: p.stages[0].key });
    path.forEach(x => applyGroup(n.id, x.key, x.value));
    focus(n.id);
  };

  const ghost = (path: GroupNode['path'], label = 'Add') => (
    <button className="ol-ghost" onClick={() => addDeal(path)} aria-label={label}><Plus size={13} /></button>
  );

  const renderGroup = (g: GroupNode, level: number) => {
    if (filtering && g.items.length === 0) return null;
    const key = 'g:' + g.path.map(p => `${p.key}=${p.value}`).join('/'), open = !collapsed[key];
    return (
      <section className={'ol-group' + (level ? ' sub' : '')} key={key}>
        <button className="ol-ghead" onClick={() => setCollapsed(key, open)} aria-expanded={open}
          onDragOver={e => { if (drag.id) e.preventDefault(); }}
          onDrop={e => { e.preventDefault(); if (drag.id) dropOnGroup(drag.id, g.path); endDrag(); }}>
          {open ? <Caret size={12} /> : <Chevron size={12} />}
          <span className="dot" style={{ background: g.color }} />
          <b>{g.label}</b><span className="count">{g.items.length}</span>
        </button>
        {open && (
          <div className="ol-gbody">
            {g.children.length
              ? g.children.map(c => renderGroup(c, level + 1))
              : <>{g.items.map(d => <LineNode key={d.id} line={d} depth={0} tree={tree} />)}{ghost(g.path, `Add to ${g.label}`)}</>}
          </div>
        )}
      </section>
    );
  };

  if (roots.length === 0) return <RoadmapEmpty />;
  return (
    <div className="indent">
      {groupBy === 'none'
        ? <>{roots.map(d => <LineNode key={d.id} line={d} depth={0} tree={tree} />)}{ghost([])}</>
        : groups.map(g => renderGroup(g, 0))}
      {gf && (adding
        ? <input autoFocus className="fe-input ol-addgroup" placeholder={`${gf.label} name`} value={name} onChange={e => setName(e.target.value)}
            onBlur={addGroupOption} onKeyDown={e => { if (e.key === 'Enter') addGroupOption(); if (e.key === 'Escape') { setName(''); setAdding(false); } }} />
        : <button className="ol-addseg" onClick={() => setAdding(true)}><Plus size={14} />Add a {gf.label.toLowerCase()}</button>)}
      {popupId && <LinePopup />}
    </div>
  );
}
