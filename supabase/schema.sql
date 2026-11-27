-- BD dashboard: team sync on Supabase. Run once: Supabase → SQL Editor → paste this file → Run.
--
-- Model: one company (org) with teams. Everyone in the company SEES everything; only an admin/owner, or the person who
-- owns or created a row, can CHANGE it. Saved views are private to each person. Only invited emails get access: the
-- first person to sign up becomes the owner, everyone after needs an invite from an admin.
-- All of it is enforced here, in the database (Row Level Security), not just in the app.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables
create table if not exists public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs on delete cascade,
  name text not null check (length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  org_id uuid not null references public.orgs on delete cascade,
  email text not null,
  name text not null default '' check (length(name) <= 80),
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  team_id uuid references public.teams on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.invites (
  email text primary key check (email = lower(email) and email like '%_@_%'),
  org_id uuid not null references public.orgs on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),   -- Owner is never handed out by invite
  team_id uuid references public.teams on delete set null,
  name text not null default '' check (length(name) <= 80),
  invited_by uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

-- Everything the app stores (deals, actions, comments, transcripts, agent runs, settings, saved views...) as one row each.
create table if not exists public.records (
  org_id uuid not null references public.orgs on delete cascade,
  workspace_id text not null check (length(workspace_id) <= 64),
  kind text not null check (kind in ('line', 'comment', 'attachment', 'activity', 'transcript', 'run', 'rule', 'intake',
                                     'schema', 'view', 'section', 'workspace', 'company')),
  id text not null check (length(id) <= 64),
  data jsonb not null check (octet_length(data::text) <= 1000000),
  owner_id uuid,                                          -- for deals and actions: who they are assigned to
  created_by uuid not null default auth.uid(),            -- no foreign key: rows outlive a removed person
  updated_at timestamptz not null default now(),
  primary key (org_id, workspace_id, kind, id)
);
create index if not exists records_ws on public.records (org_id, workspace_id);

-- ---------------------------------------------------------------- who am I (used by the rules below)
create or replace function public.my_org() returns uuid language sql stable security definer set search_path = public as
  $$ select org_id from profiles where id = auth.uid() $$;
create or replace function public.my_role() returns text language sql stable security definer set search_path = public as
  $$ select role from profiles where id = auth.uid() $$;
create or replace function public.is_staff() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce((select role in ('owner', 'admin') from profiles where id = auth.uid()), false) $$;
revoke all on function public.my_org(), public.my_role(), public.is_staff() from public, anon;
grant execute on function public.my_org(), public.my_role(), public.is_staff() to authenticated;

-- ---------------------------------------------------------------- row level security
alter table public.orgs enable row level security;
alter table public.teams enable row level security;
alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.records enable row level security;
-- nobody signed out gets anything
revoke all on public.orgs, public.teams, public.profiles, public.invites, public.records from anon;
-- signed-in people may use the tables at all (newer projects grant nothing by default); WHICH rows is decided by the rules below
grant usage on schema public to authenticated;
grant select, update on public.orgs to authenticated;
grant select, insert, update, delete on public.teams to authenticated;
grant select, update, delete on public.profiles to authenticated;
grant select, insert, delete on public.invites to authenticated;
grant select, insert, update, delete on public.records to authenticated;

drop policy if exists orgs_read on public.orgs;
drop policy if exists orgs_rename on public.orgs;
create policy orgs_read on public.orgs for select to authenticated using (id = my_org());
create policy orgs_rename on public.orgs for update to authenticated using (id = my_org() and my_role() = 'owner') with check (id = my_org());

drop policy if exists teams_read on public.teams;
drop policy if exists teams_manage on public.teams;
create policy teams_read on public.teams for select to authenticated using (org_id = my_org());
create policy teams_manage on public.teams for all to authenticated using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff());

drop policy if exists profiles_read on public.profiles;
drop policy if exists profiles_self on public.profiles;
drop policy if exists profiles_staff on public.profiles;
drop policy if exists profiles_remove on public.profiles;
create policy profiles_read on public.profiles for select to authenticated using (org_id = my_org());
create policy profiles_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_staff on public.profiles for update to authenticated using (org_id = my_org() and is_staff()) with check (org_id = my_org());
create policy profiles_remove on public.profiles for delete to authenticated using (org_id = my_org() and is_staff() and id <> auth.uid());

drop policy if exists invites_staff on public.invites;
create policy invites_staff on public.invites for all to authenticated
  using (org_id = my_org() and is_staff()) with check (org_id = my_org() and is_staff() and invited_by = auth.uid());

-- records: everyone in the company reads everything except other people's private saved views
drop policy if exists records_read on public.records;
drop policy if exists records_add on public.records;
drop policy if exists records_change on public.records;
drop policy if exists records_remove on public.records;
create policy records_read on public.records for select to authenticated
  using (org_id = my_org() and (kind not in ('view', 'section') or created_by = auth.uid()));
-- adding: admins anything; members their own deals/actions, comments, attachments, the activity log, their own views
create policy records_add on public.records for insert to authenticated with check (
  org_id = my_org() and created_by = auth.uid() and (
    is_staff()
    or kind in ('comment', 'attachment', 'activity', 'view', 'section')
    or (kind = 'line' and (owner_id is null or owner_id = auth.uid()))
  ));
-- changing: admins anything; members only deals/actions they own or created, and their own comments, attachments, views
create policy records_change on public.records for update to authenticated
  using (org_id = my_org() and (
    is_staff()
    or (kind = 'line' and (owner_id = auth.uid() or created_by = auth.uid()))
    or (kind in ('comment', 'attachment', 'view', 'section') and created_by = auth.uid())))
  with check (org_id = my_org() and (
    is_staff()
    or (kind = 'line' and (owner_id = auth.uid() or owner_id is null or created_by = auth.uid()))
    or (kind in ('comment', 'attachment', 'view', 'section') and created_by = auth.uid())));
create policy records_remove on public.records for delete to authenticated using (
  org_id = my_org() and (is_staff() or (kind in ('comment', 'attachment', 'view', 'section') and created_by = auth.uid())));

-- ---------------------------------------------------------------- guards the policies cannot express
-- a row keeps its creator and company; updated_at is the server's clock
create or replace function public.records_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then new.created_by := old.created_by; new.org_id := old.org_id; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists records_guard on public.records;
create trigger records_guard before insert or update on public.records for each row execute function public.records_guard();

-- roles: members cannot promote themselves; only an owner hands out or takes away Owner; the last owner stays
create or replace function public.profiles_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.role = 'owner' and (my_role() <> 'owner' or (select count(*) from profiles where org_id = old.org_id and role = 'owner') < 2) then
      raise exception 'Only an owner can remove an owner, and the last owner cannot be removed';
    end if;
    return old;
  end if;
  if new.org_id <> old.org_id or new.email <> old.email or new.id <> old.id then raise exception 'That cannot be changed'; end if;
  if new.role <> old.role or new.team_id is distinct from old.team_id then
    if not is_staff() then raise exception 'Only an admin can change roles or teams'; end if;
    if (new.role = 'owner' or old.role = 'owner') and my_role() <> 'owner' then raise exception 'Only an owner can grant or remove Owner'; end if;
    if old.role = 'owner' and new.role <> 'owner' and (select count(*) from profiles where org_id = old.org_id and role = 'owner') < 2 then
      raise exception 'The last owner cannot be demoted';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update or delete on public.profiles for each row execute function public.profiles_guard();

-- sign-up: an invited email joins its company with the invited role and team; the very first person becomes the owner;
-- anyone else gets an account but no profile, so every rule above gives them nothing
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare inv public.invites; o uuid;
begin
  select * into inv from public.invites where email = lower(new.email);
  if found then
    insert into public.profiles (id, org_id, email, name, role, team_id)
      values (new.id, inv.org_id, lower(new.email), coalesce(nullif(inv.name, ''), split_part(new.email, '@', 1)), inv.role, inv.team_id);
    delete from public.invites where email = inv.email;
  elsif not exists (select 1 from public.orgs) then
    insert into public.orgs (name) values ('Growify') returning id into o;
    insert into public.profiles (id, org_id, email, name, role) values (new.id, o, lower(new.email), split_part(new.email, '@', 1), 'owner');
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- live updates (they follow the same read rules)
do $$ begin
  begin alter publication supabase_realtime add table public.records; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.teams; exception when duplicate_object then null; end;
end $$;
