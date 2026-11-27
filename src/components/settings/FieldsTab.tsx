import { useState } from 'react';
import { AppSchema, defaultLabels, EntityKey, FieldDef, FieldType } from '../../config/schema';
import { useData } from '../../data/store';
import { useT } from '../../lib/t';
import * as ed from '../../lib/schema-edit';

const TYPES: FieldType[] = ['text', 'longtext', 'number', 'currency', 'percent', 'date', 'select', 'multiselect', 'person', 'tags', 'url', 'checkbox', 'ref'];
const ENTITIES: EntityKey[] = ['deal', 'action', 'subaction', 'target'];

/** Edits apply to the live schema, so every view updates as you type. */
function useEdit() {
  const schema = useData(s => s.schema);
  const lines = useData(s => s.lines);
  const apply = (fn: (s: AppSchema) => AppSchema) => useData.getState().setSchema(fn(useData.getState().schema));
  return { schema, lines, apply };
}

function Names() {
  const t = useT();
  const { schema, apply } = useEdit();
  return (
    <details open className="sset"><summary>{t('set.names')}</summary>
      <p className="muted small">{t('set.names.blurb')}</p>
      {schema.entities.map(e => (
        <div className="form-2" key={e.key}>
          <label className="fi"><span>{t('set.singular')}</span><input className="fe-input" value={e.label} onChange={ev => apply(s => ({ ...s, entities: s.entities.map(x => (x.key === e.key ? { ...x, label: ev.target.value } : x)) }))} /></label>
          <label className="fi"><span>{t('set.plural')}</span><input className="fe-input" value={e.plural} onChange={ev => apply(s => ({ ...s, entities: s.entities.map(x => (x.key === e.key ? { ...x, plural: ev.target.value } : x)) }))} /></label>
        </div>
      ))}
    </details>
  );
}

function Options({ field }: { field: FieldDef }) {
  const t = useT();
  const { apply } = useEdit();
  const [name, setName] = useState('');
  const setOpts = (options: NonNullable<FieldDef['options']>) => apply(s => ed.updateField(s, field.key, { options }));
  const opts = field.options ?? [];
  return (
    <div className="opts">
      <span className="cap">{t('set.options')}</span>
      {opts.map((o, i) => (
        <div className="orow" key={o.value}>
          <input type="color" aria-label="Colour" value={o.color ?? '#A39A8C'} onChange={e => setOpts(opts.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)))} />
          <input className="fe-input" aria-label={t('set.options')} value={o.label} onChange={e => setOpts(opts.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <button className="ico" aria-label={t('set.move.up')} onClick={() => setOpts(ed.moveBy(opts, i, -1))}>↑</button>
          <button className="ico" aria-label={t('set.move.down')} onClick={() => setOpts(ed.moveBy(opts, i, 1))}>↓</button>
          <button className="ico" aria-label={t('set.delete')} onClick={() => setOpts(opts.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <input className="fe-input" placeholder={t('set.addOption')} value={name} onChange={e => setName(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && name.trim()) { apply(s => ed.updateField(s, field.key, ed.addOption(s.fields.find(f => f.key === field.key)!, name))); setName(''); } }} />
    </div>
  );
}

function Fields() {
  const t = useT();
  const { schema, apply } = useEdit();
  const [open, setOpen] = useState<string | null>(null);
  const [nf, setNf] = useState<{ label: string; type: FieldType; appliesTo: EntityKey[] }>({ label: '', type: 'text', appliesTo: ['deal'] });
  const ent = (k: EntityKey) => schema.entities.find(e => e.key === k)?.label ?? k;
  const patch = (key: string, p: Partial<FieldDef>) => apply(s => ed.updateField(s, key, p));
  return (
    <details open className="sset"><summary>{t('set.fields')}</summary>
      {schema.fields.map((f, i) => (
        <div className={'frow' + (f.hidden ? ' off' : '')} key={f.key}>
          <div className="frow-main">
            <span className="mv"><button className="ico" aria-label={t('set.move.up')} onClick={() => apply(s => ({ ...s, fields: ed.moveBy(s.fields, i, -1) }))}>↑</button>
              <button className="ico" aria-label={t('set.move.down')} onClick={() => apply(s => ({ ...s, fields: ed.moveBy(s.fields, i, 1) }))}>↓</button></span>
            <input className="fe-input" aria-label={t('set.fieldName')} value={f.label} onChange={e => patch(f.key, { label: e.target.value })} />
            <span className="mono small muted">{f.type}</span>
            <label className="check small"><input type="checkbox" checked={f.showOnLine} onChange={e => patch(f.key, { showOnLine: e.target.checked })} />{t('set.onLine')}</label>
            <label className="check small"><input type="checkbox" checked={!!f.hidden} onChange={e => patch(f.key, { hidden: e.target.checked })} />{t('set.hidden')}</label>
            {['select', 'multiselect'].includes(f.type) && <button className="tbx" aria-expanded={open === f.key} onClick={() => setOpen(open === f.key ? null : f.key)}>{t('set.options')} {f.options?.length ?? 0}</button>}
            {ed.canDeleteField(schema, f.key) ? <button className="tbx danger-btn" onClick={() => apply(s => ed.deleteField(s, f.key))}>{t('set.delete')}</button> : <span className="small muted" title={t('set.builtin')}>·</span>}
          </div>
          <div className="frow-sub"><label className="check small">{t('set.section')}: <input className="fe-input narrow" value={f.section ?? ''} onChange={e => patch(f.key, { section: e.target.value || undefined })} /></label>
            {f.appliesTo.includes('deal') && <label className="check small fq">{t('set.question')}: <input className="fe-input" value={f.question ?? ''} onChange={e => patch(f.key, { question: e.target.value || undefined })} /></label>}
            {t('set.appliesTo')}: {ENTITIES.map(k => (
            <label className="check small" key={k}><input type="checkbox" checked={f.appliesTo.includes(k)}
              onChange={e => patch(f.key, { appliesTo: e.target.checked ? [...f.appliesTo, k] : f.appliesTo.filter(x => x !== k) })} />{ent(k)}</label>))}</div>
          {open === f.key && <Options field={f} />}
        </div>
      ))}
      <div className="newrow">
        <span className="cap">{t('set.fields.add')}</span>
        <div className="form-2">
          <input className="fe-input" placeholder={t('set.fieldName')} aria-label={t('set.fieldName')} value={nf.label} onChange={e => setNf(x => ({ ...x, label: e.target.value }))} />
          <select className="fe-input" aria-label={t('set.type')} value={nf.type} onChange={e => setNf(x => ({ ...x, type: e.target.value as FieldType }))}>{TYPES.map(x => <option key={x}>{x}</option>)}</select>
        </div>
        <div className="frow-sub">{t('set.appliesTo')}: {ENTITIES.map(k => (
          <label className="check small" key={k}><input type="checkbox" checked={nf.appliesTo.includes(k)} onChange={e => setNf(x => ({ ...x, appliesTo: e.target.checked ? [...x.appliesTo, k] : x.appliesTo.filter(y => y !== k) }))} />{ent(k)}</label>))}</div>
        <button className="topcreate" disabled={!nf.label.trim() || !nf.appliesTo.length}
          onClick={() => { apply(s => ed.addField(s, nf)); setNf({ label: '', type: 'text', appliesTo: ['deal'] }); }}>{t('set.fields.add')}</button>
      </div>
    </details>
  );
}

function Pipelines() {
  const t = useT();
  const { schema, lines, apply } = useEdit();
  const [name, setName] = useState('');
  const [entity, setEntity] = useState<'deal' | 'action'>('deal');
  const [stageName, setStageName] = useState<Record<string, string>>({});
  return (
    <details open className="sset"><summary>{t('set.pipelines')}</summary>
      {schema.pipelines.map(p => {
        const canDel = ed.canDeletePipeline(schema, lines, p.key);
        return (
          <div className="pcard" key={p.key}>
            <div className="frow-main">
              <input className="fe-input" aria-label={t('set.pipelines')} value={p.label} onChange={e => apply(s => ed.updatePipeline(s, p.key, x => ({ ...x, label: e.target.value })))} />
              <span className="mono small muted">{schema.entities.find(e => e.key === p.entity)?.label}</span>
              <button className="tbx" onClick={() => apply(s => ed.duplicatePipeline(s, p.key))}>{t('set.duplicate')}</button>
              <button className="tbx danger-btn" disabled={!canDel} title={canDel ? undefined : t('set.cantDelete')} onClick={() => apply(s => ({ ...s, pipelines: s.pipelines.filter(x => x.key !== p.key) }))}>{t('set.delete')}</button>
            </div>
            <div className="stages">
              {p.stages.map((st, i) => {
                const n = ed.linesInStage(lines, p.key, st.key), can = ed.canDeleteStage(schema, lines, p.key, st.key);
                const upd = (patch: Partial<typeof st>) => apply(s => ed.updatePipeline(s, p.key, x => ({ ...x, stages: x.stages.map((y, j) => (j === i ? { ...y, ...patch } : y)) })));
                return (
                  <div className="orow" key={st.key}>
                    <input type="color" aria-label="Colour" value={st.color} onChange={e => upd({ color: e.target.value })} />
                    <input className="fe-input" aria-label={t('set.stages')} value={st.label} onChange={e => upd({ label: e.target.value })} />
                    <select className="fe-input kind" aria-label={t('set.kind')} value={st.kind} onChange={e => upd({ kind: e.target.value as typeof st.kind })}>{['backlog', 'open', 'blocked', 'won', 'lost'].map(k => <option key={k}>{k}</option>)}</select>
                    {n > 0 && <span className="small muted">{t('set.inUse', { n: String(n) })}</span>}
                    <button className="ico" aria-label={t('set.move.up')} onClick={() => apply(s => ed.updatePipeline(s, p.key, x => ({ ...x, stages: ed.moveBy(x.stages, i, -1) })))}>↑</button>
                    <button className="ico" aria-label={t('set.move.down')} onClick={() => apply(s => ed.updatePipeline(s, p.key, x => ({ ...x, stages: ed.moveBy(x.stages, i, 1) })))}>↓</button>
                    <button className="ico" disabled={!can} title={can ? t('set.delete') : t('set.cantDelete')} aria-label={t('set.delete')} onClick={() => apply(s => ed.updatePipeline(s, p.key, x => ({ ...x, stages: x.stages.filter((_, j) => j !== i) })))}>✕</button>
                  </div>
                );
              })}
              <input className="fe-input" placeholder={t('set.addStage')} value={stageName[p.key] ?? ''} onChange={e => setStageName(x => ({ ...x, [p.key]: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter' && (stageName[p.key] ?? '').trim()) { apply(s => ed.addStage(s, p.key, stageName[p.key])); setStageName(x => ({ ...x, [p.key]: '' })); } }} />
            </div>
          </div>
        );
      })}
      <div className="newrow">
        <span className="cap">{t('set.pipelines.add')}</span>
        <div className="form-2">
          <input className="fe-input" placeholder={t('set.pipelines')} value={name} onChange={e => setName(e.target.value)} />
          <select className="fe-input" value={entity} onChange={e => setEntity(e.target.value as 'deal' | 'action')}>{(['deal', 'action'] as const).map(k => <option key={k} value={k}>{schema.entities.find(e => e.key === k)?.label}</option>)}</select>
        </div>
        <button className="topcreate" disabled={!name.trim()} onClick={() => { apply(s => ed.addPipeline(s, name, entity)); setName(''); }}>{t('set.pipelines.add')}</button>
      </div>
    </details>
  );
}

function Totals() {
  const t = useT();
  const { schema, apply } = useEdit();
  const pick = (k: 'value' | 'probability' | 'color', types: FieldType[], label: string) => (
    <label className="fi"><span>{label}</span>
      <select className="fe-input" value={schema.metrics[k]} onChange={e => apply(s => ({ ...s, metrics: { ...s.metrics, [k]: e.target.value } }))}>
        {schema.fields.filter(f => types.includes(f.type)).map(f => <option key={f.key} value={f.key}>{f.label}</option>)}</select></label>
  );
  return (
    <details className="sset"><summary>{t('set.totals')}</summary><p className="muted small">{t('set.totals.blurb')}</p>
      <div className="form-2">{pick('value', ['currency', 'number'], t('set.valueField'))}{pick('probability', ['percent', 'number'], t('set.probField'))}{pick('color', ['select'], t('set.colorField'))}</div>
    </details>
  );
}

function Labels() {
  const t = useT();
  const { schema, apply } = useEdit();
  const [q, setQ] = useState('');
  const keys = Object.keys(defaultLabels).filter(k => !k.startsWith('help.') && (k + (schema.labels[k] ?? '')).toLowerCase().includes(q.toLowerCase())).slice(0, 80);
  return (
    <details className="sset"><summary>{t('set.labels')}</summary><p className="muted small">{t('set.labels.blurb')}</p>
      <input className="fe-input" placeholder={t('set.labels.search')} aria-label={t('set.labels.search')} value={q} onChange={e => setQ(e.target.value)} />
      <div className="labels">{keys.map(k => {
        const def = (defaultLabels as Record<string, string>)[k], cur = schema.labels[k] ?? def;
        return (
          <label className="lrowset" key={k}><span className="mono small muted">{k}</span>
            <input className="fe-input" value={cur} placeholder={def} onChange={e => apply(s => ({ ...s, labels: { ...s.labels, [k]: e.target.value } }))} />
            {cur !== def && <button type="button" className="ico" aria-label={t('set.reset')} title={t('set.reset')} onClick={() => apply(s => ({ ...s, labels: { ...s.labels, [k]: def } }))}>↺</button>}
          </label>
        );
      })}</div>
    </details>
  );
}

export function FieldsTab() {
  return <><Names /><Fields /><Pipelines /><Totals /><Labels /></>;
}
