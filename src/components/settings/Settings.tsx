import { useMemo, useState } from 'react';
import { useData } from '../../data/store';
import { seedData } from '../../data/seed';
import { makeBackup, restoreBackup } from '../../data/repo';
import { useWorkspace, useWorkspaces } from '../../data/workspaces';
import { SettingsTab, useUI } from '../../store/ui';
import { canRemove, canSetRole, Role, useMe, usePerms } from '../../lib/me';
import { useT } from '../../lib/t';
import { Avatar } from '../chips/Avatar';
import { Dialog } from '../modals/Dialog';
import { FieldsTab } from './FieldsTab';
import { TeamSync, TeamTab } from './Team';
import { useCloud } from '../../data/cloud';

function Toggle({ on, onChange, label }: { on: boolean; onChange: (b: boolean) => void; label: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} className={'switch' + (on ? ' on' : '')} onClick={() => onChange(!on)}><i /></button>;
}

// ------------------------------------------------------------------ Workspace
/** The placeholder deals the app starts with. Shown only while some are left; owner only, permanent. */
function SampleData() {
  const t = useT();
  const sample = useMemo(() => new Set(seedData().lines.map(l => l.id)), []);
  const left = useData(s => s.lines.filter(l => sample.has(l.id)).length);
  const owner = useMe()?.role === 'owner';
  const [done, setDone] = useState('');
  if (!left && !done) return null;
  return (
    <section className="sset-s"><span className="cap">{t('set.sample')}</span>
      <p className="muted small">{done || t('set.sample.blurb', { n: String(left) })}</p>
      {left > 0 && <div><button className="tbx danger-btn" disabled={!owner} title={owner ? undefined : t('set.sample.owner')}
        onClick={() => { if (confirm(t('set.sample.confirm'))) setDone(t('set.sample.done', { n: String(useData.getState().removeSampleData()) })); }}>{t('set.sample.btn')}</button></div>}
    </section>
  );
}

/** Download everything this browser holds as one file, or put a backup back. */
function Backups() {
  const t = useT();
  const { manageSettings } = usePerms();
  const [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const download = async () => {
    const { workspaces, companies } = useWorkspaces.getState();
    const blob = new Blob([JSON.stringify(await makeBackup(workspaces, companies))], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `bd-dashboard-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setMsg(t('bk.saved'));
  };
  const restore = async (f: File) => {
    setErr(''); setMsg('');
    if (!confirm(t('bk.restoreQ'))) return;
    try { const n = await restoreBackup(JSON.parse(await f.text())); setMsg(t('bk.restored', { n: String(n) })); setTimeout(() => location.reload(), 900); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <section className="sset-s"><span className="cap">{t('bk.title')}</span>
      <p className="muted small">{t('bk.help')}</p>
      <div className="frow-main">
        <button className="tbx" onClick={() => void download()}>{t('bk.download')}</button>
        {manageSettings && <label className="tbx">{t('bk.restore')}<input type="file" accept=".json,application/json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void restore(f); e.target.value = ''; }} /></label>}
      </div>
      {msg && <p className="notice ok" role="status">{msg}</p>}
      {err && <p className="notice" role="alert">{err}</p>}
    </section>
  );
}

function WorkspaceTab() {
  const t = useT();
  const ws = useWorkspace();
  const { workspaces, companies, update } = useWorkspaces();
  const schema = useData(s => s.schema);
  const setSchema = useData(s => s.setSchema);
  const openDialog = useUI(s => s.openDialog);
  const [name, setName] = useState(ws.name);
  return (
    <>
      <section className="sset-s"><span className="cap">{t('set.details')}</span>
        <div className="form-2">
          <label className="fi"><span>{t('set.wsName')}</span><input className="fe-input" value={name} onChange={e => setName(e.target.value)} onBlur={() => name.trim() && update(ws.id, { name: name.trim() })} /></label>
          <label className="fi"><span>{t('set.company')}</span><select className="fe-input" value={ws.companyId} onChange={e => update(ws.id, { companyId: e.target.value })}>{companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div>
      </section>
      <section className="sset-s"><span className="cap">{t('set.fields')}</span>
        <p className="muted small">{t('set.fields.blurb', { name: ws.name })}</p>
        {schema.fields.filter(f => f.builtin && f.key !== 'progress').map(f => (
          <div className="trow2" key={f.key}><div><b>{f.label}</b><div className="muted small">{f.type}</div></div>
            <Toggle on={!f.hidden} label={f.label} onChange={on => setSchema({ fields: schema.fields.map(x => (x.key === f.key ? { ...x, hidden: !on } : x)) })} /></div>
        ))}
      </section>
      <TeamSync />
      <Backups />
      <SampleData />
      <section className="sset-s"><span className="cap">{t('set.companiesWs')}</span>
        {companies.map(c => (
          <div className="cobox" key={c.id}><b>{c.name}</b>
            <div className="chips">{workspaces.filter(w => w.companyId === c.id).map(w => <span key={w.id} className={'chip' + (w.id === ws.id ? ' cur' : '')}>{w.name}</span>)}
              <button className="chip ghost" onClick={() => openDialog('workspace')}>+ {t('set.addWs')}</button></div></div>
        ))}
      </section>
    </>
  );
}

// ------------------------------------------------------------------ Members and access
function MembersTab() {
  const t = useT();
  const members = useData(s => s.members);
  const { addMember, updateMember, removeMember } = useData.getState();
  const me = useMe();
  const { manageMembers } = usePerms();
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('member');
  const owners = members.filter(m => m.role === 'owner').length;
  const roleLabel = (r: Role) => t(('mem.' + r) as 'mem.owner');
  return (
    <>
      <p className="muted small">{t('mem.note')}</p>
      <section className="sset-s"><span className="cap">{t('mem.people')} {members.length}</span>
        {members.map(m => (
          <div className="mrow" key={m.id}>
            <Avatar id={m.id} />
            <input className="fe-input" aria-label={t('mem.name')} defaultValue={m.name} disabled={!manageMembers} onBlur={e => e.target.value.trim() && e.target.value !== m.name && updateMember(m.id, { name: e.target.value.trim() })} />
            {m.id === me?.id && <span className="chip you">{t('mem.you')}</span>}
            <select className={'fe-input rolesel ' + m.role} aria-label={t('mem.role')} value={m.role} onChange={e => updateMember(m.id, { role: e.target.value as Role })}>
              {(['owner', 'admin', 'member'] as Role[]).map(r => <option key={r} value={r} disabled={r !== m.role && !canSetRole(me?.role, m.role, r, owners)}>{roleLabel(r)}</option>)}
            </select>
            <button className="tbx danger-btn" disabled={!canRemove(me?.role, m.role, owners, m.id === me?.id)} onClick={() => removeMember(m.id)}>{t('mem.remove')}</button>
          </div>
        ))}
      </section>
      <section className="sset-s"><span className="cap">{t('mem.add')}</span>
        <div className="mrow"><input className="fe-input" placeholder={t('mem.name')} aria-label={t('mem.name')} value={name} onChange={e => setName(e.target.value)} />
          <select className="fe-input rolesel" aria-label={t('mem.role')} value={role} onChange={e => setRole(e.target.value as Role)}>
            {(['admin', 'member'] as Role[]).concat(me?.role === 'owner' ? ['owner'] : []).map(r => <option key={r} value={r}>{roleLabel(r)}</option>)}</select>
          <button className="topcreate" disabled={!name.trim() || !manageMembers} onClick={() => { if (addMember(name, role)) setName(''); }}>{t('mem.add')}</button></div>
      </section>
    </>
  );
}

// ------------------------------------------------------------------ Companies and AI keys
function CompaniesTab() {
  const t = useT();
  const { companies, updateCompany, addCompany, removeCompany } = useWorkspaces();
  const openSettings = useUI(s => s.openSettings);
  const [paste, setPaste] = useState<string | null>(null);
  const [pasteFor, setPasteFor] = useState('');
  const [name, setName] = useState('');
  return (
    <>
      <p className="muted small">{t('co.help')}</p>
      {companies.map(c => (
        <details open className="sset" key={c.id}><summary>{c.name}</summary>
          <label className="fi"><span>{t('set.company')}</span><input className="fe-input" value={c.name} onChange={e => updateCompany(c.id, { name: e.target.value })} /></label>
          <label className="fi"><span>{t('co.about')}</span><textarea rows={4} className="fe-input" placeholder={t('co.aboutPh')} value={c.about} onChange={e => updateCompany(c.id, { about: e.target.value })} /></label>
          <div className="frow-main"><button className="tbx" onClick={() => { setPasteFor(c.id); setPaste(''); }}>{t('co.pasteClaude')}</button>
            <span className="small muted">{c.keySet ? t('co.keySet') : t('co.keyNone')}</span>
            <button className="tbx" onClick={() => openSettings('keys')}>{t('co.addKey')}</button>
            <button className="tbx danger-btn" onClick={() => removeCompany(c.id)} disabled={companies.length < 2}>{t('co.delete')}</button></div>
          {paste !== null && pasteFor === c.id && (
            <div className="newrow"><textarea autoFocus rows={4} className="fe-input" placeholder={t('co.pasteHelp')} aria-label={t('co.pasteHelp')} value={paste} onChange={e => setPaste(e.target.value)} />
              <button className="topcreate" disabled={!paste.trim()} onClick={() => { updateCompany(c.id, { about: paste.trim() }); setPaste(null); }}>{t('co.use')}</button></div>
          )}
        </details>
      ))}
      <div className="mrow"><input className="fe-input" placeholder={t('set.company')} aria-label={t('set.company')} value={name} onChange={e => setName(e.target.value)} />
        <button className="topcreate" disabled={!name.trim()} onClick={() => { addCompany(name.trim()); setName(''); }}>{t('co.add')}</button></div>
    </>
  );
}

function KeysTab() {
  const t = useT();
  const { companies, updateCompany } = useWorkspaces();
  const [draft, setDraft] = useState<Record<string, string>>({});
  return (
    <>
      <p className="muted small">{t('key.help')}</p>
      {companies.map(c => (
        <div className="cobox" key={c.id}><b>{c.name}</b><span className="small muted">{c.keySet ? t('co.keySet') : t('co.keyNone')}</span>
          <div className="mrow">
            <input className="fe-input" type="password" autoComplete="off" aria-label={t('key.input')} placeholder={c.keySet ? '••••••••••••' : t('key.input')} value={draft[c.id] ?? ''} onChange={e => setDraft(d => ({ ...d, [c.id]: e.target.value }))} />
            {/* the value is dropped on purpose: only the fact that a key exists is kept */}
            <button className="topcreate" disabled={!(draft[c.id] ?? '').trim()} onClick={() => { updateCompany(c.id, { keySet: true }); setDraft(d => ({ ...d, [c.id]: '' })); }}>{t('key.save')}</button>
            {c.keySet && <button className="tbx" onClick={() => updateCompany(c.id, { keySet: false })}>{t('key.clear')}</button>}</div>
        </div>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ dialog
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const team = useCloud(s => s.status === 'ready');
  const t = useT();
  const ws = useWorkspace();
  const tab = useUI(s => s.settingsTab);
  const openSettings = useUI(s => s.openSettings);
  const { manageSettings } = usePerms();
  const deals = useData(s => s.lines.filter(l => !l.deletedAt && l.type === 'deal').length);
  const people = useData(s => s.members.length);
  const dealPlural = useData(s => s.schema.entities.find(e => e.key === 'deal')?.plural ?? '');
  const tabs: [SettingsTab, string][] = [['workspace', t('set.tab.workspace')], ['fields', t('set.tab.fields')], ['members', t('set.tab.members')], ['companies', t('set.tab.companies')], ['keys', t('set.tab.keys')]];
  return (
    <Dialog caption={t('set.caption')} title={ws.name} onClose={onClose} width={tab === 'fields' ? 780 : 620}>
      <p className="muted small">{t('set.stats', { deals: String(deals), plural: dealPlural.toLowerCase(), people: String(people) })}</p>
      <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => openSettings(k)}>{l}</button>)}</div>
      {!manageSettings && <p className="notice">{t('set.readonly')}</p>}
      <fieldset className="sbody" disabled={!manageSettings}>
        {tab === 'workspace' && <WorkspaceTab />}
        {tab === 'fields' && <FieldsTab />}
        {tab === 'members' && (team ? <TeamTab /> : <MembersTab />)}
        {tab === 'companies' && <CompaniesTab />}
        {tab === 'keys' && <KeysTab />}
      </fieldset>
    </Dialog>
  );
}

// ------------------------------------------------------------------ help
const ROWS: [number[], string][] = [[[1, 2, 3, 4, 5], 'help.s.open'], [[6, 7, 8, 9, 10, 11, 12], 'help.s.type'], [[13, 14], 'help.s.move']];
const KBD = new Set([2, 3, 7, 8, 9, 10, 11, 12, 13]);

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const k = (n: number) => t(('help.k.' + n) as 'help.k.1');
  return (
    <Dialog caption={t('help.caption')} title={t('help.title')} onClose={onClose} width={560}>
      <p className="muted small">{t('help.sub')}</p>
      {ROWS.map(([ns, sec]) => (
        <section key={sec}><span className="cap">{t(sec as 'help.s.open')}</span>
          <table className="helpt"><tbody>{ns.map(n => (
            <tr key={n}><td>{KBD.has(n) ? k(n).split(' ').map((x, i) => <kbd key={i}>{x}</kbd>) : <b>{k(n)}</b>}</td><td>{t(('help.d.' + n) as 'help.d.1')}</td></tr>))}</tbody></table>
        </section>
      ))}
    </Dialog>
  );
}
