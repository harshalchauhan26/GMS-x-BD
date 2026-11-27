import { ReactNode, useRef, useState } from 'react';
import { aiContext } from '../../data/workspaces';
import { useData } from '../../data/store';
import type { Line } from '../../data/types';
import { runAI } from '../../lib/ai';
import { useMe } from '../../lib/me';
import { useT } from '../../lib/t';
import { Avatar } from '../chips/Avatar';
import * as Ic from '../shell/Icons';
import { Bullets } from './BrandProfile';

/** Mono-caps section with a collapse arrow. */
export function Section({ title, children, right, defaultOpen = true }: { title: string; children: ReactNode; right?: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="dsec">
      <div className="dsec-h">
        <button className="cap dsec-t" onClick={() => setOpen(o => !o)} aria-expanded={open}>{title} {open ? <Ic.Caret size={11} /> : <Ic.Chevron size={11} />}</button>
        {right}
      </div>
      {open && <div className="dsec-b">{children}</div>}
    </section>
  );
}

/** Only http(s) links are kept. Anything else (javascript:, data:, ...) becomes '' and is rejected. */
const asUrl = (v: string) => (/^https?:\/\//i.test(v) ? v : /^[a-z][a-z0-9+.-]*:/i.test(v) ? '' : 'https://' + v);
/** Checked again when shown: a link loaded from storage (or edited there) must still be http(s), never javascript: or data:. */
const safeHref = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : undefined);

export function ChatsSection({ line }: { line: Line }) {
  const t = useT();
  const items = useData(s => s.attachments.filter(a => a.lineId === line.id && a.kind === 'chat'));
  const { addAttachment, removeAttachment } = useData.getState();
  const [v, setV] = useState('');
  return (
    <Section title={t('d.chats')}>
      {items.length === 0 && <p className="muted small">{t('d.nothingConnected')}</p>}
      {items.map(a => (
        <div className="att" key={a.id}><Ic.LinkIc /><a href={safeHref(a.url)} target="_blank" rel="noreferrer noopener">{a.name}</a>
          <button className="ico" onClick={() => removeAttachment(a.id)} aria-label={t('d.removeAttachment')}><Ic.Close size={12} /></button></div>
      ))}
      <input className="dash-input" placeholder={t('d.pasteChat')} value={v} onChange={e => setV(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && asUrl(v.trim())) { addAttachment({ lineId: line.id, kind: 'chat', name: v.trim().replace(/^https?:\/\//, ''), url: asUrl(v.trim()) }); setV(''); } }} />
    </Section>
  );
}

export function AttachmentsSection({ line }: { line: Line }) {
  const t = useT();
  const items = useData(s => s.attachments.filter(a => a.lineId === line.id && a.kind !== 'chat'));
  const { addAttachment, removeAttachment } = useData.getState();
  const [v, setV] = useState('');
  const file = useRef<HTMLInputElement>(null);
  return (
    <Section title={t('d.attachments')}>
      <button className="tbx" onClick={() => file.current?.click()}><Ic.Paperclip size={14} />{t('d.upload')}</button>
      <input ref={file} type="file" multiple hidden aria-label={t('d.upload')} onChange={e => {
        Array.from(e.target.files ?? []).forEach(f => addAttachment({ lineId: line.id, kind: 'file', name: f.name, size: f.size }));
        e.target.value = '';
      }} />
      {items.length > 0 && <p className="muted small">{t('d.fileNote')}</p>}
      {items.map(a => (
        <div className="att" key={a.id}>{a.kind === 'file' ? <Ic.Paperclip /> : <Ic.LinkIc />}
          {safeHref(a.url) ? <a href={safeHref(a.url)} target="_blank" rel="noreferrer noopener">{a.name}</a> : <span>{a.name}</span>}
          {a.size !== undefined && <span className="muted mono small">{Math.max(1, Math.round(a.size / 1024))} KB</span>}
          <button className="ico" onClick={() => removeAttachment(a.id)} aria-label={t('d.removeAttachment')}><Ic.Close size={12} /></button></div>
      ))}
      <input className="dash-input" placeholder={t('d.pasteLink')} value={v} onChange={e => setV(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && asUrl(v.trim())) { addAttachment({ lineId: line.id, kind: 'link', name: v.trim().replace(/^https?:\/\//, ''), url: asUrl(v.trim()) }); setV(''); } }} />
    </Section>
  );
}

/** Renders @Name mentions of real members as highlighted text. */
function Body({ text }: { text: string }) {
  const names = useData(s => s.members.map(m => m.name));
  if (!names.length) return <>{text}</>;
  const re = new RegExp('(@(?:' + names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + '))', 'g');
  return <>{text.split(re).map((p, i) => (i % 2 ? <span key={i} className="mention">{p}</span> : p))}</>;
}

export function CommentsSection({ line }: { line: Line }) {
  const t = useT();
  const me = useMe();
  const members = useData(s => s.members);
  const comments = useData(s => s.comments.filter(c => c.lineId === line.id && !c.deletedAt));
  const addComment = useData(s => s.addComment);
  const [v, setV] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const q = /@([\w ]*)$/.exec(v);                                   // open "@..." at the caret end
  const matches = q ? members.filter(m => m.name.toLowerCase().startsWith(q[1].toLowerCase())).slice(0, 5) : [];
  const post = () => { if (v.trim() && me) { addComment(line.id, me.id, v.trim()); setV(''); } };
  return (
    <Section title={`${t('d.comments')}`}>
      {comments.length === 0 && <p className="muted small">{t('d.noComments')}</p>}
      {comments.map(c => {
        // the call agent writes "Agent: Call summary: <call>\n- bullet..." — shown as a summary card, credited to the agent
        const agent = c.body.startsWith('Agent: ');
        const body = agent ? c.body.slice(7) : c.body;
        const call = /^Call summary: (.*)\n([\s\S]*)$/.exec(body);
        return (
          <div className={'cmt' + (agent ? ' agent' : '')} key={c.id}>
            {agent ? <span className="av agent" aria-hidden="true">AI</span> : <Avatar id={c.authorId} />}
            <div className="cmt-main"><div className="small"><b>{agent ? t('bp.agent') : members.find(m => m.id === c.authorId)?.name}</b> <span className="muted mono">{new Date(c.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span></div>
              {call
                ? <div className="cmt-call"><span className="cap">{t('bp.callSummary')} · {call[1]}</span><Bullets text={call[2]} /></div>
                : <div className="cmt-b"><Body text={body} /></div>}
            </div>
          </div>
        );
      })}
      <div className="cbox">
        <textarea ref={ta} rows={3} className="fe-input" placeholder={t('d.commentPh')} value={v} onChange={e => setV(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); post(); } }} />
        {matches.length > 0 && q && (
          <div className="pop mention-pop" role="listbox">
            {matches.map(m => (
              <button key={m.id} role="option" aria-selected={false} className="menu-item"
                onMouseDown={e => { e.preventDefault(); setV(v.slice(0, v.length - q[0].length) + '@' + m.name + ' '); ta.current?.focus(); }}>
                <Avatar id={m.id} size={18} />{m.name}</button>
            ))}
          </div>
        )}
        <div className="cbox-f"><span className="muted small mono">{t('d.ctrlEnter')}</span>
          <button className="topcreate" onClick={post} disabled={!v.trim()}>{t('d.post')}</button></div>
      </div>
    </Section>
  );
}

/** Opens a small dialog: prompt, mocked result, optionally saved as a comment. */
export function DoWithAI({ line, dark = false }: { line: Line; dark?: boolean }) {
  const t = useT();
  const me = useMe();
  const entity = useData(s => s.schema.entities.find(e => e.key === line.type)?.label ?? '');
  const addComment = useData(s => s.addComment);
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [out, setOut] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setOut('');
    setOut(await runAI(line, prompt, aiContext()));
    setBusy(false);
  };
  return (
    <>
      <button className={dark ? 'ai-pill' : 'tbx ai-btn'} onClick={() => { setPrompt(t('ai.default', { entity: entity.toLowerCase() })); setOut(''); setOpen(true); }}>
        <span className="diam"><Ic.Diamond size={11} /></span>{t('d.doAI')}</button>
      {open && (
        <div className="scrim" onMouseDown={e => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={t('ai.title')} onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}>
            <div className="modal-h"><span className="cap">{t('ai.title')}</span><button className="ico" onClick={() => setOpen(false)} aria-label={t('d.close')}><Ic.Close /></button></div>
            <h3 className="modal-t">{line.title || entity}</h3>
            <label className="cap" htmlFor="ai-prompt">{t('ai.prompt')}</label>
            <textarea id="ai-prompt" autoFocus rows={3} className="fe-input" value={prompt} onChange={e => setPrompt(e.target.value)} />
            <div className="cbox-f"><span />
              <button className="topcreate" onClick={run} disabled={busy || !prompt.trim()}>{busy ? t('ai.running') : t('ai.run')}</button></div>
            {out && <><pre className="ai-out">{out}</pre>
              <button className="tbx" onClick={() => { if (me) addComment(line.id, me.id, out); setOpen(false); }}>{t('ai.addComment')}</button></>}
          </div>
        </div>
      )}
    </>
  );
}
