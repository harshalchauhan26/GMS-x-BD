import { useState } from 'react';
import { addTeam, cloudConfig, deleteTeam, importLocalData, invite, removePerson, renameTeam, revokeInvite, saveCloudConfig, signOut, updatePerson, useCloud } from '../../data/cloud';
import { useWorkspaces } from '../../data/workspaces';
import { useT } from '../../lib/t';
import { Avatar } from '../chips/Avatar';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Team mode: the company's people, their roles and teams, and invitations. Every change here is checked again by the
 * database (only admins manage people; only an owner hands out or takes away Owner; the last owner stays).
 */
export function TeamTab() {
  const t = useT();
  const { profile, people, teams, invites, orgName } = useCloud();
  const staff = profile?.role === 'owner' || profile?.role === 'admin';
  const [err, setErr] = useState('');
  const [email, setEmail] = useState(''), [name, setName] = useState(''), [role, setRole] = useState<'member' | 'admin'>('member'), [team, setTeam] = useState('');
  const [newTeam, setNewTeam] = useState('');
  const act = (f: () => Promise<unknown>) => { setErr(''); void f().catch(e => setErr(errText(e))); };
  const teamName = (id: string | null) => teams.find(x => x.id === id)?.name ?? t('team.noTeam');
  return (
    <div className="sbody">
      <p className="muted small">{t('team.help', { org: orgName })}</p>
      {err && <p className="notice" role="alert">{err}</p>}

      <section className="sset-s"><span className="cap">{t('team.people', { n: String(people.length) })}</span>
        {people.map(p => (
          <div className="trow2 team-row" key={p.id}>
            <div className="frow-main"><Avatar id={p.id} /><div><b>{p.name || p.email}</b>{p.id === profile?.id && <span className="chip">{t('team.you')}</span>}<div className="muted small">{p.email}</div></div></div>
            <div className="frow-main">
              {staff ? <>
                <select className="fe-input narrow" aria-label={t('team.team')} value={p.team_id ?? ''} onChange={e => act(() => updatePerson(p.id, { team_id: e.target.value || null }))}>
                  <option value="">{t('team.noTeam')}</option>{teams.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                <select className="fe-input narrow" aria-label={t('team.role')} value={p.role} disabled={p.role === 'owner' && profile?.role !== 'owner'}
                  onChange={e => act(() => updatePerson(p.id, { role: e.target.value as 'owner' | 'admin' | 'member' }))}>
                  <option value="member">{t('mem.member')}</option><option value="admin">{t('mem.admin')}</option>
                  {(profile?.role === 'owner' || p.role === 'owner') && <option value="owner">{t('mem.owner')}</option>}</select>
                {p.id !== profile?.id && <button className="tbx danger-btn" onClick={() => { if (confirm(t('team.removeQ', { name: p.name || p.email }))) act(() => removePerson(p.id)); }}>{t('team.remove')}</button>}
              </> : <span className="muted small">{teamName(p.team_id)} · {t(('mem.' + p.role) as 'mem.owner')}</span>}
            </div>
          </div>
        ))}
      </section>

      {staff && <section className="sset-s"><span className="cap">{t('team.invite')}</span>
        <p className="muted small">{t('team.inviteHelp')}</p>
        <form className="form-2" onSubmit={e => { e.preventDefault(); if (email.trim()) act(async () => { await invite({ email, name, role, team_id: team || null }); setEmail(''); setName(''); }); }}>
          <label className="fi"><span>{t('auth.email')}</span><input className="fe-input" type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label className="fi"><span>{t('team.name')}</span><input className="fe-input" value={name} onChange={e => setName(e.target.value)} /></label>
          <label className="fi"><span>{t('team.role')}</span><select className="fe-input" value={role} onChange={e => setRole(e.target.value as 'member' | 'admin')}><option value="member">{t('mem.member')}</option><option value="admin">{t('mem.admin')}</option></select></label>
          <label className="fi"><span>{t('team.team')}</span><select className="fe-input" value={team} onChange={e => setTeam(e.target.value)}><option value="">{t('team.noTeam')}</option>{teams.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <div><button className="topcreate" type="submit">{t('team.inviteBtn')}</button></div>
        </form>
        {invites.length > 0 && <ul className="plain">{invites.map(i => (
          <li key={i.email}>{i.email} · {t(('mem.' + i.role) as 'mem.member')} · {teamName(i.team_id)} <button className="linkbtn small" onClick={() => act(() => revokeInvite(i.email))}>{t('team.revoke')}</button></li>))}</ul>}
      </section>}

      <section className="sset-s"><span className="cap">{t('team.teams')}</span>
        {teams.length === 0 && <p className="muted small">{t('team.noTeams')}</p>}
        {teams.map(x => (
          <div className="frow-main" key={x.id}>
            {staff ? <input className="fe-input" defaultValue={x.name} aria-label={t('team.team')} onBlur={e => { if (e.target.value.trim() && e.target.value !== x.name) act(() => renameTeam(x.id, e.target.value)); }} /> : <b>{x.name}</b>}
            <span className="muted small">{t('team.nPeople', { n: String(people.filter(p => p.team_id === x.id).length) })}</span>
            {staff && <button className="tbx danger-btn" onClick={() => act(() => deleteTeam(x.id))}>{t('team.remove')}</button>}
          </div>))}
        {staff && <form className="frow-main" onSubmit={e => { e.preventDefault(); if (newTeam.trim()) act(async () => { await addTeam(newTeam); setNewTeam(''); }); }}>
          <input className="fe-input" placeholder={t('team.newTeam')} value={newTeam} onChange={e => setNewTeam(e.target.value)} /><button className="tbx" type="submit">{t('team.addTeam')}</button></form>}
      </section>
    </div>
  );
}

/** Workspace settings: connect this app to the company's Supabase project, or go back to this-browser-only mode. */
export function TeamSync() {
  const t = useT();
  const cfg = cloudConfig();
  const { status, profile, email } = useCloud();
  const [url, setUrl] = useState(''), [key, setKey] = useState(''), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const connect = () => { try { saveCloudConfig({ url, anonKey: key }); location.reload(); } catch (e) { setErr(errText(e)); } };
  const disconnect = async () => { if (!confirm(t('sync.disconnectQ'))) return; try { await signOut(); } catch { /* already out */ } saveCloudConfig(null); location.reload(); };
  const copyUp = async () => {
    if (!confirm(t('sync.copyQ'))) return;
    setBusy(true); setErr(''); setMsg('');
    try {
      const raw = (k: string, d: unknown) => { try { return JSON.parse(localStorage.getItem(k) ?? '') ?? d; } catch { return d; } };
      const n = await importLocalData({ workspaces: raw('bd.workspaces', useWorkspaces.getState().workspaces), companies: raw('bd.companies', useWorkspaces.getState().companies) });
      setMsg(t('sync.copied', { n: String(n) }));
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  };
  return (
    <section className="sset-s"><span className="cap">{t('sync.title')}</span>
      {!cfg ? <>
        <p className="muted small">{t('sync.help')}</p>
        <form className="form-2" onSubmit={e => { e.preventDefault(); connect(); }}>
          <label className="fi"><span>{t('sync.url')}</span><input className="fe-input" placeholder="https://abcdefgh.supabase.co" value={url} onChange={e => setUrl(e.target.value)} /></label>
          <label className="fi"><span>{t('sync.key')}</span><input className="fe-input" autoComplete="off" spellCheck={false} value={key} onChange={e => setKey(e.target.value)} /></label>
          <div><button className="topcreate" type="submit" disabled={!url.trim() || !key.trim()}>{t('sync.connect')}</button></div>
        </form>
        <p className="muted small">{t('sync.keyNote')}</p>
      </> : <>
        <p className="small"><span className="dot inline" style={{ background: status === 'ready' ? 'var(--green-d)' : 'var(--amber-d)' }} /> {t('sync.on', { host: new URL(cfg.url).hostname })}{email ? ' · ' + email : ''}{profile ? ' · ' + t(('mem.' + profile.role) as 'mem.owner') : ''}</p>
        {profile?.role === 'owner' && <><p className="muted small">{t('sync.copyHelp')}</p><div><button className="tbx" disabled={busy} onClick={() => void copyUp()}>{busy ? '…' : t('sync.copy')}</button></div></>}
        <div><button className="tbx danger-btn" onClick={() => void disconnect()}>{t('sync.disconnect')}</button></div>
      </>}
      {err && <p className="notice" role="alert">{err}</p>}
      {msg && <p className="notice ok" role="status">{msg}</p>}
    </section>
  );
}
