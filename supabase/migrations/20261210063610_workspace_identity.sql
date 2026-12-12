begin;

create schema if not exists workspace_internal;
revoke all on schema workspace_internal from public, anon, authenticated, service_role;

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 160),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_memberships (
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'recruiter', 'viewer')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  primary key (user_id, workspace_id)
);

create index if not exists workspace_memberships_workspace_id_idx
  on public.workspace_memberships (workspace_id);

create table if not exists workspace_internal.workspace_changes (
  id uuid primary key default gen_random_uuid(),
  recorded_at timestamptz not null default clock_timestamp(),
  database_actor name not null,
  relation_name name not null,
  operation text not null,
  previous_state jsonb,
  next_state jsonb
);

alter table public.workspaces enable row level security;
alter table public.workspace_memberships enable row level security;
alter table workspace_internal.workspace_changes enable row level security;

revoke all on public.workspaces, public.workspace_memberships, workspace_internal.workspace_changes
  from public, anon, authenticated, service_role;
grant select on public.workspaces, public.workspace_memberships to service_role;

create or replace function workspace_internal.record_workspace_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  if tg_op = 'UPDATE' and old is not distinct from new then
    return null;
  end if;

  insert into workspace_internal.workspace_changes (
    database_actor, relation_name, operation, previous_state, next_state
  ) values (
    coalesce(nullif(current_setting('role', true), 'none'), session_user), tg_table_name, tg_op,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return null;
end;
$$;

revoke all on function workspace_internal.record_workspace_change()
  from public, anon, authenticated, service_role;

drop trigger if exists record_workspace_changes on public.workspaces;
create trigger record_workspace_changes
  after insert or update or delete on public.workspaces
  for each row execute function workspace_internal.record_workspace_change();

drop trigger if exists record_workspace_membership_changes on public.workspace_memberships;
create trigger record_workspace_membership_changes
  after insert or update or delete on public.workspace_memberships
  for each row execute function workspace_internal.record_workspace_change();

commit;
