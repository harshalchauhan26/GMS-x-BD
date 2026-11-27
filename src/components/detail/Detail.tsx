import { ReactNode, useEffect, useMemo, useState } from 'react';
import { useWorkspace } from '../../data/workspaces';
import { useData } from '../../data/store';
import type { Line } from '../../data/types';
import { useUI } from '../../store/ui';
import * as keys from '../../lib/outline-keys';
import { useT } from '../../lib/t';
import { buildViewTree, groupValue } from '../../lib/view';
import { stageKind, Tree } from '../../lib/tree';
import { BrandProfile } from './BrandProfile';
import { FieldChip, FieldValue, useLineFields } from '../chips/FieldChip';
import { StageChip } from '../chips/StageChip';
import { LineNode } from '../lines/LineNode';
import { Popover } from '../menus/Popover';
import { BoardView } from '../views/BoardView';
import { FlowchartView } from '../views/FlowchartView';
import { AttachmentsSection, ChatsSection, CommentsSection, DoWithAI, Section } from './Sections';
import * as Ic from '../shell/Icons';

/** Title that edits in place; display serif. */
function TitleInput({ line, className }: { line: Line; className: string }) {
  const updateLine = useData(s => s.updateLine);
  const label = useData(s => s.schema.entities.find(e => e.key === line.type)?.label ?? '');
  const [v, setV] = useState(line.title);
  useEffect(() => setV(line.title), [line.title]);
  const commit = () => { if (v !== line.title) updateLine(line.id, { title: v }); };
  return <input className={className} value={v} placeholder={`${label} name`} aria-label={`${label} name`}
    onChange={e => setV(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur(); }} />;
}

/** Summary: filled textarea bound to the 'summary' field (any longtext field named by config would work the same). */
function SummaryBox({ line, placeholder }: { line: Line; placeholder: string }) {
  const setField = useData(s => s.setField);
  const [v, setV] = useState(String(line.fields.summary ?? ''));
  useEffect(() => setV(String(line.fields.summary ?? '')), [line.fields.summary]);
  return <textarea className="summary" rows={3} placeholder={placeholder} aria-label="Summary" value={v}
    onChange={e => setV(e.target.value)} onBlur={() => v !== (line.fields.summary ?? '') && setField(line.id, 'summary', v || null)} />;
}

/**
 * Chips for the fields marked "show on line", then the remaining fields as labelled rows. On a deal page the brand profile
 * (children) sits right under the chips and the editable rows fold into "All fields", so the page opens on what we know.
 */
function FieldsBlock({ line, folded = false, children }: { line: Line; folded?: boolean; children?: ReactNode }) {
  const t = useT();
  const all = useLineFields(line).filter(f => !['summary', 'progress'].includes(f.key));
  const onLine = all.filter(f => f.showOnLine), rest = all.filter(f => !f.showOnLine);
  const progress = useLineFields(line).find(f => f.key === 'progress');
  // under the questionnaire's headings; a heading opens by itself once something in it is filled in
  const groups = [...new Set(rest.map(f => f.section ?? ''))].map(sec => {
    const group = rest.filter(f => (f.section ?? '') === sec);
    return (
      <Section key={sec} title={sec || t('d.more')} defaultOpen={group.some(f => line.fields[f.key] != null && line.fields[f.key] !== '')}>
        {group.map(f => <div className="grow-row" key={f.key}><span className="cap">{f.label}</span><span className="vals"><FieldChip field={f} line={line} /></span></div>)}
      </Section>
    );
  });
  return (
    <>
      <div className="chiprow"><StageChip line={line} />{onLine.map(f => <FieldChip key={f.key} field={f} line={line} />)}{progress && <FieldValue field={progress} line={line} />}</div>
      {children}
      {folded ? <Section title={t('bp.allFields')} defaultOpen={false}><div className="allfields">{groups}</div></Section> : groups}
    </>
  );
}

function Counters({ line }: { line: Line }) {
  const c = useData(s => s.comments.filter(x => x.lineId === line.id && !x.deletedAt).length);
  const a = useData(s => s.attachments.filter(x => x.lineId === line.id && x.kind !== 'chat').length);
  const l = useData(s => s.attachments.filter(x => x.lineId === line.id && x.kind === 'chat').length);
  return <span className="counters mono"><span title="Comments"><Ic.Chat size={13} />{c}</span><span title="Attachments"><Ic.Paperclip size={13} />{a}</span><span title="Linked chats"><Ic.LinkIc size={13} />{l}</span></span>;
}

function useCrumb(line: Line) {
  const lines = useData(s => s.lines);
  const schema = useData(s => s.schema);
  const byId = useMemo(() => new Map(lines.map(l => [l.id, l])), [lines]);
  const path: Line[] = [];
  for (let p = line.parentId; p; p = byId.get(p)?.parentId ?? null) { const x = byId.get(p); if (x) path.unshift(x); }
  const root = path[0] ?? line;
  const gf = schema.fields.find(f => f.key === schema.metrics.color);
  const group = gf?.options?.find(o => o.value === groupValue(root, gf.key, schema))?.label;
  return { path, group, entity: schema.entities.find(e => e.key === line.type)?.label ?? '' };
}

// ------------------------------------------------------------------ Lines section (deal page)
function LinesSection({ line }: { line: Line }) {
  const t = useT();
  const lines = useData(s => s.lines);
  const schema = useData(s => s.schema);
  const members = useData(s => s.members);
  const { collapsed, setCollapsedMany } = useUI();
  const [done, setDone] = useState(true);
  const [mode, setMode] = useState<'list' | 'board' | 'flow'>('list');
  const child = schema.entities.find(e => e.level === 1 && e.key !== 'target')?.label ?? '';
  const full = useMemo(() => buildViewTree(lines, { filters: {}, sort: 'manual' }, '', schema, members), [lines, schema, members]);
  const tree: Tree = useMemo(() => {
    if (done) return full;
    const m: Tree = new Map();
    full.forEach((a, k) => m.set(k, a.filter(l => { const k2 = stageKind(schema, l); return k2 !== 'won' && k2 !== 'lost'; })));
    return m;
  }, [full, done, schema]);
  const descendants = (id: string): string[] => (full.get(id) ?? []).flatMap(c => [c.id, ...descendants(c.id)]);
  const parents = [line.id, ...descendants(line.id)].filter(id => (full.get(id) ?? []).length);
  const kids = tree.get(line.id) ?? [];
  return (
    <Section title={t('d.lines')} right={
      <div className="lines-tools">
        <button className={'tbx' + (done ? ' on-green' : '')} aria-pressed={done} onClick={() => setDone(d => !d)}>{t('d.doneItems')}</button>
        <button className="tbx" onClick={() => setCollapsedMany({ ...collapsed, ...Object.fromEntries(parents.map(id => [id, false])) })}>{t('d.expandAll')}</button>
        <button className="tbx" onClick={() => setCollapsedMany({ ...collapsed, ...Object.fromEntries(parents.filter(id => id !== line.id).map(id => [id, true])) })}>{t('d.collapseAll')}</button>
        <div className="seg" role="group">
          <button className={mode === 'list' ? 'on' : ''} onClick={() => setMode('list')}>{t('d.listView')}</button>
          <button className={mode === 'board' ? 'on' : ''} onClick={() => setMode('board')}>{t('d.boardView')}</button>
          <button className={mode === 'flow' ? 'on' : ''} onClick={() => setMode('flow')}>{t('d.flowView')}</button>
        </div>
      </div>}>
      {mode === 'flow' ? <FlowchartView rootId={line.id} height="420px" /> : mode === 'board' ? <BoardView scopeId={line.id} /> : (
        <div className="ol-gbody-plain">
          {kids.map(k => <LineNode key={k.id} line={k} depth={1} tree={tree} />)}
          {line.type !== 'subaction' && <button className="ol-ghost" onClick={() => keys.addChild(line.id)}><Ic.Plus size={13} /><span className="gl">{t('d.addSub', { child: child.toLowerCase() })}</span></button>}
        </div>
      )}
    </Section>
  );
}

// ------------------------------------------------------------------ linked deals (target page)
function LinkedDeals({ line }: { line: Line }) {
  const t = useT();
  const lines = useData(s => s.lines);
  const schema = useData(s => s.schema);
  const openDetail = useUI(s => s.openDetail);
  const linked = lines.filter(l => !l.deletedAt && l.type === 'deal' && l.fields.target === line.id);
  const plural = schema.entities.find(e => e.key === 'deal')?.plural ?? '';
  return (
    <Section title={t('tg.linkedDeals', { plural })}>
      {linked.length === 0 && <p className="muted small">{t('tg.none')}</p>}
      {linked.map(d => (
        <div className="lrow plain" key={d.id}><button className="ltitle" onClick={() => openDetail(d.id)}>{d.title || 'Untitled'}</button><StageChip line={d} editable={false} /></div>
      ))}
    </Section>
  );
}

// ------------------------------------------------------------------ full page
export function DetailPage({ id }: { id: string }) {
  const t = useT();
  const ws = useWorkspace();
  const line = useData(s => s.lines.find(l => l.id === id));
  const removeLine = useData(s => s.removeLine);
  const { openDetail } = useUI();
  const crumb = useCrumb(line ?? ({ parentId: null, fields: {}, type: 'deal' } as unknown as Line));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement)) openDetail(null); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openDetail]);
  if (!line || line.deletedAt) return null;
  return (
    <div className="detail">
      <h1 className="sr-only">{line.title || crumb.entity}</h1>
      <div className="pathbar">
        <button className="tbx" onClick={() => openDetail(null)}><Ic.Back size={14} />{t('d.back')}</button>
        <span className="muted">{line.type === 'target' ? t('tg.title') : t('d.roadmap')}</span><Ic.Chevron size={12} />
        <span className="pathpill">{line.title || crumb.entity}</span>
      </div>
      <article className="dcard">
        <div className="dcard-h">
          <span className="cap">{[ws.name, crumb.group, ...crumb.path.map(p => p.title || '…')].filter(Boolean).join(' / ')} / <b className="typecap">{crumb.entity}</b></span>
          <span className="dcard-tools">
            <Popover align="right" trigger={(tg, open) => <button className="ico" onClick={tg} aria-expanded={open} aria-label="More">…</button>}>
              {close => <button className="menu-item danger" onClick={() => { removeLine(line.id); close(); openDetail(null); }}>{t('menu.delete', { singular: crumb.entity.toLowerCase() })}</button>}
            </Popover>
            <button className="ico" onClick={() => openDetail(null)} aria-label={t('d.close')}><Ic.Close /></button>
          </span>
        </div>
        <div className="dtitle"><span className="pip big" /><TitleInput line={line} className="dtitle-in" /></div>
        {line.type === 'deal' ? <FieldsBlock line={line} folded><BrandProfile line={line} /></FieldsBlock> : <FieldsBlock line={line} />}
        <Section title={t('d.details')} right={<div className="dsec-r"><Counters line={line} /><DoWithAI line={line} /></div>}>
          <SummaryBox line={line} placeholder={t('d.summaryPh')} />
        </Section>
        <ChatsSection line={line} />
        <AttachmentsSection line={line} />
        <CommentsSection line={line} />
        {line.type === 'target' ? <LinkedDeals line={line} /> : line.type !== 'subaction' && <LinesSection line={line} />}
      </article>
    </div>
  );
}

// ------------------------------------------------------------------ inline editor (accordion in List)
export function ActionEditor({ line }: { line: Line }) {
  const t = useT();
  const { path, entity } = useCrumb(line);
  const schema = useData(s => s.schema);
  const lines = useData(s => s.lines);
  const subs = useMemo(() => lines.filter(l => l.parentId === line.id && !l.deletedAt).sort((a, b) => a.order - b.order), [lines, line.id]);
  const sub = schema.entities.find(e => e.level === 2 && e.key !== 'target')?.label ?? '';
  return (
    <div className="aed">
      <div className="aed-top"><span className="typetag">{entity}</span><span className="muted small">{path.map(p => p.title).join(' › ')}</span></div>
      <TitleInput line={line} className="aed-title" />
      <FieldsBlock line={line} />
      <div className="aed-ai"><DoWithAI line={line} dark /></div>
      <SummaryBox line={line} placeholder={t('d.summaryPh')} />
      {line.type === 'action' && (
        <Section title={schema.entities.find(e => e.level === 2 && e.key !== 'target')?.plural ?? ''}>
          {subs.map(s => (
            <div className="sub-row" key={s.id}>
              <input type="checkbox" aria-label="Tick off what is done" checked={stageKind(schema, s) === 'won'}
                onChange={() => keys.toggleDone(s.id)} />
              <TitleInput line={s} className="sub-in" />
            </div>
          ))}
          <button className="ol-ghost" onClick={() => keys.addChild(line.id)}><Ic.Plus size={13} /><span className="gl">{t('d.addSub', { child: sub.toLowerCase() })}</span></button>
        </Section>
      )}
      <ChatsSection line={line} />
      <AttachmentsSection line={line} />
      <CommentsSection line={line} />
    </div>
  );
}
