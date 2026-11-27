// Check the team project's security rules from the outside, with real accounts. Changes nothing it does not clean up.
//   BD_SUPABASE_URL=... BD_SUPABASE_KEY=<publishable key> BD_OWNER_EMAIL=... BD_OWNER_PASSWORD=... [BD_MEMBER_EMAIL=... BD_MEMBER_PASSWORD=...] node scripts/verify-team.mjs
// Prints PASS/FAIL per rule. Passwords are read from the environment and never printed.
import { createClient } from '@supabase/supabase-js';

const { BD_SUPABASE_URL: url, BD_SUPABASE_KEY: key } = process.env;
if (!url || !key) { console.log('Set BD_SUPABASE_URL and BD_SUPABASE_KEY.'); process.exit(1); }
let failed = 0;
const ok = (name, cond, note = '') => { if (!cond) failed++; console.log(cond ? 'PASS' : 'FAIL', name, note); };
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

// ---- signed out: nothing at all
const anon = client();
for (const t of ['records', 'profiles', 'orgs', 'teams', 'invites']) {
  const { data, error } = await anon.from(t).select('*').limit(1);
  ok(`signed out cannot read ${t}`, !!error || (data ?? []).length === 0, error?.message ?? '');
}
const ins = await anon.from('records').insert({ org_id: '00000000-0000-0000-0000-000000000000', workspace_id: 'w1', kind: 'line', id: 'x', data: {} });
ok('signed out cannot write', !!ins.error);

async function signIn(email, password) {
  const c = client();
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`${email}: ${error.message}`);
  const { data: profile } = await c.from('profiles').select('*').eq('id', data.user.id).maybeSingle();
  return { c, user: data.user, profile };
}

if (process.env.BD_OWNER_EMAIL) {
  const o = await signIn(process.env.BD_OWNER_EMAIL, process.env.BD_OWNER_PASSWORD);
  ok('owner has a profile with role owner', o.profile?.role === 'owner', o.profile?.role ?? 'no profile');
  const org = o.profile.org_id, tag = 'verify-' + Date.now();
  // the owner writes a deal they own, a private view
  const deal = { org_id: org, workspace_id: tag, kind: 'line', id: 'd-owner', data: { id: 'd-owner', title: 'owner deal', fields: { owner: o.user.id } }, owner_id: o.user.id, created_by: o.user.id };
  ok('owner can add a deal', !(await o.c.from('records').insert(deal)).error);
  ok('owner can add a private view', !(await o.c.from('records').insert({ org_id: org, workspace_id: tag, kind: 'view', id: 'v-owner', data: { id: 'v-owner' }, created_by: o.user.id })).error);
  ok('owner cannot forge another creator', !!(await o.c.from('records').insert({ org_id: org, workspace_id: tag, kind: 'comment', id: 'c-forged', data: {}, created_by: '00000000-0000-0000-0000-000000000001' })).error);

  if (process.env.BD_MEMBER_EMAIL) {
    const m = await signIn(process.env.BD_MEMBER_EMAIL, process.env.BD_MEMBER_PASSWORD);
    ok('member has a member profile in the same company', m.profile?.role === 'member' && m.profile?.org_id === org, m.profile?.role ?? 'no profile');
    const seen = await m.c.from('records').select('id, kind').eq('workspace_id', tag);
    ok('member sees the owner\'s deal', (seen.data ?? []).some(r => r.id === 'd-owner'));
    ok('member does NOT see the owner\'s private view', !(seen.data ?? []).some(r => r.id === 'v-owner'));
    const upd = await m.c.from('records').update({ data: { title: 'hijacked' } }).match({ org_id: org, workspace_id: tag, kind: 'line', id: 'd-owner' }).select();
    ok('member cannot change the owner\'s deal', (upd.data ?? []).length === 0);
    const del = await m.c.from('records').delete().match({ org_id: org, workspace_id: tag, kind: 'line', id: 'd-owner' }).select();
    ok('member cannot delete the owner\'s deal', (del.data ?? []).length === 0);
    ok('member can add their own deal', !(await m.c.from('records').insert({ org_id: org, workspace_id: tag, kind: 'line', id: 'd-member', data: { id: 'd-member' }, owner_id: m.user.id, created_by: m.user.id })).error);
    ok('member cannot add a deal owned by someone else', !!(await m.c.from('records').insert({ org_id: org, workspace_id: tag, kind: 'line', id: 'd-forge', data: {}, owner_id: o.user.id, created_by: m.user.id })).error);
    ok('member cannot add transcripts or settings', !!(await m.c.from('records').insert({ org_id: org, workspace_id: tag, kind: 'transcript', id: 't1', data: {}, created_by: m.user.id })).error);
    ok('member can comment', !(await m.c.from('records').insert({ org_id: org, workspace_id: tag, kind: 'comment', id: 'c-member', data: {}, created_by: m.user.id })).error);
    const promote = await m.c.from('profiles').update({ role: 'admin' }).eq('id', m.user.id);
    ok('member cannot make themselves admin', !!promote.error);
    ok('member cannot invite people', !!(await m.c.from('invites').insert({ email: 'x@example.com', org_id: org, invited_by: m.user.id })).error);
    // clean up the member's rows (allowed: comment); the owner removes the rest
    await m.c.from('records').delete().match({ workspace_id: tag, kind: 'comment', id: 'c-member' });
  }
  const cleanup = await o.c.from('records').delete().eq('workspace_id', tag).select();
  ok('owner cleaned up the test rows', !cleanup.error, `${(cleanup.data ?? []).length} removed`);
}
console.log(failed ? `\n${failed} rule(s) FAILED` : '\nall rules hold');
process.exit(failed ? 1 : 0);
