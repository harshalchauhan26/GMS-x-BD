import { monthOf } from '../../lib/month';
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useData } from '../../data/store';
import type { AgentRule, Change, Op, Pending, Run, Transcript } from '../../data/types';
import { useUI } from '../../store/ui';
import { connectFireflies, disconnectFireflies, firefliesStatus, FirefliesStatus } from '../../lib/intake/fireflies';
import { fingerprint, parseUpload } from '../../lib/intake/parse';
import { MAX_UPLOAD_BYTES, pdfToText } from '../../lib/intake/pdf';
import { agentStatus, AgentStatus, connectAgentKey, Provider, removeAgentKey, setAgentFallback, setAgentProvider } from '../../lib/intake/agent';
import { ingest, processTranscript, rerun, resolveAll, resolvePending, syncFireflies, undoRun } from '../../lib/intake/process';
import { usePerms } from '../../lib/me';
import { addField, updateField } from '../../lib/schema-edit';
import type { AppSchema, FieldDef, FieldType, Option } from '../../config/schema';
import { useT } from '../../lib/t';
import { ReadBar } from '../../components/ReadBar';
import * as Ic from '../../components/shell/Icons';

type Tab = 'transcripts' | 'sources' | 'questions' | 'rules';
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function useStatus() {
  const [s, setS] = useState<FirefliesStatus | null>(null);
  const [agent, setAgent] = useState<AgentStatus | null>(null);
  const refresh = () => { void firefliesStatus().then(setS); void agentStatus().then(setAgent); };
  useEffect(refresh, []);
  return [s, refresh, agent] as const;
}

// ------------------------------------------------------------------ what the agent did
function useDescribe() {
  const t = useT();
  const schema = useData(s => s.schema);
  const members = useData(s => s.members);
  return (op: Op) => {
    if (op.kind === 'setStage') return t('ik.op.setStage', { stage: schema.pipelines.flatMap(p => p.stages).find(s => s.key === op.stageKey)?.label ?? op.stageKey });
    if (op.kind === 'setField') {
      const f = schema.fields.find(x => x.key === op.key);
      const show = (v: unknown) => (Array.isArray(v) ? v : [v]).map(x => f?.options?.find(o => o.value === x)?.label ?? String(x)).join(', ');
      return `${t('ik.op.setField', { field: f?.label ?? op.key })}: ${show(op.value)}`;
    }
    if (op.kind === 'addAction') {
      const who = op.waitingOn ? ` · ${t('ik.waitingClient')}` : op.ownerId ? ` · ${members.find(m => m.id === op.ownerId)?.name ?? ''}` : '';
      return `${t('ik.op.addAction')}: ${op.title}${op.due ? ` · ${op.due}` : ''}${who}`;
    }
    if (op.kind === 'createDeal') return `${t('ik.op.createDeal')}: ${op.title}${op.actions?.length ? ` (+${op.actions.length})` : ''}`;
    return `${t('ik.op.addComment')}: ${op.body.split('\n')[0]}`;
  };
}

function ChangeRow({ c }: { c: Change }) {
  const describe = useDescribe();
  const op = c.op, rule = useData(s => s.rules.find(r => r.id === op.rule)?.name ?? op.rule);
  return (
    <li className="chg"><b>{describe(op)}</b>
      {op.evidence && <blockquote>“{op.evidence}”</blockquote>}
      <span className="muted small">{rule}</span></li>
  );
}

/** What a new deal will be created with, so the person approving it can check every extracted value first. */
function NewDealFields({ fields, heldBack = [] }: { fields: Record<string, unknown>; heldBack?: { key: string; value: unknown; evidence: string; by: string }[] }) {
  const t = useT();
  const schema = useData(s => s.schema);
  const rows = schema.fields.filter(f => fields[f.key] !== undefined);
  const show = (k: string, v: unknown) => { const f = schema.fields.find(x => x.key === k); return (Array.isArray(v) ? v : [v]).map(x => f?.options?.find(o => o.value === x)?.label ?? (typeof x === 'number' && f?.type === 'currency' ? x.toLocaleString('en-IN') : String(x))).join(', '); };
  return <>
    {rows.length > 0 && <dl className="nd-fields">{rows.map(f => <div key={f.key}><dt>{f.label}</dt><dd>{show(f.key, fields[f.key])}</dd></div>)}</dl>}
    {heldBack.length > 0 && <div className="nd-held"><span className="cap">{t('ik.heldBack')}</span>
      <ul className="plain">{heldBack.map(h => <li key={h.key}><b>{schema.fields.find(f => f.key === h.key)?.label ?? h.key}: {show(h.key, h.value)}</b> <span className="muted">· {t('ik.saidBy', { name: h.by })}: “{h.evidence}”</span></li>)}</ul></div>}
  </>;
}

function PendingRow({ runId, index, p }: { runId: string; index: number; p: Pending }) {
  const t = useT();
  const describe = useDescribe();
  return (
    <li className={'chg pend ' + p.state}>
      <b>{describe(p.op)}</b>
      {p.op.kind === 'createDeal' && p.state === 'pending' && <NewDealFields fields={p.op.fields} heldBack={p.op.heldBack} />}
      {p.op.evidence && <blockquote>“{p.op.evidence}”</blockquote>}
      <span className="muted small">{p.reason}</span>
      <span className="frow-main">
        {p.state === 'pending'
          ? <><button className="topcreate" onClick={() => resolvePending(runId, index, true)}>{t('ik.approve')}</button>
            <button className="tbx" onClick={() => resolvePending(runId, index, false)}>{t('ik.reject')}</button></>
          : <span className="chip">{p.state === 'approved' ? t('ik.approved') : t('ik.rejected')}</span>}
      </span>
    </li>
  );
}

function RunBox({ run }: { run: Run }) {
  const t = useT();
  const deal = useData(s => s.lines.find(l => l.id === run.lineId));
  const openDetail = useUI(s => s.openDetail);
  const waiting = run.pending?.filter(p => p.state === 'pending').length ?? 0;
  return (
    <div className="runbox">
      <div className="runhead">
        {deal ? <button className="ltitle" onClick={() => openDetail(deal.id)}>{t('ik.matched')}: {deal.title}</button> : <b>{t('ik.noMatch')}</b>}
        <span className="muted small">{when(run.at)}</span>
        {waiting > 0 && <span className="chip st-new">{t('ik.needsReview', { n: String(waiting) })}</span>}
        {waiting > 1 && run.status !== 'undone' && <button className="tbx" onClick={() => { const r = resolveAll([run.id], true); if (r.left) useUI.getState().notify(t('ik.bulkLeft', { n: String(r.left) })); }}>{t('ik.approveAll', { n: String(waiting) })}</button>}
        {run.status === 'undone' && <span className="chip">{t('ik.undone')}</span>}
        {run.status === 'applied' && <button className="tbx" onClick={() => undoRun(run.id)}>{t('ik.undo')}</button>}
      </div>
      {run.changes.length === 0 && !run.pending?.length ? <p className="muted small">{t('ik.noChanges')}</p> : null}
      {run.changes.length > 0 && <ul className={'chglist' + (run.status === 'undone' ? ' off' : '')}>{run.changes.map((c, i) => <ChangeRow key={i} c={c} />)}</ul>}
      {run.pending && run.pending.length > 0 && <><span className="cap">{t('ik.review')}</span><ul className="chglist">{run.pending.map((p, i) => <PendingRow key={i} runId={run.id} index={i} p={p} />)}</ul></>}
      {run.insights && run.insights.unanswered.length > 0 && <details className="sset"><summary>{t('ik.unanswered', { n: String(run.insights.unanswered.length) })}</summary><ul className="plain">{run.insights.unanswered.map(q => <li key={q}>{q}</li>)}</ul></details>}
      {run.insights && run.insights.risks.length > 0 && <details className="sset"><summary>{t('ik.risks')}</summary><ul className="plain">{run.insights.risks.map(q => <li key={q}>{q}</li>)}</ul></details>}
      {run.note && <p className="muted small">{run.note}</p>}
    </div>
  );
}

/** Everything waiting for review on the calls shown here, approved or rejected in one click. */
function BulkReview({ transcripts }: { transcripts: Transcript[] }) {
  const t = useT();
  const runs = useData(s => s.runs);
  const [msg, setMsg] = useState('');
  const shown = new Set(transcripts.map(x => x.id));
  const open = runs.filter(r => shown.has(r.transcriptId) && r.status !== 'undone' && r.pending?.some(p => p.state === 'pending'));
  const n = open.reduce((a, r) => a + r.pending!.filter(p => p.state === 'pending').length, 0);
  if (!n) return msg ? <p className="notice ok" role="status">{msg}</p> : null;
  const go = (approve: boolean) => {
    if (!confirm(t(approve ? 'ik.approveAllQ' : 'ik.rejectAllQ', { n: String(n), c: String(open.length) }))) return;
    const r = resolveAll(open.map(x => x.id), approve);
    setMsg(t(approve ? 'ik.bulkApproved' : 'ik.bulkRejected', { n: String(r.done) }) + (r.left ? ' ' + t('ik.bulkLeft', { n: String(r.left) }) : ''));
  };
  return (
    <div className="notice in-review" role="region" aria-label={t('ik.review')}>
      <span>{t('ik.bulkWaiting', { n: String(n), c: String(open.length) })}</span>
      <button className="topcreate" onClick={() => go(true)}>{t('ik.approveAll', { n: String(n) })}</button>
      <button className="tbx" onClick={() => go(false)}>{t('ik.rejectAll')}</button>
      {msg && <span className="small"> {msg}</span>}
    </div>
  );
}

// ------------------------------------------------------------------ transcripts
function TranscriptCard({ tr }: { tr: Transcript }) {
  const t = useT();
  const runs = useData(s => s.runs.filter(r => r.transcriptId === tr.id));
  const removeTranscript = useData(s => s.removeTranscript);
  const [open, setOpen] = useState(false);
  const latest = runs[0];
  const applied = runs.filter(r => r.status === 'applied').reduce((a, r) => a + r.changes.length, 0);
  return (
    <article className="tcard2">
      <button className="tc-h" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <span className={'src ' + tr.source}>{tr.source === 'fireflies' ? t('ik.fireflies') : t('ik.upload')}</span>
        <b className="tc-t">{tr.title}</b>
        <span className="muted small mono">{when(tr.date)}</span>
        {tr.status === 'processing' ? <ReadBar id={tr.id} compact /> : <span className={'chip st-' + tr.status}>{t(('ik.s.' + tr.status) as 'ik.s.new')}</span>}
        {latest && <span className="muted small">{latest.lineId ? '' : t('ik.noMatch')}{latest.status === 'applied' ? t('ik.changes', { n: String(applied) }) : ''}</span>}
        <span className="right muted">{open ? <Ic.Caret size={12} /> : <Ic.Chevron size={12} />}</span>
      </button>
      {open && (
        <div className="tc-b">
          {tr.status === 'error' && <p className="notice">{tr.error}</p>}
          <div className="frow-main">
            {tr.status === 'new' && <button className="topcreate" onClick={() => void processTranscript(tr.id)}>{t('ik.read')}</button>}
            {(tr.status === 'done' || tr.status === 'error') && <button className="tbx" onClick={() => void rerun(tr.id)}>{t('ik.rerun')}</button>}
            <button className="tbx danger-btn" onClick={() => removeTranscript(tr.id)}>{t('ik.remove')}</button>
          </div>
          {runs.map(r => <RunBox key={r.id} run={r} />)}
          <details className="sset"><summary>{t('ik.transcript')}</summary><pre className="tx">{tr.text}</pre></details>
        </div>
      )}
    </article>
  );
}

// ------------------------------------------------------------------ sources
/**
 * Add, replace or remove an API key. The key only lives in this input until it is sent to the intake server, which checks it
 * with the provider and keeps it there; it is never shown again. A key added here wins over one in .env; removing it falls back.
 */
function KeyBox({ source, label, where, onSave, onRemove, removeQ }: {
  source: 'env' | 'app' | null | undefined; label: string; where: string;
  onSave: (key: string) => Promise<unknown>; onRemove: () => Promise<unknown>; removeQ: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(false), [v, setV] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const save = async () => {
    setBusy(true); setErr('');
    try { await onSave(v.trim()); setV(''); setOpen(false); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not save the key.'); }
    setBusy(false);
  };
  const remove = async () => { if (!confirm(removeQ)) return; setErr(''); try { await onRemove(); } catch (e) { setErr(e instanceof Error ? e.message : 'Could not remove the key.'); } };
  const showForm = !source || open;
  return (
    <div className="keybox">
      {source && <p className="muted small">{t(source === 'app' ? 'ik.key.fromApp' : 'ik.key.fromEnv')}</p>}
      {showForm ? (
        <form className="ff-connect" onSubmit={e => { e.preventDefault(); if (v.trim()) void save(); }}>
          <label className="fi"><span>{source ? t('ik.key.new', { label }) : label}</span>
            <input className="fe-input" type="password" autoComplete="off" spellCheck={false} placeholder="••••••••••••••••" value={v} onChange={e => setV(e.target.value)} autoFocus={open} /></label>
          <button className="topcreate" type="submit" disabled={!v.trim() || busy}>{busy ? t('ik.ff.checking') : source ? t('ik.key.save') : t('ik.ff.connect')}</button>
          <p className="muted small">{where}</p>
          {open && <button type="button" className="linkbtn small" onClick={() => { setOpen(false); setV(''); setErr(''); }}>{t('cr.cancel')}</button>}
        </form>
      ) : (
        <div className="frow-main">
          <button className="tbx" onClick={() => setOpen(true)}>{t('ik.key.replace')}</button>
          {source === 'app' && <button className="tbx danger-btn" onClick={() => void remove()}>{t('ik.key.remove')}</button>}
        </div>
      )}
      {err && <p className="notice">{err}</p>}
    </div>
  );
}

// the page owns the connection status, so the flow strip above updates the moment Fireflies is connected or disconnected
function Sources({ ff, refresh, agent }: { ff: FirefliesStatus | null; refresh: () => void; agent: AgentStatus | null }) {
  const t = useT();
  const intake = useData(s => s.intake);
  const setIntake = useData(s => s.setIntake);
  const setPage = useUI(s => s.setPage);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const sync = async () => {
    setBusy(true); setMsg('');
    try { const n = await syncFireflies(); setMsg(t('ik.synced', { n: String(n) })); } catch (e) { setMsg(e instanceof Error ? e.message : 'Sync failed.'); }
    setBusy(false); refresh();
  };
  const upload = async (files: FileList | File[]) => {
    const problems: string[] = []; let added = 0, seen = 0;
    for (const f of Array.from(files)) {
      try {
        if (f.size > MAX_UPLOAD_BYTES) throw new Error('larger than 30 MB, not read');
        const raw = /\.pdf$/i.test(f.name) ? await pdfToText(f) : await f.text();
        const parsed = parseUpload(f.name, raw);   // an Otter export can hold several calls, each becomes its own transcript
        const made = await ingest(parsed.map(p => ({ source: 'upload' as const, externalId: 'file:' + fingerprint(p.title + p.text), title: p.title, date: p.date ?? new Date().toISOString(), participants: p.participants, text: p.text })));
        added += made.length; seen += parsed.length - made.length;
      } catch (e) { problems.push(`${f.name}: ${e instanceof Error ? e.message : 'could not be read'}`); }
    }
    setMsg([added ? t('ik.uploaded', { n: String(added) }) : '', seen ? t('ik.already', { n: String(seen) }) : '', ...problems].filter(Boolean).join(' '));
  };
  const state = !ff ? '…' : !ff.reachable ? t('ik.ff.down') : !ff.configured ? t('ik.ff.notConnected') : ff.account ? t('ik.ff.as', { name: ff.account }) : t('ik.ff.ok');
  const good = ff?.reachable && ff.configured;
  return (
    <div className="ik-grid">
      <section className="cobox">
        <b>{t('ik.fireflies')}</b>
        <span className="small"><span className="dot" style={{ background: good ? 'var(--green-d)' : 'var(--amber-d)' }} /> {state}</span>
        {ff?.reachable && <KeyBox source={ff.configured ? ff.source : null} label={t('ik.ff.key')} where={t('ik.ff.where')}
          onSave={async k => { await connectFireflies(k); refresh(); }} onRemove={async () => { await disconnectFireflies(); refresh(); }} removeQ={t('ik.ff.disconnectQ')} />}
        {ff && !ff.reachable && <p className="muted small">{t('ik.ff.help')}</p>}
        {good && <div className="frow-main"><button className="topcreate" disabled={busy} onClick={() => void sync()}>{busy ? t('ik.syncing') : t('ik.sync')}</button>
          <button className="tbx" onClick={() => setPage('transcripts')}>{t('ik.ff.browse')}</button>
          <button className="tbx" onClick={refresh}>{t('top.refresh')}</button>
          <span className="muted small">{intake.lastSync ? t('ik.lastSync', { when: when(intake.lastSync) }) : t('ik.never')}</span></div>}
      </section>
      <section className="cobox">
        <b>{t('ik.agentModel')}</b>
        <span className="small"><span className="dot" style={{ background: agent?.configured ? 'var(--green-d)' : 'var(--amber-d)' }} /> {!agent ? '…' : !agent.reachable ? t('ik.ff.down') : agent.configured ? `${t('ik.ff.ok')} · ${agent.model}` : t('ik.agent.nokey')}</span>
        {agent?.reachable && agent.providers && (<>
          {/* which provider reads calls; each keeps its own key */}
          <div className="prov" role="radiogroup" aria-label={t('ik.agent.provider')}>
            {(['claude', 'groq'] as Provider[]).map(pv => (
              <label key={pv} className={'prov-opt' + (agent.provider === pv ? ' on' : '')}>
                <input type="radio" name="provider" checked={agent.provider === pv} onChange={() => void setAgentProvider(pv).then(refresh)} />
                <span><b>{t(('ik.p.' + pv) as 'ik.p.groq')}</b><span className="muted small">{agent.providers![pv].configured ? `${t('ik.p.ready')} · ${agent.providers![pv].model}` : t('ik.p.nokey')}</span></span>
              </label>))}
          </div>
          {agent.provider === 'claude' && <label className="check">
            <input type="checkbox" checked={!!agent.fallback} disabled={!agent.providers.groq.configured} onChange={e => void setAgentFallback(e.target.checked).then(refresh)} />
            {t(agent.providers.groq.configured ? 'ik.agent.fallback' : 'ik.agent.fallbackNoKey')}
          </label>}
          {(['claude', 'groq'] as Provider[]).map(pv => (
            <details key={pv} className="prov-key" open={agent.provider === pv && !agent.providers![pv].configured}>
              <summary>{t(pv === 'claude' ? 'ik.agent.claudeKey' : 'ik.agent.key')}</summary>
              <KeyBox source={agent.providers![pv].configured ? agent.providers![pv].source : null} label={t(pv === 'claude' ? 'ik.agent.claudeKey' : 'ik.agent.key')} where={t(pv === 'claude' ? 'ik.agent.claudeWhere' : 'ik.agent.where')}
                onSave={async k => { await connectAgentKey(k, pv); refresh(); }} onRemove={async () => { await removeAgentKey(pv); refresh(); }} removeQ={t('ik.agent.removeQ')} />
            </details>))}
        </>)}
      </section>
      <section className="cobox" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void upload(e.dataTransfer.files); }}>
        <b>{t('ik.upload')}</b>
        <p className="muted small">{t('ik.drop')} ({t('ik.formats')})</p>
        <div><button className="tbx" onClick={() => file.current?.click()}><Ic.Paperclip size={14} />{t('ik.choose')}</button></div>
        <input ref={file} type="file" multiple hidden accept=".txt,.md,.vtt,.srt,.json,.pdf" aria-label={t('ik.choose')} onChange={e => { if (e.target.files) void upload(e.target.files); e.target.value = ''; }} />
        <span className="cap">{t('ik.paste')}</span>
        <input className="fe-input" placeholder={t('ik.pasteTitle')} aria-label={t('ik.pasteTitle')} value={title} onChange={e => setTitle(e.target.value)} />
        <textarea rows={4} className="fe-input mono-ta" aria-label={t('ik.paste')} value={text} onChange={e => setText(e.target.value)} />
        <div><button className="topcreate" disabled={!text.trim()} onClick={() => { void ingest([{ source: 'upload', title: title.trim() || 'Pasted call', date: new Date().toISOString(), participants: [], text: text.trim() }]); setTitle(''); setText(''); }}>{t('ik.pasteBtn')}</button></div>
      </section>
      <label className="check ik-auto"><input type="checkbox" checked={intake.autoRun} onChange={e => setIntake({ autoRun: e.target.checked })} />{t('ik.autoRun')}</label>
      {msg && <p className="notice ik-msg" role="status">{msg}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ questions
// answer types a new question can have; each becomes a deal field the agent fills from the call
const ANSWER_TYPES: { v: string; type: FieldType; options?: Option[] }[] = [
  { v: 'text', type: 'text' }, { v: 'number', type: 'number' }, { v: 'currency', type: 'currency' },
  { v: 'yesno', type: 'select', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
  { v: 'date', type: 'date' }, { v: 'url', type: 'url' },
];
const SECTION_ORDER = ['Contact', 'Brand', 'Website and tech', 'Sales and revenue', 'Advertising', 'Team', 'Distribution and social', 'Deal'];

/**
 * The onboarding questionnaire, editable. Every question sits on the deal field its answer fills, so adding one here creates
 * that field: from the next call on, the agent listens for the answer, and "Still to ask" and the Brand profile include it.
 */
function Questions() {
  const t = useT();
  const schema = useData(s => s.schema);
  const setSchema = useData(s => s.setSchema);
  const { manageSettings } = usePerms();
  const asked = schema.fields.filter(f => f.question && !f.hidden && f.appliesTo.includes('deal'));
  const sections = [...new Set([...SECTION_ORDER, ...schema.fields.map(f => f.section).filter((x): x is string => !!x)])];
  const rank = (sec: string) => { const i = sections.indexOf(sec); return i < 0 ? 99 : i; };
  const groups = [...new Set(asked.map(f => f.section ?? 'Brand'))].sort((a, b) => rank(a) - rank(b));
  const [q, setQ] = useState(''), [label, setLabel] = useState(''), [kind, setKind] = useState('text'), [section, setSection] = useState('Brand'), [newSec, setNewSec] = useState('');
  const [msg, setMsg] = useState('');
  const save = (next: AppSchema) => setSchema({ fields: next.fields, entities: next.entities });
  const typeName = (f: FieldDef) => t(('ik.q.t.' + (f.type === 'select' && f.options?.length === 2 && f.options.every(o => ['yes', 'no'].includes(o.value)) ? 'yesno' : f.type)) as 'ik.q.t.text');
  const add = () => {
    const question = q.trim(); if (!question) return;
    // a short name for the field: the one typed, or the question's first words
    const name = label.trim() || question.replace(/[?.!]+$/, '').split(/\s+/).slice(0, 5).join(' ');
    const at = ANSWER_TYPES.find(x => x.v === kind)!;
    let next = addField(schema, { label: name, type: at.type, appliesTo: ['deal'] });
    const key = next.fields[next.fields.length - 1].key;
    next = updateField(next, key, { question, section: section === '__new' ? (newSec.trim() || 'Other') : section, ...(at.options ? { options: at.options } : {}) });
    save(next);
    setQ(''); setLabel(''); setNewSec(''); setMsg(t('ik.q.added', { name }));
  };
  return (
    <fieldset className="sbody" disabled={!manageSettings}>
      <p className="muted small">{t('ik.q.help', { n: String(asked.length) })}</p>
      <section className="pcard q-add">
        <span className="cap">{t('ik.q.add')}</span>
        <label className="fi"><span>{t('ik.q.question')}</span><input className="fe-input" placeholder={t('ik.q.ph')} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} /></label>
        <div className="form-2">
          <label className="fi"><span>{t('ik.q.name')}</span><input className="fe-input" placeholder={t('ik.q.namePh')} value={label} onChange={e => setLabel(e.target.value)} /></label>
          <label className="fi"><span>{t('ik.q.type')}</span><select className="fe-input" value={kind} onChange={e => setKind(e.target.value)}>
            {ANSWER_TYPES.map(x => <option key={x.v} value={x.v}>{t(('ik.q.t.' + (x.v === 'yesno' ? 'yesno' : x.type)) as 'ik.q.t.text')}</option>)}</select></label>
          <label className="fi"><span>{t('set.section')}</span><select className="fe-input" value={section} onChange={e => setSection(e.target.value)}>
            {sections.map(x => <option key={x} value={x}>{x}</option>)}<option value="__new">{t('ik.q.newSection')}</option></select></label>
          {section === '__new' && <label className="fi"><span>{t('ik.q.newSectionName')}</span><input className="fe-input" value={newSec} onChange={e => setNewSec(e.target.value)} /></label>}
        </div>
        <div><button className="topcreate" disabled={!q.trim()} onClick={add}>{t('ik.q.addBtn')}</button></div>
        {msg && <p className="notice" role="status">{msg}</p>}
      </section>
      {groups.map(sec => (
        <section key={sec} className="q-group">
          <span className="cap">{sec}</span>
          {asked.filter(f => (f.section ?? 'Brand') === sec).map(f => (
            <div key={f.key} className="q-row">
              <input className="fe-input" aria-label={f.label} defaultValue={f.question}
                onBlur={e => { const v = e.target.value.trim(); if (v && v !== f.question) save(updateField(schema, f.key, { question: v })); }} />
              <span className="muted small q-meta">{f.label} · {typeName(f)}</span>
              <button className="tbx danger-btn" onClick={() => { if (confirm(t('ik.q.removeQ'))) save(updateField(schema, f.key, { question: undefined })); }}>{t('ik.q.remove')}</button>
            </div>
          ))}
        </section>
      ))}
    </fieldset>
  );
}

// ------------------------------------------------------------------ rules
function Rules() {
  const t = useT();
  const rules = useData(s => s.rules);
  const setRules = useData(s => s.setRules);
  const { manageSettings } = usePerms();
  const [name, setName] = useState('');
  const [instr, setInstr] = useState('');
  const patch = (id: string, p: Partial<AgentRule>) => setRules(rules.map(r => (r.id === id ? { ...r, ...p } : r)));
  const intake = useData(s => s.intake);
  const setIntake = useData(s => s.setIntake);
  const lines = (v: string) => v.split('\n').map(x => x.trim()).filter(Boolean);
  return (
    <fieldset className="sbody" disabled={!manageSettings}>
      <p className="muted small">{t('ik.rules.help')}</p>
      <section className="pcard">
        <label className="fi"><span>{t('ik.team')}</span><textarea rows={2} className="fe-input" value={intake.team.join('\n')} onChange={e => setIntake({ team: lines(e.target.value) })} /></label>
        <p className="muted small">{t('ik.team.help')}</p>
        <label className="fi"><span>{t('ik.createDeals')}</span>
          <select className="fe-input" value={intake.createDeals} onChange={e => setIntake({ createDeals: e.target.value as 'review' | 'auto' | 'off' })}>
            <option value="review">{t('ik.cd.review')}</option><option value="auto">{t('ik.cd.auto')}</option><option value="off">{t('ik.cd.off')}</option></select></label>

      </section>
      {rules.map(r => (
        <div className="pcard" key={r.id}>
          <div className="frow-main">
            <button role="switch" aria-checked={r.enabled} aria-label={r.name} className={'switch' + (r.enabled ? ' on' : '')} onClick={() => patch(r.id, { enabled: !r.enabled })}><i /></button>
            <input className="fe-input" aria-label={t('ik.rules.name')} value={r.name} onChange={e => patch(r.id, { name: e.target.value })} />
            <span className="chip">{r.starter ? t('ik.rules.starter') : t('ik.rules.customTag')}</span>
            <button className="tbx danger-btn" onClick={() => setRules(rules.filter(x => x.id !== r.id))}>{t('set.delete')}</button>
          </div>
          <textarea rows={2} className="fe-input" aria-label={t('ik.rules.instruction')} value={r.instruction} onChange={e => patch(r.id, { instruction: e.target.value })} />
        </div>
      ))}
      <div className="newrow">
        <span className="cap">{t('ik.rules.add')}</span>
        <input className="fe-input" placeholder={t('ik.rules.name')} aria-label={t('ik.rules.name')} value={name} onChange={e => setName(e.target.value)} />
        <textarea rows={3} className="fe-input" placeholder={t('ik.rules.instruction')} aria-label={t('ik.rules.instruction')} value={instr} onChange={e => setInstr(e.target.value)} />
        <button className="topcreate" disabled={!name.trim() || !instr.trim()} onClick={() => { setRules([...rules, { id: 'r' + Math.random().toString(36).slice(2, 7), name: name.trim(), enabled: true, instruction: instr.trim() }]); setName(''); setInstr(''); }}>{t('ik.rules.add')}</button>
      </div>
    </fieldset>
  );
}

// ------------------------------------------------------------------ page
function Step({ title, big, sub, children }: { title: string; big: string; sub?: string; children?: ReactNode }) {
  return <div className="ikstep"><span className="cap">{title}</span><div className="strip-big mono">{big}</div>{sub && <div className="muted small">{sub}</div>}{children}</div>;
}

export function Intake() {
  const t = useT();
  const all = useData(s => s.transcripts);
  const month = useUI(s => s.month);
  const transcripts = useMemo(() => all.filter(x => !x.example && (!month || monthOf(x.date) === month)), [all, month]);   // examples live on Transcripts → Examples
  const rules = useData(s => s.rules);
  const runs = useData(s => s.runs);
  const [tab, setTab] = useState<Tab>('transcripts');
  const [ff, refreshStatus, agent] = useStatus();
  const waiting = transcripts.filter(x => x.status === 'new' || x.status === 'processing').length;
  const changes = runs.filter(r => r.status === 'applied').reduce((a, r) => a + r.changes.length, 0);
  const tabs: [Tab, string][] = [['transcripts', t('ik.tab.transcripts')], ['sources', t('ik.tab.sources')], ['questions', t('ik.tab.questions')], ['rules', t('ik.tab.rules')]];
  return (
    <div className="intake">
      <div className="tg-head"><div><h1 className="page-h">{t('ik.title')}</h1><p className="muted">{t('ik.subtitle')}</p></div></div>
      <div className="ikflow" aria-label={t('ik.title')}>
        <Step title={t('ik.flow.sources')} big={ff?.reachable && ff.configured ? t('ik.fireflies') : '—'} sub={`${t('ik.fireflies')} · ${t('ik.upload')}`} />
        <span className="arrow" aria-hidden="true">→</span>
        <Step title={t('ik.flow.transcripts')} big={String(transcripts.length)} sub={waiting ? `${waiting} ${t('ik.s.new').toLowerCase()}` : undefined} />
        <span className="arrow" aria-hidden="true">→</span>
        <Step title={t('ik.flow.agent')} big={`${rules.filter(r => r.enabled).length}/${rules.length}`} sub={agent?.configured ? agent.model ?? '' : t('ik.agent.off')} />
        <span className="arrow" aria-hidden="true">→</span>
        <Step title={t('ik.flow.changes')} big={String(changes)} sub={t('ik.applied')} />
      </div>
      <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'transcripts' && (transcripts.length === 0
        ? <div className="empty" role="status"><span className="empty-ic"><Ic.Chat size={28} /></span><p><b>{t('ik.empty')}</b></p><button className="topcreate" onClick={() => setTab('sources')}>{t('ik.tab.sources')}</button></div>
        : <><BulkReview transcripts={transcripts} />{transcripts.map(x => <TranscriptCard key={x.id} tr={x} />)}</>)}
      {tab === 'sources' && <Sources ff={ff} refresh={refreshStatus} agent={agent} />}
      {tab === 'questions' && <Questions />}
      {tab === 'rules' && <Rules />}
    </div>
  );
}
