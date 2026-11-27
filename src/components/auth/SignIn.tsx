import { FormEvent, useState } from 'react';
import { resetPassword, setPassword, signIn, signOut, signUp, useCloud, verifyCode } from '../../data/cloud';
import { useT } from '../../lib/t';
import * as Ic from '../shell/Icons';

/**
 * Team mode, before the app: sign in, create an account (only invited emails get access), or reset a password.
 * Emails carry a numeric code to type here: Supabase's own links point at supabase.co, which some ISPs block.
 */
export function SignIn() {
  const t = useT();
  type Mode = 'in' | 'up' | 'code' | 'reset' | 'resetCode';
  const [mode, setMode] = useState<Mode>('in');
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [code, setCode] = useState(''), [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const go = (m: Mode, note = '') => { setMode(m); setErr(''); setMsg(note); setCode(''); };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(''); setMsg('');
    try {
      if (mode === 'in') await signIn(email, pw);
      else if (mode === 'up') { if (pw.length < 10) throw new Error(t('auth.pwShort')); if (await signUp(email, pw)) go('code', t('auth.codeSent')); }
      else if (mode === 'code') await verifyCode(email, code, 'email');
      else if (mode === 'reset') { await resetPassword(email); go('resetCode', t('auth.resetSent')); }
      else { if (pw.length < 10) throw new Error(t('auth.pwShort')); await verifyCode(email, code, 'recovery'); await setPassword(pw); }
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    setBusy(false);
  };
  const title = { in: 'auth.in', up: 'auth.up', code: 'auth.codeTitle', reset: 'auth.reset', resetCode: 'auth.resetCodeTitle' } as const;
  const help = { in: 'auth.inHelp', up: 'auth.upHelp', code: 'auth.codeHelp', reset: 'auth.resetHelp', resetCode: 'auth.resetCodeHelp' } as const;
  const btn = { in: 'auth.inBtn', up: 'auth.upBtn', code: 'auth.codeBtn', reset: 'auth.resetBtn', resetCode: 'auth.resetCodeBtn' } as const;
  const needsPw = mode === 'in' || mode === 'up' || mode === 'resetCode';
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={e => void submit(e)}>
        <div className="auth-brand"><Ic.ThreadMark /><b>{t('brand.name')}</b></div>
        <h1 className="page-h">{t(title[mode])}</h1>
        <p className="muted small">{t(help[mode])}</p>
        <label className="fi"><span>{t('auth.email')}</span><input className="fe-input" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} autoFocus={mode === 'in' || mode === 'up' || mode === 'reset'} /></label>
        {(mode === 'code' || mode === 'resetCode') && <label className="fi"><span>{t('auth.code')}</span>
          <input className="fe-input mono" inputMode="numeric" autoComplete="one-time-code" required pattern="[0-9]{6,10}" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} autoFocus /></label>}
        {needsPw && <label className="fi"><span>{t(mode === 'resetCode' ? 'auth.newPassword' : 'auth.password')}</span>
          <input className="fe-input" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} required minLength={mode === 'in' ? 1 : 10} value={pw} onChange={e => setPw(e.target.value)} /></label>}
        {err && <p className="notice" role="alert">{err}</p>}
        {msg && <p className="notice ok" role="status">{msg}</p>}
        <button className="topcreate" type="submit" disabled={busy}>{busy ? '…' : t(btn[mode])}</button>
        <div className="auth-links">
          {mode !== 'in' && <button type="button" className="linkbtn small" onClick={() => go('in')}>{t('auth.toIn')}</button>}
          {mode !== 'up' && mode !== 'code' && <button type="button" className="linkbtn small" onClick={() => go('up')}>{t('auth.toUp')}</button>}
          {mode === 'in' && <button type="button" className="linkbtn small" onClick={() => go('reset')}>{t('auth.toReset')}</button>}
          {mode === 'in' && <button type="button" className="linkbtn small" onClick={() => go('code')}>{t('auth.haveCode')}</button>}
        </div>
      </form>
    </div>
  );
}

/** Opened from a password-reset email link: already signed in, so only the new password is asked for. */
export function NewPassword() {
  const t = useT();
  const [pw, setPw] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { if (pw.length < 10) throw new Error(t('auth.pwShort')); await setPassword(pw); history.replaceState(null, '', location.pathname); }
    catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    setBusy(false);
  };
  return (
    <div className="auth">
      <form className="auth-card" onSubmit={e => void submit(e)}>
        <div className="auth-brand"><Ic.ThreadMark /><b>{t('brand.name')}</b></div>
        <h1 className="page-h">{t('auth.resetCodeTitle')}</h1>
        <p className="muted small">{t('auth.newPwHelp')}</p>
        <label className="fi"><span>{t('auth.newPassword')}</span>
          <input className="fe-input" type="password" autoComplete="new-password" required minLength={10} value={pw} onChange={e => setPw(e.target.value)} autoFocus /></label>
        {err && <p className="notice" role="alert">{err}</p>}
        <button className="topcreate" type="submit" disabled={busy}>{busy ? '…' : t('auth.resetCodeBtn')}</button>
      </form>
    </div>
  );
}

/** Signed in, but nobody invited this email: the database gives such accounts nothing at all. */
export function NoAccess() {
  const t = useT();
  const email = useCloud(s => s.email);
  return (
    <div className="auth"><div className="auth-card">
      <div className="auth-brand"><Ic.ThreadMark /><b>{t('brand.name')}</b></div>
      <h1 className="page-h">{t('auth.noAccess')}</h1>
      <p className="muted">{t('auth.noAccessHelp', { email })}</p>
      <button className="tbx" onClick={() => void signOut()}>{t('auth.signOut')}</button>
    </div></div>
  );
}

/** Team mode could not start (project unreachable, tables missing...). */
export function CloudError({ error, onLocal }: { error: string; onLocal: () => void }) {
  const t = useT();
  return (
    <div className="auth"><div className="auth-card">
      <h1 className="page-h">{t('auth.errTitle')}</h1>
      <p className="notice">{error}</p>
      <p className="muted small">{t('auth.errHelp')}</p>
      <div className="auth-links"><button className="tbx" onClick={() => location.reload()}>{t('state.reload')}</button><button className="tbx" onClick={onLocal}>{t('auth.useLocal')}</button></div>
    </div></div>
  );
}
