import { useMemo, useState } from 'react';
import { useData } from '../../data/store';
import type { Line } from '../../data/types';
import { useUI } from '../../store/ui';
import { Range, quarterLabel, rangeBounds, targetStats, TargetStats, TargetStatus } from '../../lib/targets';
import { useT } from '../../lib/t';
import { Avatar } from '../../components/chips/Avatar';
import { FieldValue } from '../../components/chips/FieldChip';
import { money, shortDate } from '../../components/chips/format';
import { StageChip } from '../../components/chips/StageChip';
import { NewTargetDialog } from '../../components/modals/NewTargetDialog';
import { Popover } from '../../components/menus/Popover';
import { FlowView } from '../../components/views/Flow';
import { EmptyState } from '../../components/EmptyState';
import type { Dir } from '../../lib/flow-layout';
import * as Ic from '../../components/shell/Icons';

type View = 'cards' | 'list' | 'board' | 'indent' | 'flow';
type Sort = 'manual' | 'due' | 'title' | 'progress';
type Group = 'none' | 'status' | 'owner';
interface Item { line: Line; s: TargetStats }

interface FI { id: string; kids: FI[]; item?: Item; deal?: Line }
const fid = (x: FI) => x.id;
const fkids = (x: FI) => x.kids;
const fdims = (d: number) => (d === 0 ? { w: 280, h: 96 } : { w: 240, h: 64 });
const fclass = (_x: FI, d: number) => (d === 0 ? 'fn-lv0' : 'fn-lv1');

const COLOR: Record<TargetStatus, string> = { achieved: 'var(--green-d)', on: 'var(--green-d)', risk: 'var(--amber-d)', none: 'var(--gray-d)' };

export function Targets() {
  const t = useT();
  const lines = useData(s => s.lines);
  const schema = useData(s => s.schema);
  const members = useData(s => s.members);
  const openDetail = useUI(s => s.openDetail);
  const sym = t('fmt.currency');

  const [view, setView] = useState<View>('cards');
  const [range, setRange] = useState<Range>('all');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [q, setQ] = useState('');
  const [statuses, setStatuses] = useState<TargetStatus[]>([]);
  const [owner, setOwner] = useState('');
  const [sort, setSort] = useState<Sort>('manual');
  const [group, setGroup] = useState<Group>('none');
  const [showDone, setShowDone] = useState(true);
  const [creating, setCreating] = useState(false);
  const [flowDir, setFlowDir] = useState<Dir>('lr');
  const [fcol, setFcol] = useState<Record<string, boolean>>({});

  const statusLabel: Record<TargetStatus, string> = { achieved: t('tg.achieved'), on: t('tg.stat.on'), risk: t('tg.stat.risk'), none: t('tg.stat.none') };

  const all: Item[] = useMemo(() => lines.filter(l => !l.deletedAt && l.type === 'target').sort((a, b) => a.order - b.order)
    .map(line => ({ line, s: targetStats(line, lines, schema) })), [lines, schema]);

  const items = useMemo(() => {
    const b = rangeBounds(range, custom);
    const cmp: Record<Sort, (x: Item, y: Item) => number> = {
      manual: (x, y) => x.line.order - y.line.order,
      title: (x, y) => x.line.title.localeCompare(y.line.title),
      due: (x, y) => String(x.line.fields.due ?? '9999').localeCompare(String(y.line.fields.due ?? '9999')),
      progress: (x, y) => y.s.pct - x.s.pct,
    };
    return all.filter(({ line, s }) => {
      const due = line.fields.due ? +new Date(String(line.fields.due)) : null;
      return (!b || (due !== null && due >= b[0] && due < b[1])) &&
        (!q || line.title.toLowerCase().includes(q.toLowerCase())) &&
        (!statuses.length || statuses.includes(s.status)) && (!owner || line.fields.owner === owner) &&
        (showDone || s.status !== 'achieved');
    }).sort(cmp[sort]);
  }, [all, range, custom, q, statuses, owner, sort, showDone]);

  // ---- stat cards (computed over what is currently shown)
  const count = (st: TargetStatus[]) => items.filter(i => st.includes(i.s.status)).length;
  const linkedAll = items.flatMap(i => i.s.linked);
  const wonLinked = linkedAll.filter(l => schema.pipelines.find(p => p.key === l.pipelineKey)?.stages.find(x => x.key === l.stageKey)?.kind === 'won').length;
  const wonPct = linkedAll.length ? Math.round((wonLinked / linkedAll.length) * 100) : 0;
  const valueTargets = items.filter(i => i.line.fields.goalMetric !== 'count');
  const tv = valueTargets.reduce((a, i) => a + i.s.amount, 0);
  const won = valueTargets.reduce((a, i) => a + i.s.achieved, 0);
  const fc = valueTargets.reduce((a, i) => a + i.s.forecast, 0);

  const progressText = (i: Item) => i.line.fields.goalMetric === 'count'
    ? `${i.s.achieved} / ${i.s.amount || '–'}` : `${money(i.s.achieved, sym)} / ${i.s.amount ? money(i.s.amount, sym) : '–'}`;
  const bar = (i: Item) => <div className="bar" aria-label={`${Math.round(i.s.pct * 100)}%`}><i style={{ width: `${Math.min(100, i.s.pct * 100)}%`, background: COLOR[i.s.status] }} /></div>;
  const chip = (st: TargetStatus) => <span className="chip"><span className="dot" style={{ background: COLOR[st] }} />{statusLabel[st]}</span>;
  const ownerOf = (l: Line) => l.fields.owner ? <span className="who-chip"><Avatar id={String(l.fields.owner)} /><span>{members.find(m => m.id === l.fields.owner)?.name}</span></span> : null;

  const Card = ({ i }: { i: Item }) => (
    <div className="tcard">
      <button className="card-title" onClick={() => openDetail(i.line.id)}>{i.line.title}</button>
      <div className="tcard-m">{chip(i.s.status)}{i.line.fields.due ? <span className="chip num">{shortDate(String(i.line.fields.due))}</span> : null}{ownerOf(i.line)}</div>
      {bar(i)}
      <div className="tcard-f mono"><span>{progressText(i)}</span><span>{t('tg.linked', { n: String(i.s.linked.length) })}</span></div>
    </div>
  );

  const groups: { label: string; items: Item[] }[] = group === 'none' ? [{ label: '', items }]
    : group === 'status' ? (['on', 'risk', 'none', 'achieved'] as TargetStatus[]).map(s => ({ label: statusLabel[s], items: items.filter(i => i.s.status === s) })).filter(g => g.items.length)
      : [...members.map(m => ({ label: m.name, items: items.filter(i => i.line.fields.owner === m.id) })), { label: '–', items: items.filter(i => !i.line.fields.owner) }].filter(g => g.items.length);

  const views: [View, string][] = [['cards', t('tg.cards')], ['list', t('tg.list')], ['board', t('tg.board')], ['indent', t('tg.indent')], ['flow', t('tg.flow')]];
  const chips: [Range, string, string?][] = [['all', t('tg.t.all')], ['month', t('tg.t.month')], ['quarter', t('tg.t.quarter'), quarterLabel(0)],
    ['next', t('tg.t.next'), quarterLabel(1)], ['year', t('tg.t.year')], ['custom', t('tg.t.custom')]];

  return (
    <div className="targets">
      <div className="tg-head">
        <div><h1 className="page-h">{t('tg.title')}</h1><p className="muted">{t('tg.subtitle')}</p></div>
        <button className="topcreate" onClick={() => setCreating(true)}><Ic.Plus size={14} />{t('tg.new')}</button>
      </div>

      <div className="stats">
        <div className="strip-card"><div className="strip-big">{items.length}</div><div className="cap">{t('tg.stat.total')}</div></div>
        <div className="strip-card"><div className="strip-big">{count(['on', 'achieved'])}</div><div className="cap"><span className="dot" style={{ background: COLOR.on }} /> {t('tg.stat.on')}</div></div>
        <div className="strip-card"><div className="strip-big">{count(['risk'])}</div><div className="cap"><span className="dot" style={{ background: COLOR.risk }} /> {t('tg.stat.risk')}</div></div>
        <div className="strip-card"><div className="strip-big">{count(['none'])}</div><div className="cap"><span className="dot" style={{ background: COLOR.none }} /> {t('tg.stat.none')}</div></div>
        <div className="strip-card"><div className="strip-big">{wonPct}%</div><div className="cap">{t('tg.stat.won')}</div><div className="bar thin"><i style={{ width: `${wonPct}%`, background: 'var(--green-d)' }} /></div></div>
      </div>
      <div className="stats four">
        {[[t('tg.fc.target'), money(tv, sym)], [t('tg.fc.won'), money(won, sym)], [t('tg.fc.forecast'), money(fc, sym)], [t('tg.fc.proj'), tv ? `${Math.round(((won + fc) / tv) * 100)}%` : '–']]
          .map(([l, v]) => <div className="strip-card" key={l}><div className="strip-big mono">{v}</div><div className="cap">{l}</div></div>)}
      </div>

      <div className="tchips" role="group">
        {chips.map(([k, l, sub]) => <button key={k} className={'tchip' + (range === k ? ' on' : '')} aria-pressed={range === k} onClick={() => setRange(k)}>{l}{sub && <span className="mono">{sub}</span>}</button>)}
        {range === 'custom' && <><input type="date" className="fe-input narrow" aria-label="From" value={custom.from} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} />
          <input type="date" className="fe-input narrow" aria-label="To" value={custom.to} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} /></>}
      </div>

      <div className="act-tools">
        <label className="tbx search small-search"><Ic.Search /><input placeholder={t('tg.search')} aria-label={t('tg.search')} value={q} onChange={e => setQ(e.target.value)} /></label>
        <Popover trigger={(tg, o) => <button className={'tbx' + (statuses.length || owner ? ' active' : '')} onClick={tg} aria-expanded={o}><Ic.Funnel size={14} />{t('tg.filters')}{statuses.length + (owner ? 1 : 0) > 0 && ` ${statuses.length + (owner ? 1 : 0)}`}</button>}>
          {() => (<>
            <div className="cap">{t('menu.stage')}</div>
            {(['on', 'risk', 'none', 'achieved'] as TargetStatus[]).map(s => (
              <button key={s} role="menuitemcheckbox" aria-checked={statuses.includes(s)} className="menu-item" onClick={() => setStatuses(x => x.includes(s) ? x.filter(y => y !== s) : [...x, s])}>
                <span className="dot" style={{ background: COLOR[s] }} />{statusLabel[s]}{statuses.includes(s) && <span className="right"><Ic.Check size={14} /></span>}</button>))}
            <div className="cap">{schema.fields.find(f => f.key === 'owner')?.label}</div>
            {members.map(m => <button key={m.id} className="menu-item" onClick={() => setOwner(owner === m.id ? '' : m.id)}><Avatar id={m.id} size={18} />{m.name}{owner === m.id && <span className="right"><Ic.Check size={14} /></span>}</button>)}
            <button className="menu-item link" onClick={() => { setStatuses([]); setOwner(''); }}>{t('menu.clearFilters')}</button>
          </>)}
        </Popover>
        <Popover trigger={(tg, o) => <button className="tbx" onClick={tg} aria-expanded={o}><span className="k">{t('tg.sort')}:</span> {({ manual: t('tg.manual'), due: t('tg.byDue'), title: t('tg.byTitle'), progress: t('tg.byProgress') })[sort]} <Ic.Caret size={12} /></button>}>
          {close => (['manual', 'due', 'title', 'progress'] as Sort[]).map(s => <button key={s} className="menu-item" onClick={() => { setSort(s); close(); }}>{({ manual: t('tg.manual'), due: t('tg.byDue'), title: t('tg.byTitle'), progress: t('tg.byProgress') })[s]}{sort === s && <span className="right"><Ic.Check size={14} /></span>}</button>)}
        </Popover>
        <Popover trigger={(tg, o) => <button className="tbx" onClick={tg} aria-expanded={o}><span className="k">{t('tg.group')}:</span> {({ none: t('tg.none2'), status: t('menu.stage'), owner: schema.fields.find(f => f.key === 'owner')?.label })[group]} <Ic.Caret size={12} /></button>}>
          {close => (['none', 'status', 'owner'] as Group[]).map(g => <button key={g} className="menu-item" onClick={() => { setGroup(g); close(); }}>{({ none: t('tg.none2'), status: t('menu.stage'), owner: schema.fields.find(f => f.key === 'owner')?.label })[g]}{group === g && <span className="right"><Ic.Check size={14} /></span>}</button>)}
        </Popover>
        <label className="tbx"><input type="checkbox" checked={showDone} onChange={e => setShowDone(e.target.checked)} />{t('tg.done')}</label>
        <div className="seg" role="group">{views.map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}</div>
      </div>

      {all.length === 0 ? (
        <div className="empty"><span className="empty-ic"><Ic.Target size={28} /></span><p>{t('tg.empty')}</p>
          <button className="topcreate" onClick={() => setCreating(true)}><Ic.Plus size={14} />{t('tg.new')}</button></div>
      ) : view === 'cards' ? groups.map(g => (
        <section key={g.label}>{g.label && <h3 className="grp-h">{g.label} <span className="count">{g.items.length}</span></h3>}<div className="cardgrid">{g.items.map(i => <Card key={i.line.id} i={i} />)}</div></section>
      )) : view === 'list' ? groups.map(g => (
        <section key={g.label}>{g.label && <h3 className="grp-h">{g.label} <span className="count">{g.items.length}</span></h3>}
          <div className="list">{g.items.map(i => (
            <div className="lrow" key={i.line.id}><div className="lmain"><button className="ltitle" onClick={() => openDetail(i.line.id)}>{i.line.title}</button><div className="lcrumb mono">{progressText(i)}</div></div>
              <div className="tl-bar">{bar(i)}</div><div className="ol-chips">{chip(i.s.status)}{ownerOf(i.line)}{i.line.fields.due ? <span className="chip num">{shortDate(String(i.line.fields.due))}</span> : null}</div></div>))}</div></section>
      )) : view === 'board' ? (
        <div className="board">{(['none', 'on', 'risk', 'achieved'] as TargetStatus[]).map(s => {
          const col = items.filter(i => i.s.status === s);
          return <section className="col" key={s}><header className="col-h">{chip(s)}<span className="col-meta mono"><span>{col.length}</span></span></header><div className="col-body">{col.map(i => <Card key={i.line.id} i={i} />)}</div></section>;
        })}</div>
      ) : view === 'indent' ? items.map(i => (
        <section className="tg-ind" key={i.line.id}>
          <div className="tg-ind-h"><button className="ltitle" onClick={() => openDetail(i.line.id)}>{i.line.title}</button>{chip(i.s.status)}<span className="mono muted small">{progressText(i)}</span></div>
          <div className="ol-kids">{i.s.linked.map(d => <div className="ol-row lv1" key={d.id}><span className="ol-bullet"><span className="pip" /></span>
            <button className="ltitle" onClick={() => openDetail(d.id)}>{d.title || 'Untitled'}</button><span className="ol-chips"><StageChip line={d} editable={false} /><FieldValue field={schema.fields.find(f => f.key === schema.metrics.value)!} line={d} /></span></div>)}
            {i.s.linked.length === 0 && <p className="muted small pad">{t('tg.none')}</p>}</div>
        </section>
      )) : (
        <FlowView<FI> groups={[{ key: 'targets', roots: items.map(i => ({ id: i.line.id, item: i, kids: i.s.linked.map(d => ({ id: d.id, deal: d, kids: [] })) })) }]}
          id={fid} kids={fkids} dims={fdims} nodeClass={fclass} collapsed={fcol} toggle={(i, c) => setFcol(x => ({ ...x, [i]: c }))} dir={flowDir} setDir={setFlowDir}
          renderNode={x => x.item ? (
            <><span className="fring" style={{ borderColor: COLOR[x.item.s.status] }} /><button className="ftitle" onClick={() => openDetail(x.item!.line.id)}>{x.item.line.title}</button>
              <div className="fchips">{chip(x.item.s.status)}<span className="mono small muted">{progressText(x.item)}</span></div></>
          ) : (
            <><button className="ftitle" onClick={() => openDetail(x.deal!.id)}>{x.deal!.title || 'Untitled'}</button><div className="fchips"><StageChip line={x.deal!} editable={false} /></div></>
          )} />
      )}
      {all.length > 0 && items.length === 0 && (
        <EmptyState title={t('state.noMatch')}><button className="tbx" onClick={() => { setQ(''); setStatuses([]); setOwner(''); setRange('all'); setShowDone(true); }}>{t('state.clear')}</button></EmptyState>
      )}
      {creating && <NewTargetDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
