// Team mode: Supabase holds the company's data, sign-in and live updates. Without a configured project the app stays in
// local mode (this browser only) exactly as before. Who may see and change what is enforced by the database itself
// (supabase/schema.sql); the same rules run here (lib/access.ts) so nobody is offered an edit the server would refuse.
import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import { create } from 'zustand';
import type { AppSchema } from '../config/schema';
import type { AppData, Member } from './types';
import { localRepo, Repo, setRepo } from './repo';
import type { Role } from '../lib/roles';
import { DATA_KINDS, fromRows, isEcho, plan, remember, Row, rowKey, Snapshot, toRows } from '../lib/sync';
import type { Kind, Me } from '../lib/access';

// ---------------------------------------------------------------- configuration (URL + publishable key: both public by design)
export interface CloudConfig { url: string; anonKey: string }
const CFG = 'bd.cloud';
const env = (import.meta as unknown as { env?: Record<string, string> }).env ?? {};
/**
 * A Supabase project (https://<ref>.supabase.co), or our own Cloudflare Worker that relays to it (https://<name>.<account>.workers.dev),
 * needed where ISPs block supabase.co. The page's security policy allows exactly these two kinds of address.
 */
export const validProjectUrl = (u: string) => {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && (/^[a-z0-9-]+\.supabase\.co$/.test(x.hostname) || /^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(x.hostname)) && (x.pathname === '/' || x.pathname === '');
  } catch { return false; }
};
export function cloudConfig(): CloudConfig | null {
  if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY) return { url: env.VITE_SUPABASE_URL, anonKey: env.VITE_SUPABASE_ANON_KEY };
  try { const c = JSON.parse(localStorage.getItem(CFG) ?? 'null') as CloudConfig | null; return c && validProjectUrl(c.url) && c.anonKey ? c : null; } catch { return null; }
}
export function saveCloudConfig(c: CloudConfig | null) {
  if (c && (!validProjectUrl(c.url.trim()) || !/^[\w.-]{20,}$/.test(c.anonKey.trim()))) throw new Error('That is not a Supabase project URL (https://<project>.supabase.co) or proxy address (https://<name>.<account>.workers.dev), with its publishable key.');
  try { if (c) localStorage.setItem(CFG, JSON.stringify({ url: c.url.trim().replace(/\/$/, ''), anonKey: c.anonKey.trim() })); else localStorage.removeItem(CFG); } catch { /* storage blocked */ }
}

// ---------------------------------------------------------------- state the UI reads
export interface Profile { id: string; org_id: string; email: string; name: string; role: Role; team_id: string | null }
export interface Team { id: string; name: string }
export interface Invite { email: string; name: string; role: 'admin' | 'member'; team_id: string | null; created_at: string }
type Status = 'off' | 'loading' | 'signedOut' | 'noAccess' | 'ready' | 'error';
interface CloudState {
  status: Status; error: string; email: string;
  /** Arrived from a password-reset email link: signed in, but the new password is not set yet. */
  recovery: boolean;
  profile: Profile | null; orgName: string; people: Profile[]; teams: Team[]; invites: Invite[];
}
export const useCloud = create<CloudState>(() => ({ status: cloudConfig() ? 'loading' : 'off', recovery: typeof location !== 'undefined' && /type=recovery/.test(location.hash), error: '', email: '', profile: null, orgName: '', people: [], teams: [], invites: [] }));
export const isCloud = () => useCloud.getState().status === 'ready';

let client: SupabaseClient | null = null;
/** Tests hand in a fake. */
export function __setClient(c: unknown) { client = c as SupabaseClient; }
async function db(): Promise<SupabaseClient> {
  if (client) return client;
  const c = cloudConfig(); if (!c) throw new Error('Team sync is not set up.');
  const { createClient } = await import('@supabase/supabase-js');
  client = createClient(c.url, c.anonKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'bd.cloud.session' } });
  return client;
}
/** The signed-in member's token for the hosted intake API; null in local mode or when signed out. */
export async function accessToken(): Promise<string | null> {
  if (!client && !cloudConfig()) return null;
  try { return (await (await db()).auth.getSession()).data.session?.access_token ?? null; } catch { return null; }
}
const me = (): Me | undefined => { const p = useCloud.getState().profile; return p ? { id: p.id, role: p.role } : undefined; };
const orgId = () => useCloud.getState().profile!.org_id;

// ---------------------------------------------------------------- people
const TINTS = [['#FCEBDD', '#9A5012'], ['#DDF1E6', '#1E6B4F'], ['#E8EBF8', '#3245A8'], ['#F3E6F2', '#7A3576'], ['#F8EDD6', '#80530A'], ['#DFF0F1', '#17666C']];
export function toMember(p: Profile): Member {
  const name = p.name || p.email.split('@')[0];
  const h = [...p.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7), [bg, fg] = TINTS[h % TINTS.length];
  return { id: p.id, name, role: p.role, initials: name.split(/\s+/).map(w => w[0]?.toUpperCase() ?? '').slice(0, 2).join('') || '?', bg, fg, email: p.email, teamId: p.team_id };
}
let onPeople: ((m: Member[]) => void) | null = null;
async function loadPeople() {
  const c = await db();
  const [ppl, teams, org] = await Promise.all([
    c.from('profiles').select('id, org_id, email, name, role, team_id').order('name'),
    c.from('teams').select('id, name').order('name'),
    c.from('orgs').select('name').maybeSingle(),
  ]);
  const staff = ['owner', 'admin'].includes(useCloud.getState().profile?.role ?? '');
  const inv = staff ? await c.from('invites').select('email, name, role, team_id, created_at').order('created_at') : { data: [] as Invite[] };
  useCloud.setState({ people: (ppl.data ?? []) as Profile[], teams: (teams.data ?? []) as Team[], invites: (inv.data ?? []) as Invite[], orgName: org.data?.name ?? '' });
  onPeople?.(((ppl.data ?? []) as Profile[]).map(toMember));
}

// ---------------------------------------------------------------- the repo: what the data store reads and writes in team mode
const seen: Snapshot = new Map();
let pendingSave: { ws: string; d: AppData } | null = null, timer: ReturnType<typeof setTimeout> | null = null;
let onError: ((msg: string) => void) | null = null;

async function fetchAll(ws: string): Promise<(Row & { created_by: string })[]> {
  const c = await db(), out: (Row & { created_by: string })[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await c.from('records').select('workspace_id, kind, id, data, owner_id, created_by').eq('workspace_id', ws).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as (Row & { created_by: string })[]));
    if (!data || data.length < 1000) return out;
  }
}

/** Send what changed since the last sync: new rows inserted, changed rows updated, removed rows deleted. */
export async function writeRows(ws: string, rows: Row[], kinds: ReadonlySet<string>) {
  const c = await db(), p = plan(ws, rows, seen, me(), kinds), org = orgId();
  const key = (r: Row) => ({ org_id: org, workspace_id: ws, kind: r.kind, id: r.id });
  if (p.inserts.length) {
    const { error } = await c.from('records').insert(p.inserts.map(r => ({ ...key(r), data: r.data, owner_id: r.owner_id, created_by: r.created_by })));
    if (error) throw new Error(error.message);
    p.inserts.forEach(r => remember(seen, ws, r));
  }
  for (const r of p.updates) {
    const { error } = await c.from('records').update({ data: r.data, owner_id: r.owner_id }).match(key(r));
    if (error) throw new Error(error.message);
    remember(seen, ws, { ...r, created_by: seen.get(rowKey(ws, r.kind, r.id))?.createdBy ?? null });
  }
  for (const r of p.deletes) {
    const { error } = await c.from('records').delete().match(key(r));
    if (error) throw new Error(error.message);
    seen.delete(rowKey(ws, r.kind, r.id));
  }
  return p;
}
async function flush() {
  timer = null;
  const job = pendingSave; pendingSave = null;
  if (!job) return;
  try { await writeRows(job.ws, toRows(job.ws, job.d), DATA_KINDS); }
  catch (e) { onError?.(`Not saved to the team: ${e instanceof Error ? e.message : 'unknown error'}. Your change stays on this screen; reload to see the shared version.`); }
}

export const cloudRepo: Repo = {
  async loadSchema(ws) {
    const { data } = await (await db()).from('records').select('data, owner_id, created_by').match({ workspace_id: ws, kind: 'schema', id: 'schema' }).maybeSingle();
    if (data) remember(seen, ws, { kind: 'schema', id: 'schema', data: data.data, owner_id: null, created_by: data.created_by });
    return (data?.data as AppSchema | undefined) ?? null;
  },
  async saveSchema(ws, s) {
    try { await writeRows(ws, [{ workspace_id: ws, kind: 'schema', id: 'schema', data: s, owner_id: null }], new Set(['schema'])); }
    catch (e) { onError?.(`Settings not saved to the team: ${e instanceof Error ? e.message : ''}`); }
  },
  async loadData(ws) {
    const rows = (await fetchAll(ws)).filter(r => r.kind !== 'schema');
    for (const k of [...seen.keys()]) if (k.startsWith(ws + '|') && !k.startsWith(ws + '|schema|')) seen.delete(k);
    rows.forEach(r => remember(seen, ws, r));
    const d = fromRows(rows) as AppData;
    d.members = useCloud.getState().people.map(toMember);
    return d;
  },
  async saveData(ws, d) {
    pendingSave = { ws, d };
    if (!timer) timer = setTimeout(() => void flush(), 300);     // a burst of edits goes out as one sync
  },
};

// ---------------------------------------------------------------- live updates
let channel: RealtimeChannel | null = null;
export interface LiveHandlers {
  activeWs: () => string;
  apply: (kind: Kind, id: string, data: unknown | null) => void;
  orgList: (kind: 'workspace' | 'company', id: string, data: unknown | null) => void;
}
async function subscribe(h: LiveHandlers) {
  const c = await db(), org = orgId();
  channel?.unsubscribe();
  channel = c.channel('org:' + org)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `org_id=eq.${org}` }, payload => {
      const gone = payload.eventType === 'DELETE';
      const r = (gone ? payload.old : payload.new) as Row & { created_by?: string };
      if (!r?.kind) return;
      if (r.workspace_id === '_org' && (r.kind === 'workspace' || r.kind === 'company')) return h.orgList(r.kind, r.id, gone ? null : r.data);
      if (r.workspace_id !== h.activeWs()) return;
      if (gone) { seen.delete(rowKey(r.workspace_id, r.kind, r.id)); return h.apply(r.kind, r.id, null); }
      if (isEcho(seen, r.workspace_id, r)) return;          // our own write coming back
      remember(seen, r.workspace_id, r);
      h.apply(r.kind, r.id, r.data);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `org_id=eq.${org}` }, () => void loadPeople())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'teams', filter: `org_id=eq.${org}` }, () => void loadPeople())
    .subscribe();
}

// ---------------------------------------------------------------- sign-in lifecycle
export interface StartHooks extends LiveHandlers {
  people: (m: Member[]) => void;
  signedIn: (userId: string) => Promise<void>;       // switch the app to this user and load the data
  error: (msg: string) => void;
}
export async function startCloud(h: StartHooks) {
  if (!cloudConfig()) { useCloud.setState({ status: 'off' }); return; }
  onPeople = h.people; onError = h.error;
  try {
    const c = await db();
    const enter = async (userId: string, email: string) => {
      useCloud.setState({ status: 'loading', email });
      const { data: profile, error } = await c.from('profiles').select('id, org_id, email, name, role, team_id').eq('id', userId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!profile) { useCloud.setState({ status: 'noAccess' }); return; }
      useCloud.setState({ profile: profile as Profile });
      await loadPeople();
      setRepo(cloudRepo);
      await h.signedIn(userId);
      await subscribe(h);
      useCloud.setState({ status: 'ready' });
    };
    c.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') useCloud.setState({ recovery: true });
      if (event === 'SIGNED_OUT') { channel?.unsubscribe(); setRepo(localRepo); seen.clear(); useCloud.setState({ status: 'signedOut', profile: null, people: [], email: '' }); }
      else if (event === 'SIGNED_IN' && session && useCloud.getState().status !== 'ready' && useCloud.getState().status !== 'loading') void enter(session.user.id, session.user.email ?? '').catch(e => useCloud.setState({ status: 'error', error: String(e?.message ?? e) }));
    });
    const { data: { session } } = await c.auth.getSession();
    if (session) await enter(session.user.id, session.user.email ?? '');
    else useCloud.setState({ status: 'signedOut' });
  } catch (e) { useCloud.setState({ status: 'error', error: e instanceof Error ? e.message : String(e) }); }
}
export async function signIn(email: string, password: string) { const { error } = await (await db()).auth.signInWithPassword({ email: email.trim(), password }); if (error) throw new Error(error.message); }
export async function signUp(email: string, password: string) {
  const { data, error } = await (await db()).auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: location.origin } });
  if (error) throw new Error(error.message);
  return !data.session;   // true = confirm by email first
}
/** Confirm a sign-up or a password reset with the 6-digit code from the email (links point at the blocked supabase.co). */
export async function verifyCode(email: string, token: string, type: 'email' | 'recovery') {
  const { error } = await (await db()).auth.verifyOtp({ email: email.trim(), token: token.trim(), type });
  if (error) throw new Error(error.message);
}
export async function setPassword(password: string) { const { error } = await (await db()).auth.updateUser({ password }); if (error) throw new Error(error.message); useCloud.setState({ recovery: false }); }
export async function resetPassword(email: string) { const { error } = await (await db()).auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin }); if (error) throw new Error(error.message); }
export async function signOut() { await (await db()).auth.signOut(); }

// ---------------------------------------------------------------- admin: people, teams, invites (the database enforces who may)
const run = async (q: PromiseLike<{ error: { message: string } | null }>) => { const { error } = await q; if (error) throw new Error(error.message); await loadPeople(); };
export const updatePerson = async (id: string, patch: Partial<Pick<Profile, 'name' | 'role' | 'team_id'>>) => run((await db()).from('profiles').update(patch).eq('id', id));
export const removePerson = async (id: string) => run((await db()).from('profiles').delete().eq('id', id));
export const invite = async (i: { email: string; name: string; role: 'admin' | 'member'; team_id: string | null }) =>
  run((await db()).from('invites').insert({ ...i, email: i.email.trim().toLowerCase(), org_id: orgId(), invited_by: useCloud.getState().profile!.id }));
export const revokeInvite = async (email: string) => run((await db()).from('invites').delete().eq('email', email));
export const addTeam = async (name: string) => run((await db()).from('teams').insert({ name: name.trim(), org_id: orgId() }));
export const renameTeam = async (id: string, name: string) => run((await db()).from('teams').update({ name: name.trim() }).eq('id', id));
export const deleteTeam = async (id: string) => run((await db()).from('teams').delete().eq('id', id));

// ---------------------------------------------------------------- workspaces and companies (company-wide lists)
export async function loadOrgLists() {
  const rows = await fetchAll('_org');
  rows.forEach(r => remember(seen, '_org', r));
  return { workspaces: rows.filter(r => r.kind === 'workspace').map(r => r.data), companies: rows.filter(r => r.kind === 'company').map(r => r.data) };
}
export async function saveOrgList(kind: 'workspace' | 'company', items: { id: string }[]) {
  try { await writeRows('_org', items.map(it => ({ workspace_id: '_org', kind: kind as Kind, id: it.id, data: it, owner_id: null })), new Set([kind])); }
  catch (e) { onError?.(`Not saved to the team: ${e instanceof Error ? e.message : ''}`); }
}

/**
 * One time, by the owner: copy what this browser holds (every workspace, its settings and data) into the team project.
 * People in the local demo are not real accounts, so everything they owned or wrote becomes the owner's.
 */
export async function importLocalData(local: { workspaces: { id: string; name: string; companyId: string }[]; companies: { id: string }[] }): Promise<number> {
  const p = useCloud.getState().profile; if (!p || p.role !== 'owner') throw new Error('Only the owner can do this.');
  const real = new Set(useCloud.getState().people.map(x => x.id)), mine = (id: unknown) => (typeof id === 'string' && real.has(id) ? id : p.id);
  let n = 0;
  for (const w of local.workspaces) {
    const d = await localRepo.loadData(w.id), s = await localRepo.loadSchema(w.id);
    if (d) {
      const data: AppData = {
        ...d,
        lines: d.lines.map(l => ({ ...l, createdBy: mine(l.createdBy), fields: { ...l.fields, ...(l.fields.owner ? { owner: mine(l.fields.owner) } : {}) } })),
        comments: d.comments.map(c => ({ ...c, authorId: mine(c.authorId) })),
        activity: d.activity.map(a => ({ ...a, actorId: mine(a.actorId) })),
      };
      const rows = toRows(w.id, data);
      await writeRows(w.id, rows, DATA_KINDS); n += rows.length;
    }
    if (s) await writeRows(w.id, [{ workspace_id: w.id, kind: 'schema', id: 'schema', data: s, owner_id: null }], new Set(['schema']));
  }
  await saveOrgList('company', local.companies);
  await saveOrgList('workspace', local.workspaces);
  return n;
}
