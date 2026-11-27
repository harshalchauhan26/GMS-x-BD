// Set up the team database and prove its security rules, using the project's Postgres connection string.
//   node scripts/setup-db.mjs            apply supabase/schema.sql, then run the rule checks
//   node scripts/setup-db.mjs --check    only run the rule checks
// The connection string is read from BD_DB_URL or the file %LOCALAPPDATA%\bd-dashboard\db-url (~/.bd-dashboard/db-url
// elsewhere). It is never printed. The checks run inside one transaction that is rolled back: nothing they create stays.
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';

const dir = process.env.BD_KEYS_DIR || (process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'bd-dashboard') : join(homedir(), '.bd-dashboard'));
const file = join(dir, 'db-url');
const url = (process.env.BD_DB_URL || (existsSync(file) ? readFileSync(file, 'utf8') : '')).trim();
if (!/^postgres(ql)?:\/\//.test(url)) { console.log(`No connection string. Put it in ${file} (one line), then run this again.`); process.exit(1); }
if (/\[YOUR-PASSWORD\]/i.test(url)) { console.log('The connection string still says [YOUR-PASSWORD]: replace it with the database password, keep the rest.'); process.exit(1); }
const host = (() => { try { return new URL(url).hostname; } catch { return '?'; } })();
// Supabase's certificate chain is not a public one; verify it when its CA file is present, otherwise encrypt without verifying
const caFile = join(dir, 'supabase-ca.crt');
const ssl = existsSync(caFile) ? { ca: readFileSync(caFile, 'utf8') } : { rejectUnauthorized: false };

const client = new pg.Client({ connectionString: url, ssl, connectionTimeoutMillis: 15000 });
try { await client.connect(); }
catch (e) { console.log(`Could not connect to ${host}: ${String(e.message).replace(url, '<hidden>')}`); console.log('Use the "Session pooler" string from Supabase → Connect (the direct one is IPv6-only on the free plan).'); process.exit(1); }
console.log(`Connected to ${host}${ssl.ca ? ' (certificate verified)' : ' (encrypted; add supabase-ca.crt to verify the certificate)'}`);

if (!process.argv.includes('--check')) {
  const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  await client.query(sql);
  console.log('Schema applied: tables, security rules, triggers, live updates.');
}

// ---------------------------------------------------------------- rule checks, as simulated signed-in people
let failed = 0;
const ok = (name, cond, note = '') => { if (!cond) failed++; console.log(cond ? 'PASS' : 'FAIL', name, note); };
const OWNER = '0e000000-0000-4000-8000-000000000001', MEMBER = '0e000000-0000-4000-8000-000000000002', OUTSIDER = '0e000000-0000-4000-8000-000000000003', OTHER_ORG_USER = '0e000000-0000-4000-8000-000000000004';
const q = (text, params) => client.query(text, params);
/** Run as a signed-in person (or signed out) until the next `as`. */
async function as(uid) {
  await q('reset role');
  if (uid === 'anon') { await q('set local role anon'); await q(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`); return; }
  await q('set local role authenticated');
  await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })]);
}
/** Does this statement get refused (error) or touch no rows? */
async function refused(text, params) {
  await q('savepoint s');
  try { const r = await q(text, params); await q('release savepoint s'); return r.rowCount === 0; }
  catch { await q('rollback to savepoint s'); return true; }
}
async function rows(text, params) { await q('savepoint s'); try { const r = await q(text, params); await q('release savepoint s'); return r.rows; } catch (e) { if (process.env.BD_DEBUG) console.log('  (db said:', e.message + ')'); await q('rollback to savepoint s'); return null; } }

await q('begin');
try {
  // test people and two companies, created as the database owner (bypassing the rules), all rolled back at the end
  // companies first: with one present, the sign-up rule does not make a test person the first owner
  const org = (await q(`insert into public.orgs (name) values ('verify') returning id`)).rows[0].id;
  const org2 = (await q(`insert into public.orgs (name) values ('verify-other') returning id`)).rows[0].id;
  for (const [id, email] of [[OWNER, 'verify-owner@example.test'], [MEMBER, 'verify-member@example.test'], [OUTSIDER, 'verify-outsider@example.test'], [OTHER_ORG_USER, 'verify-other@example.test']])
    await q(`insert into auth.users (id, email, aud, role) values ($1, $2, 'authenticated', 'authenticated') on conflict (id) do nothing`, [id, email]);
  ok('sign-up without an invite creates no profile', (await q('select count(*)::int n from public.profiles where id = any($1)', [[OWNER, MEMBER, OUTSIDER, OTHER_ORG_USER]])).rows[0].n === 0);
  await q(`insert into public.profiles (id, org_id, email, role) values ($1, $2, 'verify-owner@example.test', 'owner'), ($3, $2, 'verify-member@example.test', 'member'), ($4, $5, 'verify-other@example.test', 'owner')`, [OWNER, org, MEMBER, OTHER_ORG_USER, org2]);
  const rec = (kind, id, owner, by, o = org) => q(`insert into public.records (org_id, workspace_id, kind, id, data, owner_id, created_by) values ($1, 'w1', $2, $3, '{}', $4, $5)`, [o, kind, id, owner, by]);
  await rec('line', 'd-owner', OWNER, OWNER); await rec('view', 'v-owner', null, OWNER); await rec('transcript', 't1', null, OWNER);
  await rec('line', 'd-elsewhere', OTHER_ORG_USER, OTHER_ORG_USER, org2);

  // signed out
  await as('anon');
  ok('signed out: reads nothing', (await rows('select * from public.records')) === null || (await rows('select * from public.records')).length === 0);
  ok('signed out: writes nothing', await refused(`insert into public.records (org_id, workspace_id, kind, id, data) values ($1, 'w1', 'line', 'x', '{}')`, [org]));

  // a member
  await as(MEMBER);
  const seen = (await rows(`select id from public.records where workspace_id = 'w1'`)).map(r => r.id);
  ok('member sees the company\'s deals and transcripts', seen.includes('d-owner') && seen.includes('t1'));
  ok('member does not see the owner\'s private view', !seen.includes('v-owner'));
  ok('member does not see another company', !seen.includes('d-elsewhere'));
  ok('member cannot change the owner\'s deal', await refused(`update public.records set data = '{"x":1}' where id = 'd-owner'`));
  ok('member cannot delete the owner\'s deal', await refused(`delete from public.records where id = 'd-owner'`));
  ok('member cannot take the owner\'s deal over', await refused(`update public.records set owner_id = $1 where id = 'd-owner'`, [MEMBER]));
  ok('member can add their own deal', !(await refused(`insert into public.records (org_id, workspace_id, kind, id, data, owner_id, created_by) values ($1, 'w1', 'line', 'd-member', '{}', $2, $2)`, [org, MEMBER])));
  ok('member can change their own deal', !(await refused(`update public.records set data = '{"y":1}' where id = 'd-member'`)));
  ok('member cannot add a deal for someone else', await refused(`insert into public.records (org_id, workspace_id, kind, id, data, owner_id, created_by) values ($1, 'w1', 'line', 'd-forge', '{}', $2, $3)`, [org, OWNER, MEMBER]));
  ok('member cannot pretend to be someone else', await refused(`insert into public.records (org_id, workspace_id, kind, id, data, created_by) values ($1, 'w1', 'comment', 'c-forge', '{}', $2)`, [org, OWNER]));
  ok('member cannot add transcripts or settings', await refused(`insert into public.records (org_id, workspace_id, kind, id, data, created_by) values ($1, 'w1', 'transcript', 't2', '{}', $2)`, [org, MEMBER]));
  ok('member cannot write into another company', await refused(`insert into public.records (org_id, workspace_id, kind, id, data, owner_id, created_by) values ($1, 'w1', 'line', 'd-x', '{}', $2, $2)`, [org2, MEMBER]));
  ok('member can comment', !(await refused(`insert into public.records (org_id, workspace_id, kind, id, data, created_by) values ($1, 'w1', 'comment', 'c-m', '{}', $2)`, [org, MEMBER])));
  ok('member cannot make themselves admin', await refused(`update public.profiles set role = 'admin' where id = $1`, [MEMBER]));
  ok('member cannot move to another team or company', await refused(`update public.profiles set org_id = $2 where id = $1`, [MEMBER, org2]));
  ok('member can rename themselves', !(await refused(`update public.profiles set name = 'Riya' where id = $1`, [MEMBER])));
  ok('member cannot invite people', await refused(`insert into public.invites (email, org_id, invited_by) values ('x@example.test', $1, $2)`, [org, MEMBER]));
  ok('member cannot see invites', ((await rows('select * from public.invites')) ?? []).length === 0);
  // changing a row keeps its creator and company
  await q(`update public.records set created_by = $2 where id = 'd-member' and created_by = $1`, [MEMBER, OWNER]).catch(() => {});
  await as(OWNER);
  ok('a row keeps its creator', (await rows(`select created_by from public.records where id = 'd-member'`))[0]?.created_by === MEMBER);

  // the owner / an admin
  ok('owner can change the member\'s deal', !(await refused(`update public.records set data = '{"z":1}' where id = 'd-member'`)));
  ok('owner can invite', !(await refused(`insert into public.invites (email, org_id, role, invited_by) values ('new@example.test', $1, 'member', $2)`, [org, OWNER])));
  ok('nobody can be invited as owner', await refused(`insert into public.invites (email, org_id, role, invited_by) values ('boss@example.test', $1, 'owner', $2)`, [org, OWNER]));
  ok('owner can make the member an admin', !(await refused(`update public.profiles set role = 'admin' where id = $1`, [MEMBER])));
  await as(MEMBER);   // now an admin
  ok('an admin cannot touch the owner\'s role', await refused(`update public.profiles set role = 'member' where id = $1`, [OWNER]));
  ok('an admin cannot remove the owner', await refused(`delete from public.profiles where id = $1`, [OWNER]));
  ok('an admin still cannot read the owner\'s private view', !((await rows(`select id from public.records where id = 'v-owner'`)) ?? []).length);
  await as(OWNER);
  ok('the last owner cannot step down', await refused(`update public.profiles set role = 'admin' where id = $1`, [OWNER]));

  // someone who signed up without an invite
  await as(OUTSIDER);
  ok('an uninvited account sees nothing', ((await rows('select * from public.records')) ?? []).length === 0 && ((await rows('select * from public.profiles')) ?? []).length === 0);
  ok('an uninvited account writes nothing', await refused(`insert into public.records (org_id, workspace_id, kind, id, data, created_by) values ($1, 'w1', 'comment', 'c-o', '{}', $2)`, [org, OUTSIDER]));
} finally {
  await q('rollback');      // every test row, person and company disappears
  await client.end();
}
console.log(failed ? `\n${failed} rule(s) FAILED` : '\nAll rules hold. Nothing was left in the database.');
process.exit(failed ? 1 : 0);
