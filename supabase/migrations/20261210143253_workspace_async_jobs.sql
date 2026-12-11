begin;

-- Durable job state lives in Postgres. Neither client roles nor service-role
-- callers have table grants. Narrow worker RPCs are the only execution surface.
create table if not exists workspace_internal.async_jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete restrict,
  requested_by uuid not null,
  request_id uuid not null,
  request_hash bytea not null,
  kind text not null check (kind in ('dataset_import', 'assessment', 'outreach', 'calendar', 'offer')),
  candidate_id bigint,
  approval_id uuid unique,
  input jsonb,
  result jsonb,
  state text not null default 'queued' check (
    state in ('queued', 'leased', 'dispatching', 'needs_reconciliation',
      'provider_accepted', 'succeeded', 'failed', 'cancelled')
  ),
  attempt integer not null default 0 check (attempt between 0 and 3),
  available_at timestamptz not null default clock_timestamp(),
  lease_token uuid,
  lease_until timestamptz,
  failure_code text,
  provider_reference text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (workspace_id, request_id),
  check (
    (kind = 'dataset_import' and candidate_id is null and approval_id is null)
    or (kind <> 'dataset_import' and candidate_id is not null and candidate_id > 0 and approval_id is not null)
  ),
  check ((state in ('leased', 'dispatching')) = (lease_token is not null and lease_until is not null))
);

alter table workspace_internal.async_jobs enable row level security;
revoke all on table workspace_internal.async_jobs from public, anon, authenticated, service_role;

create unique index if not exists async_jobs_effect_fingerprint on workspace_internal.async_jobs (workspace_id, request_hash)
  where kind <> 'dataset_import';
create index if not exists async_jobs_claimable on workspace_internal.async_jobs (
  kind, (coalesce(lease_until, available_at)), created_at, id
) where state in ('queued', 'leased', 'dispatching');

create table if not exists workspace_internal.async_job_events (
  id bigint generated always as identity primary key,
  job_id uuid not null references workspace_internal.async_jobs(id) on delete restrict,
  happened_at timestamptz not null default clock_timestamp(),
  database_role text not null,
  actor_id uuid,
  state text not null,
  attempt int not null,
  failure_code text,
  provider_reference text
);

alter table workspace_internal.async_job_events enable row level security;
revoke all on table workspace_internal.async_job_events from public, anon, authenticated, service_role;
revoke all on sequence workspace_internal.async_job_events_id_seq from public, anon, authenticated, service_role;
create index if not exists async_job_events_job on workspace_internal.async_job_events (job_id, id);

create or replace function workspace_internal.audit_async_job_v1()
returns trigger language plpgsql security definer set search_path = pg_catalog
as $$
begin
  insert into workspace_internal.async_job_events (
    job_id, database_role, actor_id, state, attempt, failure_code, provider_reference
  ) values (
    new.id, coalesce(nullif(current_setting('role', true), 'none'), session_user::text),
    auth.uid(), new.state, new.attempt, new.failure_code, new.provider_reference
  );
  return null;
end;
$$;

revoke all on function workspace_internal.audit_async_job_v1() from public, anon, authenticated, service_role;
drop trigger if exists audit_async_job on workspace_internal.async_jobs;
create trigger audit_async_job after insert or update on workspace_internal.async_jobs
  for each row execute function workspace_internal.audit_async_job_v1();

-- Keep someone's membership and workspace valid
-- through the same transaction as the mutation. Background work rechecks the
-- original actor; a job UUID and its lease are never credentials.
create or replace function workspace_internal.async_actor_allowed_v1(p_workspace uuid, p_actor uuid, p_permission text)
returns boolean language plpgsql set search_path = pg_catalog
as $$
begin
  perform 1 from public.workspaces w
  join public.workspace_memberships m on m.workspace_id = w.id
  where w.id = p_workspace and w.status = 'active'
    and m.user_id = p_actor and m.status = 'active'
    and case p_permission
      when 'admin' then m.role in ('owner', 'admin')
      when 'write' then m.role in ('owner', 'admin', 'recruiter')
      when 'read' then true
      else false
    end
  for share of w, m;
  return found;
end;
$$;

revoke all on function workspace_internal.async_actor_allowed_v1(uuid, uuid, text)
  from public, anon, authenticated, service_role;

create or replace function workspace_internal.async_job_status_json_v1(job workspace_internal.async_jobs)
returns jsonb language sql stable set search_path = pg_catalog
as $$
  select jsonb_build_object(
    'id', job.id, 'kind', job.kind, 'state', job.state, 'attempt', job.attempt,
    'failureCode', job.failure_code, 'createdAt', job.created_at, 'updatedAt', job.updated_at,
    'result', case when job.kind = 'dataset_import' and job.state = 'succeeded' then job.result end
  )
$$;

revoke all on function workspace_internal.async_job_status_json_v1(workspace_internal.async_jobs)
  from public, anon, authenticated, service_role;

create or replace function workspace_internal.enqueue_async_job_v1(
  p_kind text, p_request uuid, p_input jsonb, p_candidate bigint, p_approval uuid
)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  actor uuid := auth.uid();
  workspace uuid := workspace_internal.selected_read_workspace();
  fingerprint bytea;
  job workspace_internal.async_jobs;
begin
  if p_kind is null or p_kind not in ('dataset_import', 'assessment', 'outreach', 'calendar', 'offer')
    or p_request is null or jsonb_typeof(p_input) is distinct from 'object' then
    raise exception 'Invalid asynchronous job request' using errcode = '22023';
  end if;
  if actor is null or (auth.jwt()->>'is_anonymous') = 'true'
    or not workspace_internal.async_actor_allowed_v1(workspace, actor,
      case when p_kind = 'dataset_import' then 'admin' else 'write' end) then
    raise exception 'Workspace permission required' using errcode = '42501';
  end if;
  if p_kind = 'dataset_import' then
    if p_candidate is not null or p_approval is not null or octet_length(p_input::text) > 1000000
      or jsonb_typeof(p_input->'datasetName') is distinct from 'string'
      or length(btrim(p_input->>'datasetName')) not between 1 and 160
      or jsonb_typeof(p_input->'rows') is distinct from 'array'
      or (p_input - 'datasetName' - 'rows') <> '{}'::jsonb then
      raise exception 'Invalid dataset input' using errcode = '22023';
    end if;
    if jsonb_array_length(p_input->'rows') not between 1 and 500 then
      raise exception 'Invalid dataset input' using errcode = '22023';
    end if;
  elsif p_candidate is null or p_candidate <= 0 or p_approval is null or octet_length(p_input::text) > 16384 then
    raise exception 'Invalid external effect input' using errcode = '22023';
  end if;
  fingerprint := sha256(convert_to(jsonb_build_array(p_kind, p_candidate, p_input)::text, 'UTF8'));

  insert into workspace_internal.async_jobs (workspace_id, requested_by, request_id, request_hash,
      kind, candidate_id, approval_id, input)
    values (workspace, actor, p_request, fingerprint, p_kind, p_candidate, p_approval, p_input)
    on conflict do nothing returning * into job;
  if found then
    if job.kind <> 'dataset_import' then
      -- Authorization, one-time approval consumption, and durable intent
      -- creation either all commit or all roll back.
      perform workspace_internal.consume_recruitment_approval_v1(p_approval, workspace, p_candidate, p_kind, p_input);
    end if;
  else
    select j.* into job from workspace_internal.async_jobs j
      where j.workspace_id = workspace and j.request_id = p_request;
    if not found or job.requested_by <> actor or job.request_hash <> fingerprint
      or job.approval_id is distinct from p_approval then
      raise exception 'Conflicting asynchronous job request' using errcode = '23505';
    end if;
  end if;
  return workspace_internal.async_job_status_json_v1(job);
end;
$$;

create or replace function workspace_internal.read_async_job_v1(p_id uuid, p_cancel boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  actor uuid := auth.uid();
  workspace uuid := workspace_internal.selected_read_workspace();
  job workspace_internal.async_jobs;
begin
  if actor is null or (auth.jwt()->>'is_anonymous') = 'true'
    or not workspace_internal.async_actor_allowed_v1(workspace, actor, case when p_cancel then 'write' else 'read' end) then
    raise exception 'Workspace permission required' using errcode = '42501';
  end if;
  if p_cancel then
    update workspace_internal.async_jobs j set state = 'cancelled', input = null, updated_at = clock_timestamp()
      where j.id = p_id and j.workspace_id = workspace and j.state = 'queued'
        and (j.requested_by = actor or workspace_internal.async_actor_allowed_v1(workspace, actor, 'admin'))
        and (j.kind <> 'dataset_import' or workspace_internal.async_actor_allowed_v1(workspace, actor, 'admin'))
      returning * into job;
    if found then return workspace_internal.async_job_status_json_v1(job); end if;
  end if;
  select j.* into job from workspace_internal.async_jobs j where j.id = p_id and j.workspace_id = workspace;
  if not found then return null; end if;
  if p_cancel then raise exception 'Asynchronous job cannot be cancelled' using errcode = '23514'; end if;
  return workspace_internal.async_job_status_json_v1(job);
end;
$$;

-- No client entry point creates effect intents until a connector has passed
-- its restoration gate. Trusted SQL callers can enqueue through the private
-- function above and necessarily consume authorization in the same transaction.
create or replace function workspace_internal.submit_dataset_job_v1(p_request uuid, p_input jsonb)
returns jsonb language sql security definer set search_path = pg_catalog
as $$ select workspace_internal.enqueue_async_job_v1('dataset_import', p_request, p_input, null, null) $$;

revoke all on function workspace_internal.enqueue_async_job_v1(text, uuid, jsonb, bigint, uuid),
  workspace_internal.submit_dataset_job_v1(uuid, jsonb),
  workspace_internal.read_async_job_v1(uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function workspace_internal.submit_dataset_job_v1(uuid, jsonb),
  workspace_internal.read_async_job_v1(uuid, boolean) to authenticated;

create or replace function public.enqueue_dataset_job_v1(p_request uuid, p_input jsonb)
returns jsonb language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.submit_dataset_job_v1(p_request, p_input) $$;

create or replace function public.get_async_job_v1(p_id uuid)
returns jsonb language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.read_async_job_v1(p_id, false) $$;

create or replace function public.cancel_async_job_v1(p_id uuid)
returns jsonb language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.read_async_job_v1(p_id, true) $$;

revoke all on function public.enqueue_dataset_job_v1(uuid, jsonb), public.get_async_job_v1(uuid),
  public.cancel_async_job_v1(uuid) from public, anon, authenticated, service_role;
grant execute on function public.enqueue_dataset_job_v1(uuid, jsonb), public.get_async_job_v1(uuid),
  public.cancel_async_job_v1(uuid) to authenticated;

create or replace function public.claim_async_job_v1(p_kind text)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  job workspace_internal.async_jobs;
  next_state text;
  reason text;
  at_time timestamptz := clock_timestamp();
begin
  select j.* into job from workspace_internal.async_jobs j
    where j.kind = p_kind and j.state in ('queued', 'leased', 'dispatching')
      and coalesce(j.lease_until, j.available_at) <= at_time
    order by coalesce(j.lease_until, j.available_at), j.created_at, j.id
    for update skip locked limit 1;
  if not found then return null; end if;

  if job.state = 'dispatching' then
    next_state := 'needs_reconciliation';
    reason := 'dispatch_interrupted';
  elsif job.attempt >= 3 then
    next_state := 'failed';
    reason := 'retry_budget_exhausted';
  elsif not workspace_internal.async_actor_allowed_v1(job.workspace_id, job.requested_by,
    case when job.kind = 'dataset_import' then 'admin' else 'write' end) then
    next_state := 'cancelled';
    reason := 'authorization_revoked';
  else
    next_state := 'leased';
  end if;

  update workspace_internal.async_jobs set state = next_state, failure_code = reason,
      input = case when next_state = 'leased' then input end,
      attempt = attempt + case when next_state = 'leased' then 1 else 0 end,
      lease_token = case when next_state = 'leased' then gen_random_uuid() end,
      lease_until = case when next_state = 'leased' then at_time + interval '2 minutes' end,
      updated_at = at_time
    where id = job.id returning * into job;
  if next_state <> 'leased' then return null; end if;
  return jsonb_build_object('id', job.id, 'lease', job.lease_token);
end;
$$;

create or replace function public.process_dataset_job_v1(p_id uuid, p_lease uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  job workspace_internal.async_jobs;
  next_state text;
  reason text;
  import_result jsonb;
begin
  select j.* into job from workspace_internal.async_jobs j
    where j.id = p_id and j.kind = 'dataset_import' and j.state = 'leased'
      and j.lease_token = p_lease and j.lease_until > clock_timestamp()
    for update;
  if not found then raise exception 'Unknown or expired job lease' using errcode = '42501'; end if;

  if not workspace_internal.async_actor_allowed_v1(job.workspace_id, job.requested_by, 'admin') then
    next_state := 'cancelled';
    reason := 'authorization_revoked';
  else
    -- Failed import statements roll back inside this block. A successful
    -- import and the result commit together, even if the RPC response is lost.
    begin
      import_result := workspace_internal.import_dataset_rpc_v1(job.workspace_id, job.requested_by, job.input);
      if jsonb_typeof(import_result) is distinct from 'object'
        or jsonb_typeof(import_result->'id') is distinct from 'number'
        or (import_result->>'id')::bigint <= 0
        or jsonb_typeof(import_result->'total_candidates') is distinct from 'number'
        or (import_result->>'total_candidates')::bigint < 1 then
        raise exception 'Unexpected dataset import result';
      end if;
      import_result := jsonb_build_object(
        'datasetId', import_result->'id', 'totalCandidates', import_result->'total_candidates'
      );
      next_state := 'succeeded';
    exception
      when serialization_failure or deadlock_detected or lock_not_available then
        next_state := case when job.attempt < 3 then 'queued' else 'failed' end;
        reason := case when job.attempt < 3 then 'temporary_database_error' else 'retry_budget_exhausted' end;
      when data_exception or integrity_constraint_violation or insufficient_privilege then
        next_state := 'failed';
        reason := 'dataset_rejected';
    end;
  end if;

  update workspace_internal.async_jobs set state = next_state, failure_code = reason,
      input = case when next_state = 'queued' then input end,
      result = case when next_state = 'succeeded' then import_result end,
      available_at = clock_timestamp() + make_interval(secs => 5 * job.attempt),
      lease_token = null, lease_until = null, updated_at = clock_timestamp()
    where id = job.id returning * into job;
  return workspace_internal.async_job_status_json_v1(job);
end;
$$;

create or replace function public.begin_async_effect_v1(p_id uuid, p_lease uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  job workspace_internal.async_jobs;
  authorized boolean;
begin
  select j.* into job from workspace_internal.async_jobs j
    where j.id = p_id and j.kind <> 'dataset_import' and j.state = 'leased'
      and j.lease_token = p_lease and j.lease_until > clock_timestamp()
    for update;
  if not found then raise exception 'Unknown or expired effect lease' using errcode = '42501'; end if;

  authorized := workspace_internal.async_actor_allowed_v1(job.workspace_id, job.requested_by, 'write');
  if authorized then
    begin
      perform workspace_internal.verify_recruitment_approval_v1(
        job.approval_id, job.workspace_id, job.candidate_id, job.kind, job.input
      );
    exception when insufficient_privilege or no_data_found or serialization_failure then
      authorized := false;
    end;
  end if;

  if not authorized then
    update workspace_internal.async_jobs set state = 'cancelled', failure_code = 'approval_unavailable',
      input = null, lease_token = null, lease_until = null, updated_at = clock_timestamp()
      where id = job.id;
    return null;
  end if;

  -- The caller may send only after this transaction has committed. If its
  -- response is lost, the persisted dispatching state forbids another send.
  update workspace_internal.async_jobs set state = 'dispatching', updated_at = clock_timestamp(),
      lease_until = clock_timestamp() + interval '2 minutes'
    where id = job.id;
  return jsonb_build_object(
    'id', job.id, 'workspaceId', job.workspace_id, 'candidateId', job.candidate_id, 'kind', job.kind,
    'providerKey', job.id, 'input', job.input
  );
end;
$$;

create or replace function public.settle_async_effect_v1(p_id uuid, p_lease uuid, p_outcome text, p_reference text)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  job workspace_internal.async_jobs;
  next_state text;
begin
  -- Provider acknowledgments and final reconciliation are different events.
  -- Reconciliation is privileged and requires an opaque reviewed evidence ref.
  if p_outcome is null or p_outcome not in ('accepted', 'rejected', 'unknown', 'confirmed')
    or (p_reference is not null and p_reference !~ '^[A-Za-z0-9._:-]{1,120}$')
    or (p_outcome in ('accepted', 'confirmed') and p_reference is null)
    or (p_outcome = 'confirmed' and p_lease is not null)
    or (p_lease is null and (p_reference is null or p_outcome = 'unknown')) then
    raise exception 'Invalid effect outcome' using errcode = '22023';
  end if;
  select j.* into job from workspace_internal.async_jobs j
    where j.id = p_id and j.kind <> 'dataset_import'
      and ((p_lease is not null and j.state = 'dispatching' and j.lease_token = p_lease
          and j.lease_until > clock_timestamp())
        or (p_lease is null and (
          j.state = 'needs_reconciliation'
          or (j.state = 'provider_accepted' and p_outcome in ('confirmed', 'rejected'))
        )))
    for update;
  if not found then raise exception 'Effect settlement is unavailable' using errcode = '42501'; end if;

  next_state := case p_outcome when 'accepted' then 'provider_accepted'
    when 'confirmed' then 'succeeded' when 'rejected' then 'failed' else 'needs_reconciliation' end;
  update workspace_internal.async_jobs set state = next_state, input = null,
      failure_code = case p_outcome when 'rejected' then 'provider_rejected' when 'unknown' then 'provider_outcome_unknown' end,
      provider_reference = coalesce(p_reference, provider_reference),
      lease_token = null, lease_until = null, updated_at = clock_timestamp()
    where id = job.id returning * into job;
  return workspace_internal.async_job_status_json_v1(job);
end;
$$;

revoke all on function public.claim_async_job_v1(text), public.process_dataset_job_v1(uuid, uuid),
  public.begin_async_effect_v1(uuid, uuid), public.settle_async_effect_v1(uuid, uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.claim_async_job_v1(text), public.process_dataset_job_v1(uuid, uuid),
  public.begin_async_effect_v1(uuid, uuid), public.settle_async_effect_v1(uuid, uuid, text, text)
  to service_role;

create or replace function workspace_internal.read_async_submission_v1(p_request uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog
as $$
declare
  workspace uuid := workspace_internal.selected_read_workspace();
  actor uuid := auth.uid();
  job workspace_internal.async_jobs;
begin
  if workspace is null or actor is null then
    raise exception 'Workspace permission required' using errcode = '42501';
  end if;
  select j.* into job from workspace_internal.async_jobs j
    where j.workspace_id = workspace and j.request_id = p_request and j.requested_by = actor;
  if not found then return null; end if;
  return workspace_internal.async_job_status_json_v1(job);
end;
$$;

create or replace function public.get_async_submission_v1(p_request uuid)
returns jsonb language sql stable security invoker set search_path = pg_catalog
as $$ select workspace_internal.read_async_submission_v1($1) $$;
revoke all on function workspace_internal.read_async_submission_v1(uuid),
  public.get_async_submission_v1(uuid) from public, anon, authenticated, service_role;
grant execute on function workspace_internal.read_async_submission_v1(uuid),
  public.get_async_submission_v1(uuid) to authenticated;

commit;
