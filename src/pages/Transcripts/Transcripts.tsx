import { monthOf } from '../../lib/month';
import { useEffect, useMemo, useState } from 'react';
import { useData } from '../../data/store';
import type { Transcript } from '../../data/types';
import { useUI } from '../../store/ui';
import { firefliesStatus, FirefliesListItem, FirefliesStatus, fromFireflies, getFireflies, listFireflies } from '../../lib/intake/fireflies';
import { importAllFireflies, importFireflies, Progress, readTranscripts } from '../../lib/intake/process';
import { useT } from '../../lib/t';
import { ReadBar } from '../../components/ReadBar';
import { GroupBy, groupOf, inRange, SortBy, sortRows } from '../../lib/transcript-view';
import { Dialog } from '../../components/modals/Dialog';
import * as Ic from '../../components/shell/Icons';

type Filter = 'all' | 'new' | 'wait' | 'in' | 'up' | 'ex';
interface Row { key: string; source: 'fireflies' | 'upload'; ffId?: string; title: string; date: string; minutes?: number; people: string[]; t?: Transcript }

const when = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? '—' : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
const iso = (v: number | string | undefined) => { const d = v ? new Date(v) : null; return d && !isNaN(+d) ? d.toISOString() : ''; };
const PAGE = 50;

/** One call's text, speaker by speaker. A call not imported yet is fetched from Fireflies just for viewing. */
function Viewer({ row, onClose }: { row: Row; onClose: () => void }) {
  const t = useT();
  const [text, setText] = useState(row.t?.text ?? '');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (row.t || !row.ffId) return;
    getFireflies(row.ffId).then(r => setText(fromFireflies(r).text)).catch(e => setErr(e instanceof Error ? e.message : 'Could not load the call.'));
  }, [row]);
  const lines = text.split('\n').filter(Boolean).map(l => { const m = /^([^:\n]{1,60}):\s(.*)$/.exec(l); return m ? { who: m[1], said: m[2] } : { who: '', said: l }; });
  return (
    <Dialog caption={row.source === 'fireflies' ? t('ik.fireflies').toUpperCase() : t('ik.upload').toUpperCase()} title={row.title} onClose={onClose} width={760}>
      <p className="muted small">{when(row.date)}{row.minutes ? ' · ' + t('tx.min', { n: String(Math.round(row.minutes)) }) : ''}{row.people.length ? ' · ' + row.people.join(', ') : ''}</p>
      {err ? <p className="notice">{err}</p> : !text && row.ffId && !row.t ? <p className="muted small">{t('tx.loading')}</p> : !lines.length ? <p className="muted small">{t('tx.noText')}</p> : (
        <div className="tr-text">{lines.map((l, i) => (
          <p key={i} className={l.who && lines[i - 1]?.who === l.who ? 'cont' : ''}>{l.who && lines[i - 1]?.who !== l.who && <b>{l.who}</b>}{l.said}</p>))}</div>
      )}
    </Dialog>
  );
}

export function Transcripts() {
  const t = useT();
  const transcripts = useData(s => s.transcripts), runs = useData(s => s.runs), lines = useData(s => s.lines);
  const intake = useData(s => s.intake), setIntake = useData(s => s.setIntake);
  const { setPage, openDetail } = useUI.getState();
  const [ff, setFf] = useState<FirefliesStatus | null>(null);
  const [items, setItems] = useState<FirefliesListItem[]>([]);
  const [loading, setLoading] = useState(false), [end, setEnd] = useState(false), [err, setErr] = useState('');
  const [q, setQ] = useState(''), [filter, setFilter] = useState<Filter>('all');
  const [picked, setPicked] = useState<Set<string>>(new Set());          // row keys
  const [work, setWork] = useState<{ kind: 'import' | 'read'; p: Progress } | null>(null), [msg, setMsg] = useState('');
  const [view, setView] = useState<Row | null>(null);
  // how the list is arranged: by month (default), day, company or status; sorted; within a date range
  const [groupBy, setGroupBy] = useState<GroupBy>('month'), [sortBy, setSortBy] = useState<SortBy>('new');
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [folded, setFolded] = useState<Set<string>>(new Set());

  const load = async (from: number) => {
    setLoading(true); setErr('');
    try { const page = await listFireflies(from, PAGE); setItems(x => (from ? [...x, ...page.filter(p => !x.some(y => y.id === p.id))] : page)); setEnd(page.length < PAGE); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not list Fireflies calls.'); }
    setLoading(false);
  };
  useEffect(() => { void firefliesStatus().then(s => { setFf(s); if (s.configured) void load(0); }); }, []);

  // Fireflies' library joined with what is already in the dashboard; uploads and older imports come from the dashboard alone
  const month = useUI(s => s.month);   // the month strip above every page
  const rows = useMemo<Row[]>(() => {
    const byExt = new Map(transcripts.filter(x => x.source === 'fireflies').map(x => [x.externalId!, x]));
    const out: Row[] = items.map(it => ({ key: 'ff:' + it.id, source: 'fireflies', ffId: it.id, title: it.title || 'Untitled call', date: iso(it.date), minutes: it.duration, people: it.participants ?? [], t: byExt.get(it.id) }));
    for (const x of transcripts) if (!(x.source === 'fireflies' && items.some(it => it.id === x.externalId)))
      out.push({ key: 't:' + x.id, source: x.source, ffId: x.source === 'fireflies' ? x.externalId : undefined, title: x.title, date: x.date, people: x.participants, t: x });
    return out.filter(r => !month || monthOf(r.date) === month).sort((a, b) => b.date.localeCompare(a.date));
  }, [items, transcripts, month]);

  // examples only show on their own tab
  const shown = sortRows(rows, sortBy).filter(r => inRange(r.date, from, to) && (filter === 'ex' ? !!r.t?.example : !r.t?.example) && (filter === 'all' || filter === 'ex' || (filter === 'new' ? !r.t : filter === 'wait' ? !!r.t && (r.t.status === 'new' || r.t.status === 'error') : filter === 'in' ? !!r.t : r.source === 'upload'))
    && (!q.trim() || (r.title + ' ' + r.people.join(' ')).toLowerCase().includes(q.trim().toLowerCase())));
  const statusLabel = (st?: string) => (!st ? t('tx.notImported') : st === 'new' ? t('tx.s.waiting') : t(('ik.s.' + st) as 'ik.s.new'));
  // groups in order: dates newest first (or oldest first when sorting oldest), other groupings A–Z
  const groups = (() => {
    if (groupBy === 'none') return [{ key: '', label: '', rows: shown }];
    const m = new Map<string, { key: string; label: string; rows: Row[] }>();
    for (const r of shown) {
      const g = groupOf({ ...r, status: r.t?.status ?? 'not' }, groupBy);
      const label = groupBy === 'status' ? statusLabel(r.t?.status) : groupBy === 'source' ? (r.source === 'fireflies' ? t('ik.fireflies') : t('ik.upload')) : g.label;
      if (!m.has(g.key)) m.set(g.key, { key: g.key, label, rows: [] });
      m.get(g.key)!.rows.push(r);
    }
    const list = [...m.values()];
    const dated = groupBy === 'month' || groupBy === 'day';
    return list.sort((a, b) => (dated ? (sortBy === 'old' ? a.key.localeCompare(b.key) : b.key.localeCompare(a.key)) : a.label.localeCompare(b.label)));
  })();
  const fold = (k: string) => setFolded(f => { const n = new Set(f); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const dealOf = (x?: Transcript) => { const r = x && runs.find(r => r.transcriptId === x.id && r.lineId && r.status !== 'undone'); return r ? lines.find(l => l.id === r.lineId && !l.deletedAt) : undefined; };
  const waiting = transcripts.filter(x => !x.example && (x.status === 'new' || x.status === 'error') && (!month || monthOf(x.date) === month));
  const sel = rows.filter(r => picked.has(r.key));
  const selImport = sel.filter(r => !r.t && r.ffId).map(r => r.ffId!), selRead = sel.filter(r => r.t && r.t.status !== 'processing').map(r => r.t!.id);
  const busy = !!work;
  const reading = transcripts.find(x => x.status === 'processing')?.id;

  const run = async (kind: 'import' | 'read', job: (onProgress: (p: Progress) => void) => Promise<string>) => {
    setMsg(''); setWork({ kind, p: { done: 0, total: 0 } });
    try { setMsg(await job(p => setWork({ kind, p }))); setPicked(new Set()); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Something went wrong.'); }
    setWork(null);
  };
  const doImport = (ids: string[]) => run('import', async onProgress => t('tx.imported', { n: String(await importFireflies(ids, { onProgress })) }));
  const doImportAll = () => { if (confirm(t('tx.importAllQ'))) void run('import', async onProgress => { const n = await importAllFireflies({ onProgress }); void load(0); return t('tx.imported', { n: String(n) }); }); };
  const doRead = (ids: string[]) => run('read', async onProgress => { await readTranscripts(ids, onProgress); return t('tx.readDone', { n: String(ids.length) }); });

  const toggle = (key: string) => setPicked(p => { const n = new Set(p); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const live = rows.filter(r => !r.t?.example);
  const counts: Record<Filter, number> = { all: live.length, new: live.filter(r => !r.t).length, wait: live.filter(r => r.t && (r.t.status === 'new' || r.t.status === 'error')).length, in: live.filter(r => r.t).length, up: live.filter(r => r.source === 'upload').length, ex: rows.filter(r => r.t?.example).length };
  const selIn = sel.filter(r => r.t).map(r => r.t!.id);
  const markExample = (ids: string[], on: boolean) => { const n = useData.getState().setExample(ids, on); setPicked(new Set()); setMsg(t(on ? 'tx.exampled' : 'tx.restored', { n: String(ids.length), d: String(n) })); };

  return (
    <div className="trpage">
      <div className="tg-head"><div><h1 className="page-h">{t('tx.title')}</h1><p className="muted">{t('tx.subtitle')}</p></div>
        {ff?.configured && <span className="small"><span className="dot inline" style={{ background: 'var(--green-d)' }} /> {ff.account ? t('ik.ff.as', { name: ff.account }) : t('ik.ff.ok')}</span>}</div>

      {ff && !ff.reachable && <p className="notice">{t('tx.down')}</p>}
      {ff?.reachable && !ff.configured && <div className="tr-connect"><span>{t('tx.connect')}</span><button className="topcreate" onClick={() => setPage('intake')}>{t('tx.connectBtn')}</button></div>}

      {/* the two steps, separately: bring calls in, then read them with the agent */}
      <div className="tr-steps">
        <section className="tr-step">
          <span className="cap">{t('tx.step1')}</span>
          <div className="frow-main">
            <button className="topcreate" disabled={busy || !ff?.configured} onClick={doImportAll}>{t('tx.importAll')}</button>
          </div>
          <label className="check small"><input type="checkbox" checked={!!intake.autoImport} disabled={!ff?.configured} onChange={e => setIntake({ autoImport: e.target.checked })} />{t('tx.autoImport')}</label>
        </section>
        <section className="tr-step">
          <span className="cap">{t('tx.step2')}</span>
          <div className="frow-main">
            <button className="topcreate" disabled={busy || !waiting.length} onClick={() => void doRead(waiting.map(x => x.id))}>{t('tx.readAll', { n: String(waiting.length) })}</button>
          </div>
          <label className="check small"><input type="checkbox" checked={intake.autoRun} onChange={e => setIntake({ autoRun: e.target.checked })} />{t('tx.autoRead')}</label>
        </section>
      </div>

      {work && (
        <div className="tr-progress" role="status">
          <span>{t(work.kind === 'import' ? 'tx.importing' : 'tx.reading', { done: String(work.p.done), total: String(work.p.total || '…') })}{work.p.title ? ` · ${work.p.title}` : ''}</span>
          {work.kind === 'read' && reading && <ReadBar id={reading} />}
          <div className="bar thin"><i style={{ width: work.p.total ? `${(work.p.done / work.p.total) * 100}%` : '6%', background: 'var(--thread)' }} /></div>
        </div>
      )}
      {msg && <p className="notice" role="status">{msg}</p>}
      {err && <p className="notice">{err}</p>}

      <div className="tr-view">
        <label className="fi"><span>{t('tx.groupBy')}</span><select className="fe-input" value={groupBy} onChange={e => { setGroupBy(e.target.value as GroupBy); setFolded(new Set()); }}>
          {(['month', 'day', 'company', 'status', 'source', 'none'] as GroupBy[]).map(g => <option key={g} value={g}>{t(('tx.g.' + g) as 'tx.g.month')}</option>)}</select></label>
        <label className="fi"><span>{t('tx.sortBy')}</span><select className="fe-input" value={sortBy} onChange={e => setSortBy(e.target.value as SortBy)}>
          {(['new', 'old', 'name', 'long'] as SortBy[]).map(g => <option key={g} value={g}>{t(('tx.s.' + g) as 'tx.s.new')}</option>)}</select></label>
        <label className="fi"><span>{t('tx.from')}</span><input type="date" className="fe-input" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></label>
        <label className="fi"><span>{t('tx.to')}</span><input type="date" className="fe-input" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label>
        {(from || to) && <button className="linkbtn small" onClick={() => { setFrom(''); setTo(''); }}>{t('tx.clearDates')}</button>}
        {groupBy !== 'none' && groups.length > 1 && <button className="linkbtn small" onClick={() => setFolded(folded.size ? new Set() : new Set(groups.map(g => g.key)))}>{t(folded.size ? 'tx.expandAll' : 'tx.collapseAll')}</button>}
      </div>
      <div className="tr-bar">
        <label className="tr-search"><Ic.Search size={14} /><input className="fe-input" placeholder={t('tx.search')} aria-label={t('tx.search')} value={q} onChange={e => setQ(e.target.value)} /></label>
        <div className="tabs" role="tablist">{(['all', 'new', 'wait', 'in', 'up', 'ex'] as Filter[]).filter(f => f !== 'ex' || counts.ex > 0).map(f => (
          <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{t(('tx.f.' + f) as 'tx.f.all')} <span className="count mono">{counts[f]}</span></button>))}</div>
        {selImport.length > 0 && <button className="tbx" disabled={busy} onClick={() => void doImport(selImport)}>{t('tx.importN', { n: String(selImport.length) })}</button>}
        {selRead.length > 0 && <button className="topcreate" disabled={busy} onClick={() => void doRead(selRead)}>{t('tx.readN', { n: String(selRead.length) })}</button>}
        {selIn.length > 0 && filter !== 'ex' && <button className="tbx" disabled={busy} onClick={() => { if (confirm(t('tx.exampleQ', { n: String(selIn.length) }))) markExample(selIn, true); }}>{t('tx.markExample', { n: String(selIn.length) })}</button>}
        {selIn.length > 0 && filter === 'ex' && <button className="tbx" disabled={busy} onClick={() => markExample(selIn, false)}>{t('tx.unExample', { n: String(selIn.length) })}</button>}
      </div>

      <div className="in-tablewrap">
        <table className="in-table tr-table">
          <thead><tr>
            <th className="tr-pick"><input type="checkbox" aria-label={t('tx.selectAll')} checked={shown.length > 0 && shown.every(r => picked.has(r.key))} onChange={e => setPicked(e.target.checked ? new Set([...picked, ...shown.map(r => r.key)]) : new Set())} /></th>
            <th>{t('tx.col.call')}</th><th>{t('tx.col.date')}</th><th>{t('tx.col.length')}</th><th>{t('tx.col.people')}</th><th>{t('tx.col.status')}</th><th />
          </tr></thead>
          <tbody>
            {groups.map(g => [
              groupBy !== 'none' && (
                <tr key={'g:' + g.key} className="tr-grp"><td colSpan={7}>
                  <button className="tr-grp-h" aria-expanded={!folded.has(g.key)} onClick={() => fold(g.key)}>
                    {folded.has(g.key) ? <Ic.Chevron size={12} /> : <Ic.Caret size={12} />}<b>{g.label}</b>
                    <span className="muted small">{t('tx.nCalls', { n: String(g.rows.length) })}{g.rows.some(r => r.minutes) ? ' · ' + t('tx.min', { n: String(Math.round(g.rows.reduce((a, r) => a + (r.minutes ?? 0), 0))) }) : ''}</span>
                  </button></td></tr>),
              ...(folded.has(g.key) ? [] : g.rows).map(r => {
              const deal = dealOf(r.t), st = r.t?.status;
              return (
                <tr key={r.key}>
                  <td className="tr-pick"><input type="checkbox" aria-label={r.title} checked={picked.has(r.key)} onChange={() => toggle(r.key)} /></td>
                  <td><button className="ltitle" onClick={() => setView(r)}>{r.title}</button><div><span className={'src ' + r.source}>{r.source === 'fireflies' ? t('ik.fireflies') : t('ik.upload')}</span></div></td>
                  <td className="mono small">{when(r.date)}</td>
                  <td className="mono small">{r.minutes ? t('tx.min', { n: String(Math.round(r.minutes)) }) : '—'}</td>
                  <td className="small" title={r.people.join(', ')}>{r.people.length ? r.people.length : '—'}</td>
                  <td>{st === 'processing' ? <ReadBar id={r.t!.id} compact /> : r.t
                    ? <><span className={'chip st-' + st}>{t(st === 'new' ? 'tx.s.waiting' : (('ik.s.' + st) as 'ik.s.new'))}</span>
                      {st === 'error' && r.t.error && <div className="small bad" title={r.t.error}>{r.t.error.slice(0, 60)}</div>}
                      {deal && <div className="small"><button className="linkbtn" onClick={() => openDetail(deal.id)}>{t('tx.deal')}: {deal.title}</button></div>}</>
                    : <span className="chip">{t('tx.notImported')}</span>}</td>
                  <td className="tr-act">
                    {!r.t && r.ffId && <button className="tbx" disabled={busy} onClick={() => void doImport([r.ffId!])}>{t('tx.import')}</button>}
                    {r.t && (st === 'new' || st === 'error') && <button className="topcreate" disabled={busy} onClick={() => void doRead([r.t!.id])}>{t('tx.read')}</button>}
                    {st === 'processing' && <button className="tbx" disabled>{t('ik.s.processing')}</button>}
                    {st === 'done' && <><button className="tbx" disabled={busy} onClick={() => void doRead([r.t!.id])}>{t('ik.rerun')}</button> <button className="tbx" onClick={() => setPage('intake')}>{t('tx.open')}</button></>}
                  </td>
                </tr>
              );
            })])}
            {shown.length === 0 && !loading && <tr><td colSpan={7} className="muted small">{t('tx.none')}</td></tr>}
          </tbody>
        </table>
      </div>
      {ff?.configured && <div className="tr-more">{loading ? <span className="muted small">{t('tx.loading')}</span> : end ? <span className="muted small">{t('tx.end')}</span>
        : <button className="tbx" onClick={() => void load(items.length)}>{t('tx.more')}</button>}</div>}
      {view && <Viewer row={view} onClose={() => setView(null)} />}
    </div>
  );
}
