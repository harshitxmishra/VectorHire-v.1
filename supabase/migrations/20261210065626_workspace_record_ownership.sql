begin;

create table if not exists workspace_internal.verified_record_ownership (
  relation_name name not null,
  record_id bigint not null,
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  evidence_ref text not null check (evidence_ref ~ '^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$'),
  reviewed_fingerprint text not null check (reviewed_fingerprint ~ '^[0-9a-f]{64}$'),
  verified_by name not null default current_user,
  verified_at timestamptz not null default clock_timestamp(),
  primary key (relation_name, record_id)
);

alter table workspace_internal.verified_record_ownership enable row level security;
revoke all on workspace_internal.verified_record_ownership from public, anon, authenticated, service_role;

create or replace function workspace_internal.enforce_verified_record_owner()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
set timezone to 'UTC'
as $$
declare
  caller name := coalesce(nullif(current_setting('role', true), 'none'), session_user);
begin
  if tg_op = 'UPDATE' then
    if new.workspace_id is not distinct from old.workspace_id then
      -- Prevent moving an audited identity to a different record key.
      if old.workspace_id is null or new.id = old.id then return new; end if;
    end if;
    if old.workspace_id is not null then
      raise exception 'Verified record identity and ownership are immutable' using errcode = '23514';
    end if;
  end if;

  if new.workspace_id is null then return new; end if;

  if not has_schema_privilege(caller, 'workspace_internal', 'CREATE') or not exists (
    select 1 from workspace_internal.verified_record_ownership as verified
    where verified.relation_name = tg_table_name
      and verified.record_id = new.id
      and verified.workspace_id = new.workspace_id
      and verified.reviewed_fingerprint = encode(sha256(convert_to((to_jsonb(new) - 'workspace_id')::text, 'UTF8')), 'hex')
  ) then
    raise exception 'Record ownership requires an approved evidence entry' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function workspace_internal.enforce_verified_record_owner() from public, anon, authenticated, service_role;

do $$
declare
  resource text;
  column_list text;
  sequence_name regclass;
  legacy_rpc regprocedure;
begin
  foreach resource in array array[
    'dataset_uploads', 'candidates', 'job_descriptions', 'interviews',
    'offer_letters', 'job_match_results', 'email_logs', 'candidate_timeline',
    'workflow_audit_logs', 'sourced_prospects', 'agent_evaluation_traces',
    'ai_evaluation_cache', 'github_intelligence_cache'
  ] loop
    execute format('alter table public.%I add column if not exists workspace_id uuid references public.workspaces(id) on delete restrict', resource);
    execute format('alter table public.%I enable row level security', resource);
    execute format('revoke all on table public.%I from public, anon, authenticated', resource);
    select string_agg(quote_ident(attname), ', ' order by attnum)
      into column_list
      from pg_attribute
      where attrelid = format('public.%I', resource)::regclass and attnum > 0 and not attisdropped;
    execute format('revoke all privileges (%s) on table public.%I from public, anon, authenticated', column_list, resource);

    sequence_name := pg_get_serial_sequence(format('public.%I', resource), 'id');
    if sequence_name is not null then
      execute format('revoke all on sequence %s from public, anon, authenticated', sequence_name);
    end if;

    -- The restrictive policy keeps legacy permissive policies from re-opening direct
    -- client access if table privileges are accidentally reintroduced before T1c.
    execute format('drop policy if exists ownership_migration_hold on public.%I', resource);
    execute format('create policy ownership_migration_hold on public.%I AS RESTRICTIVE
      for all to anon, authenticated using (false) with check (false)', resource);

    execute format('drop trigger if exists require_verified_record_owner on public.%I', resource);
    execute format('create trigger require_verified_record_owner before insert or update of workspace_id, id on public.%I
      for each row execute function workspace_internal.enforce_verified_record_owner()', resource);
  end loop;

  -- Only the application RPCs that touch these record families. The vector type
  -- and function may live in an extension-dependent schema on different installs.
  for legacy_rpc in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.proname in ('import_dataset_atomic', 'match_candidates_to_job')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', legacy_rpc);
  end loop;
end;
$$;

create unique index if not exists dataset_uploads_workspace_key on public.dataset_uploads (workspace_id, id);
create unique index if not exists candidates_workspace_key on public.candidates (workspace_id, id);
create unique index if not exists job_descriptions_workspace_key on public.job_descriptions (workspace_id, id);

-- These foreign keys check newly assigned ownership and prevent later cross-workspace
-- reassignment of the existing parent links. Historical null ownership stays valid.
do $$
declare
  link record;
  constraint_name text;
begin
  for link in select * from (values
    ('candidates', 'dataset_id', 'dataset_uploads'),
    ('interviews', 'candidate_id', 'candidates'),
    ('offer_letters', 'candidate_id', 'candidates'),
    ('candidate_timeline', 'candidate_id', 'candidates'),
    ('workflow_audit_logs', 'candidate_id', 'candidates'),
    ('email_logs', 'candidate_id', 'candidates'),
    ('job_match_results', 'candidate_id', 'candidates'),
    ('job_match_results', 'job_description_id', 'job_descriptions'),
    ('agent_evaluation_traces', 'candidate_id', 'candidates'),
    ('agent_evaluation_traces', 'job_description_id', 'job_descriptions'),
    ('sourced_prospects', 'candidate_id', 'candidates'),
    ('sourced_prospects', 'job_description_id', 'job_descriptions')
  ) as relationships(child, parent_key, parent)
  loop
    constraint_name := link.child || '_ws_' || link.parent_key || '_fk';
    if not exists (
      select 1 from pg_constraint
      where conrelid = format('public.%I', link.child)::regclass and conname = constraint_name
    ) then
      execute format('alter table public.%I add constraint %I foreign key (workspace_id, %I)
        references public.%I (workspace_id, id) not valid',
        link.child, constraint_name, link.parent_key, link.parent);
    end if;
  end loop;
end;
$$;

create or replace function workspace_internal.apply_verified_record_ownership(
  resource text, record_key bigint, target_workspace uuid, evidence_reference text, expected_fingerprint text
)
returns text
language plpgsql
security invoker
set search_path = pg_catalog
set timezone to 'UTC'
as $$
declare
  prior_owner uuid;
  row_count bigint;
  has_required_parent boolean;
  parent_requirement text;
  actual_fingerprint text;
begin
  if resource is null or resource not in (
    'dataset_uploads', 'candidates', 'job_descriptions', 'interviews',
    'offer_letters', 'job_match_results', 'email_logs', 'candidate_timeline',
    'workflow_audit_logs', 'sourced_prospects', 'agent_evaluation_traces'
  ) or record_key is null or record_key <= 0 or target_workspace is null
    or evidence_reference is null or evidence_reference !~ '^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$'
    or expected_fingerprint is null or expected_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'A supported record, workspace, evidence reference and reviewed fingerprint are required' using errcode = '22023';
  end if;

  perform 1 from public.workspaces where id = target_workspace and status = 'active' for share;
  if not found then
    raise exception 'An active workspace is required' using errcode = '23503';
  end if;

  parent_requirement := case resource
    when 'email_logs' then 'candidate_id is not null'
    when 'sourced_prospects' then 'job_description_id is not null'
    when 'agent_evaluation_traces' then '(candidate_id is not null or job_description_id is not null)'
    else 'true'
  end;
  execute format('select workspace_id, %s,
    encode(sha256(convert_to((to_jsonb(row_data) - ''workspace_id'')::text, ''UTF8'')), ''hex'')
    from public.%I as row_data where id = $1 for update', parent_requirement, resource)
    into prior_owner, has_required_parent, actual_fingerprint using record_key;
  get diagnostics row_count = ROW_COUNT;
  if row_count <> 1 then
    raise exception 'The reviewed record no longer exists' using errcode = 'P0002';
  end if;

  if prior_owner is not null then
    if prior_owner = target_workspace and exists (
      select 1 from workspace_internal.verified_record_ownership v
      where v.relation_name = resource and v.record_id = record_key and v.workspace_id = target_workspace
        and v.evidence_ref = evidence_reference and v.reviewed_fingerprint = expected_fingerprint
    ) then
      return 'already_assigned';
    end if;
    raise exception 'The record has a conflicting ownership assignment or evidence reference' using errcode = '23514';
  end if;

  if not has_required_parent then
    raise exception 'The record has no required parent and remains quarantined' using errcode = '23503';
  end if;

  if actual_fingerprint <> expected_fingerprint then
    raise exception 'The record changed after ownership review' using errcode = '23514';
  end if;

  insert into workspace_internal.verified_record_ownership (
    relation_name, record_id, workspace_id, evidence_ref, reviewed_fingerprint
  ) values (resource, record_key, target_workspace, evidence_reference, expected_fingerprint);
  -- Composite FK constraints reject inconsistent or still-unassigned parents.
  execute format('update public.%I set workspace_id = $1 where id = $2', resource)
    using target_workspace, record_key;
  return 'assigned';
end;
$$;

revoke all on function workspace_internal.apply_verified_record_ownership(text, bigint, uuid, text, text)
  from public, anon, authenticated, service_role;

commit;
