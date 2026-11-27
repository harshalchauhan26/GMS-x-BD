import { Fragment, useMemo, useState } from 'react';
import { groupPalette } from '../../config/schema';
import { useData } from '../../data/store';
import { useUI } from '../../store/ui';
import { mapThoughts } from '../../lib/ai';
import { countNodes, OutlineNode, parseOutline } from '../../lib/parse-outline';
import { useT } from '../../lib/t';
import { maxDepth } from '../../lib/tree';
import { aiContext, useWorkspace, useWorkspaces } from '../../data/workspaces';
import { Dialog } from './Dialog';
import { FieldInput } from './FieldInput';

const clean = (v: Record<string, unknown>) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null && x !== undefined && x !== '' && !(Array.isArray(x) && !x.length)));
const Footer = ({ onClose, disabled, label }: { onClose: () => void; disabled: boolean; label: string }) => {
  const t = useT();
  return <div className="form-f"><button type="button" className="tbx" onClick={onClose}>{t('cr.cancel')}</button><button type="submit" className="topcreate" disabled={disabled}>{label}</button></div>;
};

// ------------------------------------------------------------------ deal / action
export function NewLineDialog({ kind, onClose }: { kind: 'deal' | 'action'; onClose: () => void }) {
  const t = useT();
  const schema = useData(s => s.schema);
  const lines = useData(s => s.lines);
  const { addLine, moveLine } = useData.getState();
  const entity = schema.entities.find(e => e.key === kind)!;
  const pipelines = schema.pipelines.filter(p => p.entity === kind);
  const [title, setTitle] = useState('');
  const [pipelineKey, setPipelineKey] = useState(pipelines[0]?.key ?? '');
  const pipeline = pipelines.find(p => p.key === pipelineKey) ?? pipelines[0];
  const [stageKey, setStageKey] = useState('');
  const [parentId, setParentId] = useState('');
  const [more, setMore] = useState(false);
  const [v, setV] = useState<Record<string, unknown>>({});
  const fields = schema.fields.filter(f => !f.hidden && f.appliesTo.includes(kind) && !['progress', 'summary'].includes(f.key) && !f.showOnStage);
  // keep each section's fields together so a heading appears once
  const secOrder = [...new Set(fields.map(f => f.section ?? ''))];
  const shown = fields.filter(f => f.showOnLine || more).sort((a, b) => secOrder.indexOf(a.section ?? '') - secOrder.indexOf(b.section ?? ''));
  const byId = useMemo(() => new Map(lines.map(l => [l.id, l])), [lines]);
  const parents = useMemo(() => lines.filter(l => !l.deletedAt && (l.type === 'deal' || l.type === 'action')).map(l => ({ l, label: (l.parentId ? (byId.get(l.parentId)?.title ?? '') + ' › ' : '') + (l.title || 'Untitled') })), [lines, byId]);

  const create = () => {
    if (!title.trim() || !pipeline || (kind === 'action' && !parentId)) return;
    const n = addLine({
      type: kind, title: title.trim(), pipelineKey: pipeline.key, stageKey: stageKey || pipeline.stages[0].key, fields: clean(v),
      ...(kind === 'action' ? { parentId } : {}),
    });
    if (kind === 'action') moveLine(n.id, parentId);          // re-types to a sub-action when the parent is an action
    onClose();
    useUI.getState().openDetail(n.id);
  };
  return (
    <Dialog caption={entity.label.toUpperCase()} title={t('cr.new', { name: entity.label.toLowerCase() })} onClose={onClose} width={560}>
      <form className="form" onSubmit={e => { e.preventDefault(); create(); }}>
        <label className="fi"><span>{t('cr.title')}</span><input autoFocus className="fe-input" value={title} onChange={e => setTitle(e.target.value)} /></label>
        {kind === 'action' && (
          <label className="fi"><span>{t('cr.inside')}</span>
            <select className="fe-input" value={parentId} onChange={e => setParentId(e.target.value)}><option value="">{t('cr.pickParent')}</option>
              {parents.map(p => <option key={p.l.id} value={p.l.id}>{p.label}</option>)}</select></label>
        )}
        <div className="form-2">
          {pipelines.length > 1 && <label className="fi"><span>{t('cr.pipeline')}</span>
            <select className="fe-input" value={pipelineKey} onChange={e => { setPipelineKey(e.target.value); setStageKey(''); }}>{pipelines.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>}
          <label className="fi"><span>{t('cr.stage')}</span>
            <select className="fe-input" value={stageKey || pipeline?.stages[0].key} onChange={e => setStageKey(e.target.value)}>{pipeline?.stages.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        </div>
        <div className="form-2">{shown.map((f, i) => (
          <Fragment key={f.key}>
            {f.section && f.section !== shown[i - 1]?.section && <span className="cap fi-wide">{f.section}</span>}
            <FieldInput field={f} value={v[f.key]} onChange={x => setV(s => ({ ...s, [f.key]: x }))} />
          </Fragment>))}</div>
        {fields.some(f => !f.showOnLine) && <button type="button" className="linkbtn" onClick={() => setMore(m => !m)}>{t('cr.moreFields')} {more ? '−' : '+'}</button>}
        <Footer onClose={onClose} disabled={!title.trim() || (kind === 'action' && !parentId)} label={t('cr.create')} />
      </form>
    </Dialog>
  );
}

// ------------------------------------------------------------------ segment (a new option of the colour/group field)
export function NewSegmentDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const schema = useData(s => s.schema);
  const setSchema = useData(s => s.setSchema);
  const field = schema.fields.find(f => f.key === schema.metrics.color);
  const [name, setName] = useState('');
  const [color, setColor] = useState(groupPalette[(field?.options?.length ?? 0) % groupPalette.length]);
  const create = () => {
    if (!field || !name.trim()) return;
    const value = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + (field.options?.length ?? 0);
    setSchema({ fields: schema.fields.map(f => (f.key === field.key ? { ...f, options: [...(f.options ?? []), { value, label: name.trim(), color }] } : f)) });
    onClose();
  };
  return (
    <Dialog caption={(field?.label ?? '').toUpperCase()} title={t('cr.new', { name: (field?.label ?? '').toLowerCase() })} onClose={onClose}>
      {!field ? <p className="muted">{t('cr.noSegmentField')}</p> : (
        <form className="form" onSubmit={e => { e.preventDefault(); create(); }}>
          <label className="fi"><span>{t('cr.name')}</span><input autoFocus className="fe-input" value={name} onChange={e => setName(e.target.value)} /></label>
          <div className="fi"><span>{t('cr.color')}</span><div className="swatches">{groupPalette.map(c => (
            <button type="button" key={c} className={'swatch' + (c === color ? ' on' : '')} style={{ background: c }} aria-label={c} aria-pressed={c === color} onClick={() => setColor(c)} />))}</div></div>
          <Footer onClose={onClose} disabled={!name.trim()} label={t('cr.create')} />
        </form>
      )}
    </Dialog>
  );
}

// ------------------------------------------------------------------ outline paste / map my thoughts
function Preview({ nodes }: { nodes: OutlineNode[] }) {
  return <ul className="prev">{nodes.map((n, i) => <li key={i}>{n.title}{n.children.length > 0 && <Preview nodes={n.children} />}</li>)}</ul>;
}

export function OutlineDialog({ mode, onClose }: { mode: 'outline' | 'thoughts'; onClose: () => void }) {
  const t = useT();
  const schema = useData(s => s.schema);
  const addTree = useData(s => s.addTree);
  const pipelines = schema.pipelines.filter(p => p.entity === 'deal');
  const seg = schema.fields.find(f => f.key === schema.metrics.color);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [pipelineKey, setPipelineKey] = useState(pipelines[0]?.key ?? '');
  const [segment, setSegment] = useState('');
  const source = mode === 'outline' ? text : draft;
  const nodes = useMemo(() => parseOutline(source, maxDepth(schema)), [source, schema]);
  const n = countNodes(nodes);
  const pipeline = pipelines.find(p => p.key === pipelineKey) ?? pipelines[0];

  const map = async () => { setBusy(true); setDraft(await mapThoughts(text, aiContext())); setBusy(false); };
  const create = () => {
    if (!n || !pipeline) return;
    addTree(nodes, { pipelineKey: pipeline.key, stageKey: pipeline.stages[0].key, fields: seg && segment ? { [seg.key]: segment } : {} });
    onClose();
    useUI.getState().setView({ layout: 'indent' });          // show the result in the outline
  };
  return (
    <Dialog caption={t(mode === 'outline' ? 'cr.outline.chip' : 'cr.thoughts.chip')} title={t(mode === 'outline' ? 'cr.outline' : 'cr.thoughts')} onClose={onClose} width={640}>
      <form className="form" onSubmit={e => { e.preventDefault(); create(); }}>
        <p className="muted small">{t(mode === 'outline' ? 'cr.outline.help' : 'cr.thoughts.help')}</p>
        <textarea autoFocus rows={mode === 'outline' ? 8 : 5} className="fe-input mono-ta" placeholder={t(mode === 'outline' ? 'cr.outline.ph' : 'cr.thoughts.ph')} value={text} onChange={e => setText(e.target.value)} aria-label={t(mode === 'outline' ? 'cr.outline' : 'cr.thoughts')} />
        {mode === 'thoughts' && <>
          <div><button type="button" className="tbx" disabled={!text.trim() || busy} onClick={map}>{busy ? t('cr.mapping') : t('cr.map')}</button></div>
          {draft && <label className="fi"><span>{t('cr.draft')}</span><textarea rows={8} className="fe-input mono-ta" value={draft} onChange={e => setDraft(e.target.value)} /></label>}
        </>}
        {n > 0 && <div className="fi"><span>{t('cr.preview', { n: String(n) })}</span><div className="prev-box"><Preview nodes={nodes} /></div></div>}
        <div className="form-2">
          {pipelines.length > 1 && <label className="fi"><span>{t('cr.addTo')}</span><select className="fe-input" value={pipelineKey} onChange={e => setPipelineKey(e.target.value)}>{pipelines.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</select></label>}
          {seg && <label className="fi"><span>{seg.label}</span><select className="fe-input" value={segment} onChange={e => setSegment(e.target.value)}><option value="" />{seg.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
        </div>
        <Footer onClose={onClose} disabled={!n} label={t('cr.createLines', { n: String(n) })} />
      </form>
    </Dialog>
  );
}

// ------------------------------------------------------------------ workspace
export function NewWorkspaceDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const cur = useWorkspace();
  const companies = useWorkspaces(s => s.companies);
  const [name, setName] = useState('');
  const [company, setCompany] = useState(cur.companyId);
  const create = () => {
    if (!name.trim()) return;
    const w = useWorkspaces.getState().add(name.trim(), company);
    onClose();
    void useWorkspaces.getState().switchTo(w.id);
  };
  return (
    <Dialog caption={t('cr.workspace.chip')} title={t('cr.workspace')} onClose={onClose}>
      <form className="form" onSubmit={e => { e.preventDefault(); create(); }}>
        <label className="fi"><span>{t('ws.name')}</span><input autoFocus className="fe-input" value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="fi"><span>{t('cr.company')}</span><select className="fe-input" value={company} onChange={e => setCompany(e.target.value)}>{companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <Footer onClose={onClose} disabled={!name.trim()} label={t('cr.create')} />
      </form>
    </Dialog>
  );
}

