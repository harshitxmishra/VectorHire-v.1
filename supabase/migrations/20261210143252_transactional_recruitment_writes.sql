begin;

-- These revisions cover user-visible edit and lifecycle fields. Legacy history remains assigned only by T1.
alter table public.candidates
  add column if not exists record_version integer not null default 1,
  add column if not exists archived_at timestamptz;
alter table public.job_descriptions
  add column if not exists record_version integer not null default 1,
  add column if not exists archived_at timestamptz;
alter table public.dataset_uploads
  add column if not exists record_version integer not null default 1,
  add column if not exists archived_at timestamptz;

-- Some deployments initialized timeline from 0004 rather than master_schema.sql.
alter table public.candidate_timeline add column if not exists title text;

-- Preserve historical null-scope uniqueness independently. Scoped identities may repeat across tenants.
alter table public.candidates drop constraint if exists candidates_email_key;
create unique index if not exists candidates_active_workspace_email
  on public.candidates (workspace_id, lower(btrim(email))) where workspace_id is not null and archived_at is null;
create unique index if not exists candidates_quarantine_email
  on public.candidates (email) where workspace_id is null;

revoke execute on function public.import_dataset_atomic(text, text, text, jsonb)
  from public, anon, authenticated, service_role;

create table if not exists workspace_internal.recruitment_creation_intents (
  relation_name name not null,
  record_id bigint not null,
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  transaction_id xid8 not null default pg_current_xact_id(),
  evidence_ref text not null,
  primary key (relation_name, record_id)
);
create table if not exists workspace_internal.recruitment_mutation_receipts (
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  actor_id uuid not null,
  request_id uuid not null,
  digest bytea not null,
  result jsonb,
  recorded_at timestamptz not null default statement_timestamp(),
  primary key (workspace_id, actor_id, request_id)
);
create table if not exists workspace_internal.recruitment_mutation_audit (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  actor_id uuid not null,
  operation text not null,
  record_id bigint not null,
  prior_version integer,
  record_version integer not null,
  recorded_at timestamptz not null default statement_timestamp()
);
create table if not exists workspace_internal.recruitment_approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  actor_id uuid not null,
  candidate_id bigint not null,
  candidate_version integer not null,
  action text not null check (action in ('assessment', 'outreach', 'calendar', 'offer')),
  payload_digest bytea not null,
  created_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  foreign key (workspace_id, candidate_id) references public.candidates(workspace_id, id) on delete restrict
);
alter table workspace_internal.recruitment_creation_intents enable row level security;
alter table workspace_internal.recruitment_mutation_receipts enable row level security;
alter table workspace_internal.recruitment_mutation_audit enable row level security;
alter table workspace_internal.recruitment_approvals enable row level security;
revoke all on workspace_internal.recruitment_creation_intents, workspace_internal.recruitment_mutation_receipts,
  workspace_internal.recruitment_mutation_audit, workspace_internal.recruitment_approvals from public, anon, authenticated, service_role;

-- Preserve the T1 path for legacy ownership backfill and add a private one-use
-- write intent for new records. The before-insert trigger fingerprints the
-- actual typed row, after defaults, in the same transaction as the write.
create or replace function workspace_internal.enforce_verified_record_owner()
returns trigger language plpgsql security definer set search_path = pg_catalog set timezone to 'UTC'
as $$
declare
  caller name := coalesce(nullif(current_setting('role', true), 'none'), session_user);
  evidence text;
  fingerprint text;
begin
  if tg_op = 'UPDATE' then
    if new.workspace_id is not distinct from old.workspace_id then
      if old.workspace_id is null or new.id = old.id then return new; end if;
    end if;
    if old.workspace_id is not null then
      raise exception 'Verified record identity and ownership are immutable' using errcode = '23514';
    end if;
  end if;
  if new.workspace_id is null then return new; end if;
  fingerprint := encode(sha256(convert_to((to_jsonb(new) - 'workspace_id')::text, 'UTF8')), 'hex');

  if tg_op = 'INSERT' then
    delete from workspace_internal.recruitment_creation_intents as i
      where i.relation_name = tg_table_name and i.record_id = new.id and i.workspace_id = new.workspace_id
        and i.transaction_id = pg_current_xact_id()
      returning i.evidence_ref into evidence;
    if found then
      insert into workspace_internal.verified_record_ownership (relation_name, record_id, workspace_id, evidence_ref, reviewed_fingerprint)
        values (tg_table_name, new.id, new.workspace_id, evidence, fingerprint);
      return new;
    end if;
  end if;
  if not has_schema_privilege(caller, 'workspace_internal', 'CREATE') or not exists (
    select 1 from workspace_internal.verified_record_ownership as verified
    where verified.relation_name = tg_table_name and verified.record_id = new.id and verified.workspace_id = new.workspace_id
      and verified.reviewed_fingerprint = fingerprint
  ) then
    raise exception 'Record ownership requires an approved evidence entry' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function workspace_internal.enforce_verified_record_owner() from public, anon, authenticated, service_role;

create or replace function workspace_internal.reserve_recruitment_record_v1(relation regclass, workspace uuid)
returns bigint language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  record_id bigint;
  table_name name;
begin
  if relation not in ('public.candidates'::regclass, 'public.job_descriptions'::regclass, 'public.dataset_uploads'::regclass,
      'public.candidate_timeline'::regclass) then
    raise exception 'Unknown recruitment relation' using errcode = '22023';
  end if;
  select c.relname into table_name from pg_class c where c.oid = relation::oid;
  record_id := nextval(pg_get_serial_sequence(relation::text, 'id'));
  insert into workspace_internal.recruitment_creation_intents (relation_name, record_id, workspace_id, evidence_ref)
    values (table_name, record_id, workspace, 't3-write-' || gen_random_uuid()::text);
  return record_id;
end;
$$;
revoke all on function workspace_internal.reserve_recruitment_record_v1(regclass, uuid) from public, anon, authenticated, service_role;

create or replace function workspace_internal.advance_recruitment_version()
returns trigger language plpgsql security invoker set search_path = pg_catalog
as $$
begin
  if new is distinct from old then new.record_version := old.record_version + 1; end if;
  return new;
end;
$$;
revoke all on function workspace_internal.advance_recruitment_version() from public, anon, authenticated, service_role;

drop trigger if exists edit_recruitment_version on public.candidates;
create trigger edit_recruitment_version before update of full_name, email, college, branch, cgpa, github, status, test_code, test_la, archived_at
  on public.candidates for each row execute function workspace_internal.advance_recruitment_version();
drop trigger if exists edit_recruitment_version on public.job_descriptions;
create trigger edit_recruitment_version before update of title, requirements, archived_at
  on public.job_descriptions for each row execute function workspace_internal.advance_recruitment_version();
drop trigger if exists edit_recruitment_version on public.dataset_uploads;
create trigger edit_recruitment_version before update of dataset_name, total_candidates, archived_at
  on public.dataset_uploads for each row execute function workspace_internal.advance_recruitment_version();

do $$
declare resource text;
begin
  foreach resource in array array['candidates','job_descriptions','dataset_uploads'] loop
    execute format('drop policy if exists t3_active_record_read on public.%I', resource);
    execute format('create policy t3_active_record_read on public.%I as restrictive for select to anon, authenticated using (archived_at is null)', resource);
  end loop;
  foreach resource in array array['interviews','candidate_timeline','offer_letters'] loop
    execute format('drop policy if exists t3_active_parent_read on public.%I', resource);
    execute format('create policy t3_active_parent_read on public.%I as restrictive for select to anon, authenticated using
      (exists (select 1 from public.candidates c where c.id = %I.candidate_id and c.workspace_id = %I.workspace_id))', resource, resource, resource);
  end loop;
end;
$$;

create or replace function workspace_internal.assert_recruitment_writer_v1(workspace uuid, actor uuid, admin_only boolean)
returns void language plpgsql volatile security invoker set search_path = pg_catalog
as $$
begin
  perform 1 from public.workspace_memberships m join public.workspaces w on w.id = m.workspace_id
    where m.workspace_id = workspace and m.user_id = actor and w.status = 'active' and m.status = 'active'
      and (m.role in ('owner', 'admin') or (not admin_only and m.role = 'recruiter'))
    for share of m, w;
  if not found then raise exception 'Active workspace write authorization required' using errcode = '42501'; end if;
end;
$$;
revoke all on function workspace_internal.assert_recruitment_writer_v1(uuid, uuid, boolean) from public, anon, authenticated, service_role;

create or replace function workspace_internal.validate_recruitment_candidate_v1(data jsonb, partial boolean, scores boolean)
returns void language plpgsql immutable security invoker set search_path = pg_catalog
as $$
begin
  if jsonb_typeof(data) is distinct from 'object' or data = '{}'::jsonb then
    raise exception 'A non-empty candidate object is required' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(data) as field(key, value)
    where key not in ('full_name','email','college','branch','cgpa','github','test_code','test_la')
      or (not scores and key in ('test_code','test_la'))
      or case
        when key in ('full_name','email','college','branch','github') then
          jsonb_typeof(value) <> 'string' and not (key in ('college','branch','github') and value = 'null'::jsonb)
        else jsonb_typeof(value) <> 'number' and value <> 'null'::jsonb
      end
  ) then raise exception 'Candidate fields are invalid' using errcode = '22023'; end if;
  if (not partial or data ? 'full_name') and not coalesce(length(btrim(data->>'full_name')) between 1 and 160, false)
    or (not partial or data ? 'email') and not coalesce(length(btrim(data->>'email')) <= 254 and
        btrim(data->>'email') ~ '^[^[:space:]@]+@[^[:space:]@.]+(\.[^[:space:]@.]+)+$', false)
    or length(coalesce(data->>'college','')) > 160 or length(coalesce(data->>'branch','')) > 160
    or (data->>'github' is not null and (length(data->>'github') > 240
        or data->>'github' !~* '^https://github\.com/[a-z0-9-]+/?$'))
    or (data->>'cgpa')::numeric not between 0 and 10
    or (data->>'test_code')::numeric not between 0 and 100
    or (data->>'test_la')::numeric not between 0 and 100 then
    raise exception 'Candidate fields are out of range' using errcode = '22023';
  end if;
end;
$$;
revoke all on function workspace_internal.validate_recruitment_candidate_v1(jsonb, boolean, boolean)
  from public, anon, authenticated, service_role;

create or replace function workspace_internal.record_candidate_timeline_v1(workspace uuid, candidate bigint, event_type text, title text)
returns void language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare record_id bigint := workspace_internal.reserve_recruitment_record_v1('public.candidate_timeline'::regclass, workspace);
begin
  insert into public.candidate_timeline (id, workspace_id, candidate_id, event_type, title) overriding system value
    values (record_id, workspace, candidate, event_type, title);
end;
$$;
revoke all on function workspace_internal.record_candidate_timeline_v1(uuid, bigint, text, text) from public, anon, authenticated, service_role;

create or replace function workspace_internal.insert_recruitment_candidate_v1(workspace uuid, actor uuid, dataset bigint, data jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare record_id bigint;
begin
  perform workspace_internal.validate_recruitment_candidate_v1(data, false, dataset is not null);
  record_id := workspace_internal.reserve_recruitment_record_v1('public.candidates'::regclass, workspace);
  insert into public.candidates (id, workspace_id, dataset_id, full_name, email, college, branch, cgpa, github, test_code, test_la, status, parsing_status)
    overriding system value values (record_id, workspace, dataset, btrim(data->>'full_name'), lower(btrim(data->>'email')),
      coalesce(nullif(btrim(data->>'college'),''),'Unknown'), nullif(btrim(data->>'branch'),''), coalesce((data->>'cgpa')::numeric, 0),
      data->>'github', (data->>'test_code')::numeric, (data->>'test_la')::numeric, 'Applied', 'not_applicable');
  perform workspace_internal.record_candidate_timeline_v1(workspace, record_id, 'applied',
    case when dataset is null then 'Candidate added' else 'Imported into dataset' end);
  insert into workspace_internal.recruitment_mutation_audit (workspace_id, actor_id, operation, record_id, record_version)
    values (workspace, actor, 'candidate.create', record_id, 1);
  return jsonb_build_object('id', record_id, 'record_version', 1);
end;
$$;
revoke all on function workspace_internal.insert_recruitment_candidate_v1(uuid, uuid, bigint, jsonb)
  from public, anon, authenticated, service_role;

create or replace function workspace_internal.import_dataset_rpc_v1(workspace uuid, actor uuid, payload jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  record_id bigint;
  item jsonb;
  total integer;
begin
  perform workspace_internal.assert_recruitment_writer_v1(workspace, actor, true);
  if jsonb_typeof(payload) is distinct from 'object' or payload - 'datasetName' - 'rows' <> '{}'::jsonb
    or jsonb_typeof(payload->'datasetName') is distinct from 'string'
    or not coalesce(length(btrim(payload->>'datasetName')) between 1 and 160, false)
    or jsonb_typeof(payload->'rows') is distinct from 'array' then
    raise exception 'Invalid dataset import' using errcode = '22023';
  end if;
  total := jsonb_array_length(payload->'rows');
  if total not between 1 and 500 then raise exception 'Import requires 1 to 500 rows' using errcode = '22023'; end if;
  for item in select value from jsonb_array_elements(payload->'rows') loop
    perform workspace_internal.validate_recruitment_candidate_v1(item, false, true);
  end loop;
  if exists (select 1 from jsonb_array_elements(payload->'rows') i group by lower(btrim(i->>'email')) having count(*) > 1) then
    raise exception 'Duplicate candidate email in import' using errcode = '23505';
  end if;
  record_id := workspace_internal.reserve_recruitment_record_v1('public.dataset_uploads'::regclass, workspace);
  insert into public.dataset_uploads (id, workspace_id, dataset_name, mode, total_candidates)
    overriding system value values (record_id, workspace, btrim(payload->>'datasetName'), 'append', total);
  -- Deterministic insert order avoids duplicate-email lock inversion across overlapping imports.
  for item in select value from jsonb_array_elements(payload->'rows') order by lower(btrim(value->>'email')) collate "C" loop
    perform workspace_internal.insert_recruitment_candidate_v1(workspace, actor, record_id, item);
  end loop;
  insert into workspace_internal.recruitment_mutation_audit (workspace_id, actor_id, operation, record_id, record_version)
    values (workspace, actor, 'dataset.import', record_id, 1);
  return jsonb_build_object('id', record_id, 'record_version', 1, 'total_candidates', total);
end;
$$;
revoke all on function workspace_internal.import_dataset_rpc_v1(uuid, uuid, jsonb) from public, anon, authenticated, service_role;

create or replace function workspace_internal.edit_recruitment_candidate_v1(
  workspace uuid, actor uuid, record_id bigint, expected_version integer, operation text, data jsonb
)
returns jsonb language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  prior public.candidates%rowtype;
  new_version integer;
  canonical_status text;
begin
  select c.* into prior from public.candidates c
    where c.id = record_id and c.workspace_id = workspace and c.archived_at is null for update;
  if not found then raise exception 'Candidate unavailable' using errcode = 'P0002'; end if;
  if expected_version is null or prior.record_version <> expected_version then
    raise exception 'Candidate changed since review' using errcode = '40001';
  end if;
  case operation
    when 'candidate.update' then
      perform workspace_internal.validate_recruitment_candidate_v1(data, true, false);
      update public.candidates c set
        full_name = case when data ? 'full_name' then btrim(data->>'full_name') else c.full_name end,
        email = case when data ? 'email' then lower(btrim(data->>'email')) else c.email end,
        college = case when data ? 'college' then coalesce(nullif(btrim(data->>'college'),''),'Unknown') else c.college end,
        branch = case when data ? 'branch' then nullif(btrim(data->>'branch'),'') else c.branch end,
        cgpa = case when data ? 'cgpa' then coalesce((data->>'cgpa')::numeric,0) else c.cgpa end,
        github = case when data ? 'github' then data->>'github' else c.github end
      where c.id = record_id and c.workspace_id = workspace returning c.record_version into new_version;
    when 'candidate.status' then
      canonical_status := case lower(data->>'status') when 'applied' then 'Applied' when 'reviewing' then 'Reviewing'
        when 'shortlisted' then 'Shortlisted' when 'rejected' then 'Rejected' end;
      if canonical_status is null or data - 'status' <> '{}'::jsonb or not
        (lower(prior.status) in ('applied','new','pending','reviewing','reviewed','shortlisted')
            or (lower(prior.status) = 'rejected' and canonical_status = 'Reviewing')) then
        raise exception 'Manual status transition is unavailable' using errcode = '22023';
      end if;
      update public.candidates c set status = canonical_status
      where c.id = record_id and c.workspace_id = workspace returning c.record_version into new_version;
      if prior.record_version <> new_version then
        perform workspace_internal.record_candidate_timeline_v1(workspace, record_id, 'status_changed', 'Candidate status updated');
      end if;
    when 'candidate.tests' then
      if data - 'test_code' - 'test_la' <> '{}'::jsonb then raise exception 'Invalid test fields' using errcode = '22023'; end if;
      perform workspace_internal.validate_recruitment_candidate_v1(data, true, true);
      update public.candidates c set
        test_code = case when data ? 'test_code' then (data->>'test_code')::numeric else c.test_code end,
        test_la = case when data ? 'test_la' then (data->>'test_la')::numeric else c.test_la end
      where c.id = record_id and c.workspace_id = workspace returning c.record_version into new_version;
    when 'candidate.archive' then
      if data <> '{}'::jsonb then raise exception 'Unexpected archive parameters' using errcode = '22023'; end if;
      update public.candidates c set archived_at = statement_timestamp()
      where c.id = record_id and c.workspace_id = workspace returning c.record_version into new_version;
    else raise exception 'Unknown candidate operation' using errcode = '22023';
  end case;
  if prior.record_version <> new_version then
    insert into workspace_internal.recruitment_mutation_audit (workspace_id, actor_id, operation, record_id, prior_version, record_version)
      values (workspace, actor, operation, record_id, prior.record_version, new_version);
  end if;
  return jsonb_build_object('id', record_id, 'record_version', new_version);
end;
$$;
revoke all on function workspace_internal.edit_recruitment_candidate_v1(uuid, uuid, bigint, integer, text, jsonb)
  from public, anon, authenticated, service_role;

create or replace function workspace_internal.edit_recruitment_job_v1(
  workspace uuid, actor uuid, target bigint, expected_version integer, operation text, data jsonb
)
returns jsonb language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  prior public.job_descriptions%rowtype;
  record_id bigint := target;
  new_version integer;
begin
  if operation = 'job.archive' then
    if data <> '{}'::jsonb then raise exception 'Unexpected archive parameters' using errcode = '22023'; end if;
  elsif data = '{}'::jsonb or data - 'title' - 'requirements' <> '{}'::jsonb
    or (operation = 'job.create' or data ? 'title') and
      (jsonb_typeof(data->'title') is distinct from 'string' or not coalesce(length(btrim(data->>'title')) between 1 and 160,false))
    or (operation = 'job.create' or data ? 'requirements') and
      (jsonb_typeof(data->'requirements') is distinct from 'string' or not coalesce(length(btrim(data->>'requirements')) between 1 and 12000,false)) then
    raise exception 'Invalid job fields' using errcode = '22023';
  end if;
  if operation = 'job.create' then
    record_id := workspace_internal.reserve_recruitment_record_v1('public.job_descriptions'::regclass, workspace);
    insert into public.job_descriptions (id, workspace_id, title, requirements)
      overriding system value values (record_id, workspace, btrim(data->>'title'), btrim(data->>'requirements')) returning record_version into new_version;
  else
    select j.* into prior from public.job_descriptions j where j.workspace_id = workspace and j.id = record_id and j.archived_at is null for update;
    if not found then raise exception 'Job unavailable' using errcode = 'P0002'; end if;
    if expected_version is null or prior.record_version <> expected_version then raise exception 'Job changed since review' using errcode = '40001'; end if;
    if operation = 'job.update' then
      update public.job_descriptions j set title = coalesce(btrim(data->>'title'), j.title),
        requirements = coalesce(btrim(data->>'requirements'), j.requirements), updated_at = statement_timestamp()
        where j.id = record_id and j.workspace_id = workspace returning j.record_version into new_version;
    elsif operation = 'job.archive' then
      update public.job_descriptions j set archived_at = statement_timestamp(), updated_at = statement_timestamp()
        where j.id = record_id and j.workspace_id = workspace returning j.record_version into new_version;
    else raise exception 'Unknown job operation' using errcode = '22023';
    end if;
  end if;
  if prior.record_version is distinct from new_version then
    insert into workspace_internal.recruitment_mutation_audit (workspace_id, actor_id, operation, record_id, prior_version, record_version)
      values (workspace, actor, operation, record_id, prior.record_version, new_version);
  end if;
  return jsonb_build_object('id', record_id, 'record_version', new_version);
end;
$$;
revoke all on function workspace_internal.edit_recruitment_job_v1(uuid, uuid, bigint, integer, text, jsonb)
  from public, anon, authenticated, service_role;

create or replace function workspace_internal.archive_recruitment_dataset_v1(workspace uuid, actor uuid, target bigint, expected_version integer)
returns jsonb language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare prior integer; new_version integer; candidate record; total integer := 0;
begin
  select d.record_version into prior from public.dataset_uploads d
    where d.workspace_id = workspace and d.id = target and d.archived_at is null for update;
  if not found then raise exception 'Dataset unavailable' using errcode = 'P0002'; end if;
  if expected_version is null or prior <> expected_version then
    raise exception 'Dataset changed since review' using errcode = '40001';
  end if;
  for candidate in select c.id, c.record_version from public.candidates c
    where c.workspace_id = workspace and c.dataset_id = target and c.archived_at is null
    order by c.id limit 501 for update
  loop
    total := total + 1;
    if total > 500 then raise exception 'Dataset exceeds the synchronous archive limit' using errcode = '22023'; end if;
    perform workspace_internal.edit_recruitment_candidate_v1(workspace, actor, candidate.id, candidate.record_version, 'candidate.archive', '{}'::jsonb);
  end loop;
  update public.dataset_uploads d set archived_at = statement_timestamp()
    where d.id = target and d.workspace_id = workspace returning d.record_version into new_version;
  insert into workspace_internal.recruitment_mutation_audit (workspace_id, actor_id, operation, record_id, prior_version, record_version)
    values (workspace, actor, 'dataset.archive', target, prior, new_version);
  return jsonb_build_object('id', target, 'record_version', new_version, 'archived_candidates', total);
end;
$$;
revoke all on function workspace_internal.archive_recruitment_dataset_v1(uuid, uuid, bigint, integer)
  from public, anon, authenticated, service_role;

create or replace function workspace_internal.bulk_recruitment_candidates_v1(workspace uuid, actor uuid, operation text, payload jsonb)
returns jsonb language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare item jsonb; total integer; result jsonb := '[]'::jsonb;
begin
  if payload - 'rows' <> '{}'::jsonb or jsonb_typeof(payload->'rows') is distinct from 'array' then
    raise exception 'Bulk edit requires rows' using errcode = '22023';
  end if;
  total := jsonb_array_length(payload->'rows');
  if total not between 1 and 100 then raise exception 'Bulk edit requires 1 to 100 rows' using errcode = '22023'; end if;
  for item in select value from jsonb_array_elements(payload->'rows') loop
    if jsonb_typeof(item) is distinct from 'object' or item - 'id' - 'expectedVersion' - 'changes' <> '{}'::jsonb
      or jsonb_typeof(item->'changes') is distinct from 'object' or jsonb_typeof(item->'id') is distinct from 'number'
      or jsonb_typeof(item->'expectedVersion') is distinct from 'number'
      or not (item->>'id' ~ '^[1-9][0-9]{0,15}$' and item->>'expectedVersion' ~ '^[1-9][0-9]{0,8}$') then
      raise exception 'Invalid bulk candidate row' using errcode = '22023';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(payload->'rows') i group by (i->>'id')::bigint having count(*) > 1) then
    raise exception 'Duplicate candidate in bulk edit' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(payload->'rows') order by (value->>'id')::bigint loop
    result := result || jsonb_build_array(workspace_internal.edit_recruitment_candidate_v1(workspace, actor, (item->>'id')::bigint,
      (item->>'expectedVersion')::integer, operation, item->'changes'));
  end loop;
  return jsonb_build_object('rows',result,'total',total);
end;
$$;
revoke all on function workspace_internal.bulk_recruitment_candidates_v1(uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;

alter table workspace_internal.recruitment_approvals add column if not exists superseded_at timestamptz;
drop index if exists workspace_internal.t3_approval_identity;
create unique index t3_approval_identity on workspace_internal.recruitment_approvals
  (workspace_id, candidate_id, candidate_version, action, payload_digest) where superseded_at is null;

create or replace function workspace_internal.approve_recruitment_action_v1(
  workspace uuid, actor uuid, candidate bigint, expected_version integer, data jsonb
)
returns jsonb language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare
  approval workspace_internal.recruitment_approvals%rowtype;
  revision integer;
  digest bytea;
begin
  if data - 'action' - 'payload' <> '{}'::jsonb or not coalesce(data->>'action' in ('assessment','outreach','calendar','offer'),false)
    or jsonb_typeof(data->'payload') is distinct from 'object' or octet_length((data->'payload')::text) > 16384 then
    raise exception 'Invalid sensitive-action approval' using errcode = '22023';
  end if;
  select c.record_version into revision from public.candidates c
    where c.id = candidate and c.workspace_id = workspace and c.archived_at is null for update;
  if not found then raise exception 'Candidate unavailable' using errcode = 'P0002'; end if;
  if expected_version is null or expected_version <> revision then raise exception 'Candidate changed since review' using errcode = '40001'; end if;
  digest := sha256(convert_to((data->'payload')::text, 'UTF8'));
  update workspace_internal.recruitment_approvals a set superseded_at = clock_timestamp()
    where a.workspace_id = workspace and a.candidate_id = candidate and a.candidate_version = revision
      and a.action = data->>'action' and a.payload_digest = digest and a.superseded_at is null
      and a.consumed_at is null and a.expires_at <= clock_timestamp();
  insert into workspace_internal.recruitment_approvals (workspace_id, actor_id, candidate_id, candidate_version, action, payload_digest, expires_at)
    values (workspace, actor, candidate, revision, data->>'action', digest, clock_timestamp() + interval '15 minutes')
    on conflict (workspace_id, candidate_id, candidate_version, action, payload_digest) where superseded_at is null do nothing
    returning * into approval;
  if not found then
    raise exception 'An approval already exists for this action and candidate revision' using errcode = '23505';
  end if;
  insert into workspace_internal.recruitment_mutation_audit (workspace_id, actor_id, operation, record_id, record_version)
    values (workspace, actor, 'approval.' || approval.action, candidate, revision);
  return jsonb_build_object('approval_id', approval.id, 'candidate_id', candidate, 'candidate_version', revision,
    'action', approval.action, 'expires_at', approval.expires_at, 'state', 'approved');
end;
$$;
revoke all on function workspace_internal.approve_recruitment_action_v1(uuid, uuid, bigint, integer, jsonb)
  from public, anon, authenticated, service_role;

create or replace function workspace_internal.check_recruitment_approval_v1(
  approval_id uuid, workspace_id uuid, candidate_id bigint, action text, payload jsonb, already_consumed boolean
)
returns uuid language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare approval workspace_internal.recruitment_approvals%rowtype;
begin
  select a.* into approval from workspace_internal.recruitment_approvals a
    where a.id = $1 and a.workspace_id = $2 and a.candidate_id = $3 and a.action = $4
      and a.payload_digest = sha256(convert_to($5::text, 'UTF8'));
  if not found then raise exception 'Approval unavailable' using errcode = 'P0002'; end if;
  perform workspace_internal.assert_recruitment_writer_v1($2, approval.actor_id, true);
  perform 1 from public.candidates c where c.id = $3 and c.workspace_id = $2
    and c.record_version = approval.candidate_version and c.archived_at is null for share;
  if not found then raise exception 'Approved candidate revision is stale' using errcode = '40001'; end if;
  select a.* into approval from workspace_internal.recruitment_approvals a where a.id = approval.id for update;
  if not found or approval.superseded_at is not null or approval.expires_at <= clock_timestamp()
    or (approval.consumed_at is not null) <> already_consumed then
    raise exception 'Approval expired or no longer reusable' using errcode = '40001';
  end if;
  return approval.actor_id;
end;
$$;
revoke all on function workspace_internal.check_recruitment_approval_v1(uuid, uuid, bigint, text, jsonb, boolean)
  from public, anon, authenticated, service_role;

create or replace function workspace_internal.consume_recruitment_approval_v1(
  approval_id uuid, workspace_id uuid, candidate_id bigint, action text, payload jsonb
)
returns uuid language plpgsql volatile security invoker set search_path = pg_catalog
as $$
declare approver uuid;
begin
  approver := workspace_internal.check_recruitment_approval_v1($1,$2,$3,$4,$5,false);
  update workspace_internal.recruitment_approvals a set consumed_at = statement_timestamp() where a.id = $1;
  return approver;
end;
$$;
revoke all on function workspace_internal.consume_recruitment_approval_v1(uuid, uuid, bigint, text, jsonb)
  from public, anon, authenticated, service_role;

create or replace function workspace_internal.verify_recruitment_approval_v1(uuid, uuid, bigint, text, jsonb)
returns uuid language sql volatile security invoker set search_path = pg_catalog
as $$ select workspace_internal.check_recruitment_approval_v1($1,$2,$3,$4,$5,true) $$;
revoke all on function workspace_internal.verify_recruitment_approval_v1(uuid, uuid, bigint, text, jsonb)
  from public, anon, authenticated, service_role;

-- Callable narrow elevated functions are kept outside the exposed schema.
-- Explicit tenant/actor/role checks run after elevation, including nonanonymous Auth.
create or replace function workspace_internal.recruitment_write_v1(
  op text, request_id uuid, target bigint, expected_version integer, payload jsonb
)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  workspace uuid;
  actor uuid := auth.uid();
  digest bytea;
  stored workspace_internal.recruitment_mutation_receipts%rowtype;
  outcome jsonb;
begin
  if actor is null or (auth.jwt()->>'is_anonymous') = 'true' then
    raise exception 'Workspace authorization required' using errcode = '42501';
  end if;
  workspace := workspace_internal.selected_read_workspace();
  if request_id is null or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text) > 1048576
    or op is null or op not in ('candidate.create','candidate.update','candidate.status','candidate.archive','job.create','job.update',
      'job.archive','dataset.import','dataset.archive','candidate.bulk_status','candidate.bulk_tests','approval.create') then
    raise exception 'Invalid recruitment mutation' using errcode = '22023';
  end if;
  perform workspace_internal.assert_recruitment_writer_v1(workspace, actor,
    op in ('candidate.archive','job.archive','dataset.import','dataset.archive','candidate.bulk_status','candidate.bulk_tests','approval.create'));

  digest := sha256(convert_to(jsonb_build_array(op,target,expected_version,payload)::text, 'UTF8'));
  insert into workspace_internal.recruitment_mutation_receipts (workspace_id, actor_id, request_id, digest)
    values (workspace, actor, request_id, digest) on conflict do nothing;
  select r.* into strict stored from workspace_internal.recruitment_mutation_receipts r
    where r.workspace_id = workspace and r.actor_id = actor and r.request_id = $2 for update;
  if stored.digest <> digest then raise exception 'Request identifier already used for different content' using errcode = '23505'; end if;
  if stored.result is not null then return stored.result; end if;

  case op
    when 'candidate.create' then outcome := workspace_internal.insert_recruitment_candidate_v1(workspace, actor, null, payload);
    when 'candidate.update','candidate.status','candidate.archive' then
      outcome := workspace_internal.edit_recruitment_candidate_v1(workspace, actor, target, expected_version, op, payload);
    when 'job.create','job.update','job.archive' then
      outcome := workspace_internal.edit_recruitment_job_v1(workspace, actor, target, expected_version, op, payload);
    when 'dataset.import' then outcome := workspace_internal.import_dataset_rpc_v1(workspace, actor, payload);
    when 'dataset.archive' then
      if payload <> '{}'::jsonb then raise exception 'Unexpected archive parameters' using errcode = '22023'; end if;
      outcome := workspace_internal.archive_recruitment_dataset_v1(workspace, actor, target, expected_version);
    when 'candidate.bulk_status' then outcome := workspace_internal.bulk_recruitment_candidates_v1(workspace, actor, 'candidate.status', payload);
    when 'candidate.bulk_tests' then outcome := workspace_internal.bulk_recruitment_candidates_v1(workspace, actor, 'candidate.tests', payload);
    when 'approval.create' then outcome := workspace_internal.approve_recruitment_action_v1(workspace, actor, target, expected_version, payload);
  end case;
  update workspace_internal.recruitment_mutation_receipts r set result = outcome
    where r.workspace_id = workspace and r.actor_id = actor and r.request_id = $2;
  return outcome;
end;
$$;
revoke all on function workspace_internal.recruitment_write_v1(text,uuid,bigint,integer,jsonb) from public, anon, authenticated, service_role;
grant execute on function workspace_internal.recruitment_write_v1(text,uuid,bigint,integer,jsonb) to authenticated;

create or replace function public.recruitment_write_v1(op text, request_id uuid, target bigint, expected_version integer, payload jsonb)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$ select workspace_internal.recruitment_write_v1($1,$2,$3,$4,$5) $$;
revoke all on function public.recruitment_write_v1(text,uuid,bigint,integer,jsonb) from public, anon, authenticated, service_role;
grant execute on function public.recruitment_write_v1(text,uuid,bigint,integer,jsonb) to authenticated;

create or replace function workspace_internal.recruitment_edit_snapshot_v1(resource text, target bigint)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog
as $$
declare
  workspace uuid;
  actor uuid := auth.uid();
  snapshot jsonb;
  archived timestamptz;
begin
  if actor is null or (auth.jwt()->>'is_anonymous') = 'true' then
    raise exception 'Workspace authorization required' using errcode = '42501';
  end if;
  workspace := workspace_internal.selected_read_workspace();
  perform workspace_internal.assert_recruitment_writer_v1(workspace, actor, false);
  case resource
    when 'candidate' then
      select jsonb_build_object('id',id,'record_version',record_version,'full_name',full_name,'email',email,'college',college,
        'branch',branch,'cgpa',cgpa,'github',github,'status',status,'test_code',test_code,'test_la',test_la,'archived_at',archived_at),
        c.archived_at into snapshot, archived from public.candidates c where c.id = target and c.workspace_id = workspace;
    when 'job' then
      select jsonb_build_object('id',id,'record_version',record_version,'title',title,'requirements',requirements,'archived_at',archived_at),
        j.archived_at into snapshot, archived from public.job_descriptions j where j.id = target and j.workspace_id = workspace;
    when 'dataset' then
      select jsonb_build_object('id',id,'record_version',record_version,'dataset_name',dataset_name,'total_candidates',total_candidates,
        'archived_at',archived_at), d.archived_at into snapshot, archived from public.dataset_uploads d where d.id = target and d.workspace_id = workspace;
    else raise exception 'Unknown edit snapshot resource' using errcode = '22023';
  end case;
  if snapshot is null then raise exception 'Resource unavailable' using errcode = 'P0002'; end if;
  if archived is not null then
    perform workspace_internal.assert_recruitment_writer_v1(workspace, actor, true);
  end if;
  return snapshot;
end;
$$;
revoke all on function workspace_internal.recruitment_edit_snapshot_v1(text,bigint) from public, anon, authenticated, service_role;
grant execute on function workspace_internal.recruitment_edit_snapshot_v1(text,bigint) to authenticated;

create or replace function public.recruitment_edit_snapshot_v1(resource text,target bigint)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$ select workspace_internal.recruitment_edit_snapshot_v1($1,$2) $$;
revoke all on function public.recruitment_edit_snapshot_v1(text,bigint) from public, anon, authenticated, service_role;
grant execute on function public.recruitment_edit_snapshot_v1(text,bigint) to authenticated;

create table if not exists workspace_internal.offer_response_audit (
  offer_id bigint primary key references public.offer_letters(id) on delete restrict,
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  status text not null check (status in ('accepted','declined')),
  recorded_at timestamptz not null default statement_timestamp()
);
alter table workspace_internal.offer_response_audit enable row level security;
revoke all on workspace_internal.offer_response_audit from public, anon, authenticated, service_role;

create or replace function workspace_internal.record_offer_response_v1(
  p_candidate bigint, p_offer bigint, p_digest text, p_action text, p_reason text
)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  offer public.offer_letters;
  response_status text;
  reason text;
begin
  if p_candidate is null or p_candidate < 1 or p_offer <= 0 or p_digest is null or p_digest !~ '^[0-9a-f]{64}$'
    or p_action is null or p_action not in ('accept','decline')
    or length(p_reason) > 1000 or (p_action = 'accept' and p_reason is not null) then
    raise exception 'Invalid offer response' using errcode = '22023';
  end if;
  response_status := case when p_action = 'accept' then 'accepted' else 'declined' end;
  reason := nullif(btrim(p_reason), '');
  select o.* into offer from public.offer_letters o
    join public.candidates c on c.workspace_id = o.workspace_id and c.id = o.candidate_id
    join public.workspaces w on w.id = o.workspace_id
    where o.candidate_id = p_candidate and (p_offer is null or o.id = p_offer)
      and encode(sha256(convert_to(o.token, 'UTF8')), 'hex') = p_digest
      and o.expiration_date > clock_timestamp() and c.archived_at is null and w.status = 'active'
      and o.status in ('sent','accepted','declined')
    for update of o for share of c, w;
  if not found or offer.expiration_date <= clock_timestamp() then
    raise exception 'Offer unavailable' using errcode = 'P0002';
  end if;
  if offer.status = response_status and offer.decline_reason is not distinct from reason
    and exists (select 1 from workspace_internal.offer_response_audit a where a.offer_id = offer.id and a.status = response_status)
  then return jsonb_build_object('status', response_status); end if;
  if offer.status <> 'sent' then raise exception 'Offer already responded to' using errcode = '23514'; end if;

  update public.offer_letters set status = response_status, decline_reason = reason, responded_at = clock_timestamp()
    where id = offer.id and workspace_id = offer.workspace_id;
  insert into workspace_internal.offer_response_audit (offer_id, workspace_id, status)
    values (offer.id, offer.workspace_id, response_status);
  perform workspace_internal.record_candidate_timeline_v1(
    offer.workspace_id, offer.candidate_id, 'offer_' || response_status, 'Offer response recorded'
  );
  return jsonb_build_object('status', response_status);
end;
$$;

create or replace function public.record_offer_response_v1(
  p_candidate bigint, p_offer bigint, p_digest text, p_action text, p_reason text
)
returns jsonb language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.record_offer_response_v1($1,$2,$3,$4,$5) $$;
revoke all on function workspace_internal.record_offer_response_v1(bigint,bigint,text,text,text),
  public.record_offer_response_v1(bigint,bigint,text,text,text) from public, anon, authenticated, service_role;
grant execute on function workspace_internal.record_offer_response_v1(bigint,bigint,text,text,text),
  public.record_offer_response_v1(bigint,bigint,text,text,text) to service_role;

commit;
