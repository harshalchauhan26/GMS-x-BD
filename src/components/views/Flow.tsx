import { CSSProperties, ReactNode, useMemo } from 'react';
import { bubbleAt, Dir, elbow, FlowNode, layoutFlow } from '../../lib/flow-layout';
import { useT } from '../../lib/t';
import { CanvasShell } from './CanvasShell';
import { Caret, Chevron, Plus } from '../shell/Icons';

export interface FlowGroupIn<T> { key: string; label?: string; color?: string; roots: T[] }
interface Props<T> {
  groups: FlowGroupIn<T>[];
  id: (t: T) => string;
  kids: (t: T) => T[];
  dims: (depth: number) => { w: number; h: number };
  renderNode: (t: T, depth: number) => ReactNode;
  nodeClass: (t: T, depth: number) => string;
  nodeStyle?: (t: T, depth: number) => CSSProperties | undefined;
  onAdd?: (t: T, depth: number) => void;
  collapsed: Record<string, boolean>;
  toggle: (id: string, collapsed: boolean) => void;
  dir: Dir;
  setDir: (d: Dir) => void;
  height?: string;
  empty?: ReactNode;
}

const LR = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><rect x="1.5" y="6" width="3.5" height="4" rx="1" /><rect x="11" y="2" width="3.5" height="4" rx="1" /><rect x="11" y="10" width="3.5" height="4" rx="1" /><path d="M5 8h2.5M7.5 4v8M7.5 4H11M7.5 12H11" /></svg>;
const TB = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><rect x="6" y="1.5" width="4" height="3.5" rx="1" /><rect x="2" y="11" width="4" height="3.5" rx="1" /><rect x="10" y="11" width="4" height="3.5" rx="1" /><path d="M8 5v2.5M4 7.5h8M4 7.5V11M12 7.5V11" /></svg>;

/** Generic flowchart: lay out any forest, draw elbows and count bubbles, render nodes with the caller's component. */
export function FlowView<T>({ groups, id, kids, dims, renderNode, nodeClass, nodeStyle, onAdd, collapsed, toggle, dir, setDir, height, empty }: Props<T>) {
  const t = useT();
  const { layout, byId } = useMemo(() => {
    const byId = new Map<string, T>();
    const build = (x: T): FlowNode => { byId.set(id(x), x); return { id: id(x), collapsed: !!collapsed[id(x)], children: kids(x).map(build) }; };
    const layout = layoutFlow(groups.map(g => ({ key: g.key, label: g.label, color: g.color, roots: g.roots.map(build) })), dims, dir);
    return { layout, byId };
  }, [groups, id, kids, dims, collapsed, dir]);

  if (!layout.placed.length) return <>{empty ?? <p className="muted">{t('flow.empty')}</p>}</>;
  const pos = new Map(layout.placed.map(p => [p.id, p]));
  const dirToggle = (
    <span className="seg flow-dir" role="group">
      <button className={dir === 'lr' ? 'on' : ''} onClick={() => setDir('lr')} aria-label={t('flow.lr')} title={t('flow.lr')}><LR /></button>
      <button className={dir === 'tb' ? 'on' : ''} onClick={() => setDir('tb')} aria-label={t('flow.tb')} title={t('flow.tb')}><TB /></button>
    </span>
  );
  return (
    <CanvasShell extra={dirToggle} fitKey={dir + layout.placed.length} height={height}>
      <div className="flow" style={{ width: layout.width + 24, height: layout.height + 24 }}>
        <svg className="flow-svg" width={layout.width + 24} height={layout.height + 24} aria-hidden="true">
          {layout.placed.filter(p => p.parentId).map(p => <path key={p.id} d={elbow(pos.get(p.parentId!)!, p, dir)} />)}
        </svg>
        {layout.headers.map(h => <div key={h.key} className="fhead" style={{ left: h.x, top: h.y }}><span className="dot" style={{ background: h.color ?? 'var(--faint)' }} /><b>{h.label}</b></div>)}
        {layout.placed.map(p => {
          const item = byId.get(p.id)!;
          return (
            <div key={p.id} className={'fnode ' + nodeClass(item, p.depth)} style={{ left: p.x, top: p.y, width: p.w, height: p.h, ...nodeStyle?.(item, p.depth) }}>
              {renderNode(item, p.depth)}
              {onAdd && <button className="fadd" onClick={() => onAdd(item, p.depth)} aria-label={t('flow.addChild')} title={t('flow.addChild')}><Plus size={12} /></button>}
            </div>
          );
        })}
        {layout.placed.filter(p => p.childCount > 0).map(p => {
          const b = bubbleAt(p, dir);
          return (
            <button key={'b' + p.id} className="fbub mono" style={{ left: b.x - 13, top: b.y - 11 }} onClick={() => toggle(p.id, !p.collapsed)}
              aria-expanded={!p.collapsed} aria-label={p.collapsed ? t('flow.expand') : t('flow.collapse')}>
              {p.childCount}{p.collapsed ? <Chevron size={9} /> : <Caret size={9} />}
            </button>
          );
        })}
      </div>
    </CanvasShell>
  );
}
