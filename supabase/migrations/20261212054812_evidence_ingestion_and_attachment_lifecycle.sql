begin;

-- Keep the private document index authoritative for upload, reads, extraction,
-- revocation and cleanup. Legacy verified rows remain readable; newly reserved
-- objects are not exposed until the server has finalized the upload.
alter table workspace_internal.candidate_documents
  add column if not exists storage_state text not null default 'available',
  add column if not exists storage_sha256 bytea,
  add column if not exists storage_bytes bigint,
  add column if not exists storage_content_type text,
  add column if not exists created_by uuid;

alter table workspace_internal.candidate_documents
  drop constraint if exists candidate_documents_storage_state_check,
  drop constraint if exists candidate_documents_storage_bytes_check,
  drop constraint if exists candidate_documents_storage_sha256_check;
alter table workspace_internal.candidate_documents
  add constraint candidate_documents_storage_state_check
    check (storage_state in ('uploading', 'available', 'cleanup_pending', 'deleted')),
  add constraint candidate_documents_storage_bytes_check
    check (storage_bytes is null or storage_bytes between 5 and 5242880),
  add constraint candidate_documents_storage_sha256_check
    check (storage_sha256 is null or octet_length(storage_sha256) = 32);
create index if not exists candidate_documents_cleanup_idx
  on workspace_internal.candidate_documents (created_at, id)
  where storage_state = 'cleanup_pending';

create or replace function workspace_internal.reserve_candidate_document_v1(
  p_candidate bigint, p_document uuid, p_kind text, p_size bigint, p_sha256 text
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  workspace uuid := workspace_internal.selected_read_workspace();
  actor uuid := auth.uid();
  existing workspace_internal.candidate_documents;
begin
  if actor is null or (auth.jwt()->>'is_anonymous') = 'true' then
    raise exception 'Workspace authorization required' using errcode = '42501';
  end if;
  perform workspace_internal.assert_recruitment_writer_v1(workspace, actor, false);
  if p_candidate is null or p_candidate <= 0 or p_document is null or p_kind is distinct from 'resume'
    or p_size is null or p_size not between 5 and 5242880 or p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$'
    or not exists(select 1 from public.candidates c where c.workspace_id = workspace and c.id = p_candidate and c.archived_at is null)
    or not exists(select 1 from workspace_internal.evidence_fixture_workspaces f where f.workspace_id = workspace) then
    raise exception 'Private resume upload is unavailable' using errcode = '22023';
  end if;
  insert into workspace_internal.candidate_documents
    (id, workspace_id, candidate_id, kind, storage_state, storage_sha256, storage_bytes, storage_content_type, created_by)
    values (p_document, workspace, p_candidate, p_kind, 'uploading', decode(p_sha256, 'hex'), p_size, 'application/pdf', actor)
    on conflict (id) do nothing;
  select d.* into existing from workspace_internal.candidate_documents d where d.id = p_document for update;
  if existing.workspace_id <> workspace or existing.candidate_id <> p_candidate or existing.kind <> p_kind
    or existing.storage_sha256 <> decode(p_sha256, 'hex') or existing.storage_bytes <> p_size
    or existing.created_by <> actor or existing.storage_state not in ('uploading', 'available')
    or existing.revoked_at is not null then
    raise exception 'Document identifier is already in use' using errcode = '23505';
  end if;
  return jsonb_build_object('id', existing.id, 'state', existing.storage_state);
end;
$$;

create or replace function workspace_internal.complete_candidate_document_upload_v1(p_document uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
declare
  workspace uuid := workspace_internal.selected_read_workspace();
  actor uuid := auth.uid();
begin
  if actor is null or (auth.jwt()->>'is_anonymous') = 'true' then
    raise exception 'Workspace authorization required' using errcode = '42501';
  end if;
  perform workspace_internal.assert_recruitment_writer_v1(workspace, actor, false);
  update workspace_internal.candidate_documents d set storage_state = 'available'
    where d.workspace_id = workspace and d.id = p_document and d.created_by = actor
      and d.storage_state = 'uploading' and d.revoked_at is null
      and d.storage_bytes between 5 and 5242880 and octet_length(d.storage_sha256) = 32;
  if found then return true; end if;
  return exists(select 1 from workspace_internal.candidate_documents d
    where d.workspace_id = workspace and d.id = p_document and d.created_by = actor
      and d.storage_state = 'available' and d.revoked_at is null);
end;
$$;

create or replace function workspace_internal.revoke_candidate_document_v1(p_candidate bigint, p_document uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  workspace uuid := workspace_internal.selected_read_workspace();
  actor uuid := auth.uid();
  doc workspace_internal.candidate_documents;
begin
  if actor is null or (auth.jwt()->>'is_anonymous') = 'true' then
    raise exception 'Workspace authorization required' using errcode = '42501';
  end if;
  perform workspace_internal.assert_recruitment_writer_v1(workspace, actor, true);
  update workspace_internal.candidate_documents d set revoked_at = coalesce(d.revoked_at, statement_timestamp()),
      storage_state = case when d.storage_state in ('uploading', 'available', 'cleanup_pending') then 'cleanup_pending' else d.storage_state end
    where d.workspace_id = workspace and d.candidate_id = p_candidate and d.id = p_document
      and d.revoked_at is null returning * into doc;
  if not found then
    select d.* into doc from workspace_internal.candidate_documents d
      where d.workspace_id = workspace and d.candidate_id = p_candidate and d.id = p_document;
  end if;
  if doc.id is null then raise exception 'Document not found' using errcode = 'P0002'; end if;
  update workspace_internal.evidence_sources s set current_version_id = null
    where s.workspace_id = workspace and s.candidate_id = p_candidate
      and s.source_type = 'resume' and s.source_key = 'document:' || p_document::text;
  if doc.storage_state = 'cleanup_pending' then
    insert into workspace_internal.async_jobs(workspace_id,requested_by,request_id,request_hash,kind,candidate_id,input)
      values(workspace,actor,p_document,
        sha256(convert_to(jsonb_build_array('document_cleanup',p_candidate,p_document)::text,'UTF8')),
        'document_cleanup',p_candidate,jsonb_build_object('documentId',p_document)) on conflict do nothing;
  end if;
  return jsonb_build_object('id', doc.id, 'state', doc.storage_state, 'cleanupRequired', doc.storage_state = 'cleanup_pending');
end;
$$;

create or replace function workspace_internal.complete_candidate_document_cleanup_v1(p_document uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'Worker access required' using errcode = '42501'; end if;
  update workspace_internal.candidate_documents d set storage_state = 'deleted'
    where d.id = p_document and d.revoked_at is not null and d.storage_state = 'cleanup_pending';
  return found or exists(select 1 from workspace_internal.candidate_documents d where d.id = p_document and d.storage_state = 'deleted');
end;
$$;

create or replace function public.reserve_candidate_document_v1(p_candidate bigint, p_document uuid, p_kind text, p_size bigint, p_sha256 text)
returns jsonb language sql security invoker set search_path = pg_catalog as $$
  select workspace_internal.reserve_candidate_document_v1($1, $2, $3, $4, $5)
$$;
create or replace function public.complete_candidate_document_upload_v1(p_document uuid)
returns boolean language sql security invoker set search_path = pg_catalog as $$
  select workspace_internal.complete_candidate_document_upload_v1($1)
$$;
create or replace function public.revoke_candidate_document_v1(p_candidate bigint, p_document uuid)
returns jsonb language sql security invoker set search_path = pg_catalog as $$
  select workspace_internal.revoke_candidate_document_v1($1, $2)
$$;
create or replace function public.complete_candidate_document_cleanup_v1(p_document uuid)
returns boolean language sql security invoker set search_path = pg_catalog as $$
  select workspace_internal.complete_candidate_document_cleanup_v1($1)
$$;

revoke all on function workspace_internal.reserve_candidate_document_v1(bigint,uuid,text,bigint,text),
  workspace_internal.complete_candidate_document_upload_v1(uuid), workspace_internal.revoke_candidate_document_v1(bigint,uuid),
  workspace_internal.complete_candidate_document_cleanup_v1(uuid),
  public.reserve_candidate_document_v1(bigint,uuid,text,bigint,text), public.complete_candidate_document_upload_v1(uuid),
  public.revoke_candidate_document_v1(bigint,uuid), public.complete_candidate_document_cleanup_v1(uuid)
  from public, anon, authenticated, service_role;
grant execute on function workspace_internal.reserve_candidate_document_v1(bigint,uuid,text,bigint,text),
  workspace_internal.complete_candidate_document_upload_v1(uuid), workspace_internal.revoke_candidate_document_v1(bigint,uuid),
  public.reserve_candidate_document_v1(bigint,uuid,text,bigint,text), public.complete_candidate_document_upload_v1(uuid),
  public.revoke_candidate_document_v1(bigint,uuid) to authenticated;
grant execute on function workspace_internal.complete_candidate_document_cleanup_v1(uuid),
  public.complete_candidate_document_cleanup_v1(uuid) to service_role;

-- Keep document listing, signing and resume extraction tied to available files.
create or replace function workspace_internal.t2c_candidate_documents(p_candidate bigint, p_before uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  selected_workspace uuid;
  assigned_role text;
  boundary_created_at timestamptz;
  result jsonb;
begin
  select workspace_id, member_role into selected_workspace, assigned_role from workspace_internal.t2c_member_workspace();
  if selected_workspace is null or assigned_role not in ('owner', 'admin', 'recruiter') then
    raise exception 'Workspace document permission required' using errcode = '42501';
  end if;
  if p_candidate is null or p_candidate <= 0 then raise exception 'Invalid candidate' using errcode = '22023'; end if;
  if not exists (select 1 from public.candidates where workspace_id = selected_workspace and id = p_candidate and archived_at is null) then
    raise exception 'Candidate not found' using errcode = 'P0002';
  end if;
  if p_before is not null then
    select created_at into boundary_created_at from workspace_internal.candidate_documents
      where workspace_id = selected_workspace and candidate_id = p_candidate and id = p_before and storage_state = 'available' and revoked_at is null;
    if boundary_created_at is null then raise exception 'Document page not found' using errcode = 'P0002'; end if;
  end if;
  with page as (
    select id, kind, created_at from workspace_internal.candidate_documents
    where workspace_id = selected_workspace and candidate_id = p_candidate and revoked_at is null and storage_state = 'available'
      and (p_before is null or created_at < boundary_created_at or (created_at = boundary_created_at and id > p_before))
    order by created_at desc, id limit 51
  ), visible as (
    select * from page order by created_at desc, id limit 50
  )
  select jsonb_build_object(
    'rows', coalesce(jsonb_agg(to_jsonb(visible) order by created_at desc, id), '[]'::jsonb),
    'nextBefore', case when (select count(*) from page) > 50
       then (select id from visible order by created_at, id desc limit 1) end
  ) into result from visible;
  return result;
end;
$$;

create or replace function workspace_internal.t2c_authorize_document_link(p_candidate bigint, p_document uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
declare selected_workspace uuid; assigned_role text;
begin
  select workspace_id, member_role into selected_workspace, assigned_role from workspace_internal.t2c_member_workspace();
  if selected_workspace is null or assigned_role not in ('owner', 'admin', 'recruiter') then
    raise exception 'Workspace document permission required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from workspace_internal.candidate_documents d
    join public.candidates c on c.workspace_id = d.workspace_id and c.id = d.candidate_id
    where d.workspace_id = selected_workspace and d.candidate_id = p_candidate and d.id = p_document
      and d.revoked_at is null and d.storage_state = 'available' and c.archived_at is null
  ) then raise exception 'Document not found' using errcode = 'P0002'; end if;
  insert into workspace_internal.sensitive_read_audit (workspace_id, actor_id, operation, resource_id, result_count)
    values (selected_workspace, auth.uid(), 'document_link_authorized', p_document::text, 1);
  return true;
end;
$$;

create or replace function workspace_internal.phase_e_authorize_resume_v1(p_candidate bigint,p_job bigint,p_document uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
declare workspace uuid := workspace_internal.phase_e_scope(p_candidate,p_job);
begin
  perform workspace_internal.assert_recruitment_writer_v1(workspace,auth.uid(),true);
  if not exists (select 1 from workspace_internal.evidence_fixture_workspaces f where f.workspace_id=workspace) then
    raise exception 'Fixture workspace required' using errcode='42501';
  end if;
  if not exists (
    select 1 from workspace_internal.candidate_documents d
    where d.workspace_id=workspace and d.candidate_id=p_candidate and d.id=p_document
      and d.kind='resume' and d.revoked_at is null and d.storage_state='available'
    for share
  ) then raise exception 'Resume document unavailable' using errcode='P0002'; end if;
  return workspace_internal.t2c_authorize_document_link(p_candidate,p_document);
end;
$$;

-- Revoked documents no longer appear in current evidence retrieval. Clearing
-- the source pointer also makes past reviews stale without deleting their audit history.
create or replace function workspace_internal.phase_e_scoped_chunks(p_workspace uuid,p_candidate bigint,p_job bigint,p_source_types text[])
returns table(id uuid,candidate_id bigint,job_id bigint,source_id uuid,version_id uuid,source_type text,source_ref text,
  source_revision text,chunk_index integer,locator text,body text,observed_at timestamptz,fresh_until timestamptz,collection_status text,
  content_hash bytea,lexical tsvector)
language sql stable security invoker set search_path = pg_catalog as $$
  select c.id,s.candidate_id,s.job_id,s.id,v.id,s.source_type,v.source_ref,v.source_revision,c.chunk_index,c.locator,c.body,
    v.observed_at,v.fresh_until,v.collection_status,c.content_hash,c.lexical
  from workspace_internal.evidence_sources s
  join workspace_internal.evidence_versions v on v.workspace_id=s.workspace_id and v.source_id=s.id and v.id=s.current_version_id
  join workspace_internal.evidence_chunks c on c.workspace_id=s.workspace_id and c.version_id=v.id
  join public.candidates candidate on candidate.workspace_id=s.workspace_id and candidate.id=s.candidate_id and candidate.archived_at is null
  left join public.job_descriptions job on job.workspace_id=s.workspace_id and job.id=s.job_id
  left join workspace_internal.candidate_documents d on s.source_type='resume'
    and s.source_key ~ '^document:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and d.id=(substring(s.source_key from 10))::uuid
    and d.workspace_id=s.workspace_id and d.candidate_id=s.candidate_id
  where s.workspace_id=p_workspace and v.fresh_until>statement_timestamp()
    and (p_candidate is null or s.candidate_id=p_candidate)
    and (s.job_id is null or (s.job_id=p_job and job.archived_at is null))
    and (p_source_types is null or s.source_type=any(p_source_types))
    and (s.source_type <> 'resume' or s.source_key !~ '^document:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or (d.id is not null and d.revoked_at is null and d.storage_state='available'))
$$;
revoke all on function workspace_internal.phase_e_scoped_chunks(uuid,bigint,bigint,text[]) from public,anon,authenticated,service_role;
grant execute on function workspace_internal.phase_e_scoped_chunks(uuid,bigint,bigint,text[]) to authenticated;

-- Add evidence ingestion to the existing Postgres job table and lease protocol.
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid='workspace_internal.async_jobs'::regclass and contype='c'
    and pg_get_constraintdef(oid) like '%kind%' loop
    execute format('alter table workspace_internal.async_jobs drop constraint %I', c.conname);
  end loop;
  for c in select conname from pg_constraint where conrelid='workspace_internal.async_jobs'::regclass and contype='c'
    and pg_get_constraintdef(oid) like '%approval_id%' loop
    execute format('alter table workspace_internal.async_jobs drop constraint %I', c.conname);
  end loop;
end;
$$;
alter table workspace_internal.async_jobs add constraint async_jobs_kind_check
  check (kind in ('dataset_import', 'assessment', 'outreach', 'calendar', 'offer', 'evidence_ingestion', 'document_cleanup'));
alter table workspace_internal.async_jobs add constraint async_jobs_candidate_approval_shape
  check (
    (kind = 'dataset_import' and candidate_id is null and approval_id is null)
    or (kind = 'evidence_ingestion' and candidate_id is not null and candidate_id > 0 and approval_id is null)
    or (kind = 'document_cleanup' and candidate_id is not null and candidate_id > 0 and approval_id is null)
    or (kind not in ('dataset_import','evidence_ingestion','document_cleanup') and candidate_id is not null and candidate_id > 0 and approval_id is not null)
  );
drop index if exists workspace_internal.async_jobs_effect_fingerprint;
create unique index async_jobs_effect_fingerprint on workspace_internal.async_jobs (workspace_id, request_hash)
  where kind not in ('dataset_import', 'evidence_ingestion', 'document_cleanup');

create or replace function workspace_internal.enqueue_evidence_ingestion_v1(p_request uuid,p_candidate bigint,p_job bigint,p_input jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  workspace uuid := workspace_internal.selected_read_workspace();
  actor uuid := auth.uid();
  fingerprint bytea;
  queued workspace_internal.async_jobs;
  source_type text := p_input->>'sourceType';
  document_id uuid;
begin
  if actor is null or (auth.jwt()->>'is_anonymous')='true' or p_request is null or p_candidate is null or p_candidate<=0
    or jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>4096
    or not workspace_internal.async_actor_allowed_v1(workspace,actor,'admin')
    or not exists(select 1 from workspace_internal.evidence_fixture_workspaces f where f.workspace_id=workspace)
    or not exists(select 1 from public.candidates c where c.workspace_id=workspace and c.id=p_candidate and c.archived_at is null)
    or (p_job is not null and not exists(select 1 from public.job_descriptions j where j.workspace_id=workspace and j.id=p_job and j.archived_at is null)) then
    raise exception 'Workspace evidence permission required' using errcode='42501';
  end if;
  if source_type='resume' then
    if (p_input-'sourceType'-'documentId')<>'{}'::jsonb or jsonb_typeof(p_input->'documentId') is distinct from 'string'
      or (p_input->>'documentId') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Invalid resume ingestion request' using errcode='22023';
    end if;
    document_id := (p_input->>'documentId')::uuid;
    if not exists(select 1 from workspace_internal.candidate_documents d where d.workspace_id=workspace
        and d.candidate_id=p_candidate and d.id=document_id and d.kind='resume' and d.revoked_at is null and d.storage_state='available') then
      raise exception 'Resume document unavailable' using errcode='P0002';
    end if;
  elsif source_type='source_code' then
    if (p_input-'sourceType'-'owner'-'repository'-'commitSha'-'path'-'firstLine')<>'{}'::jsonb
      or coalesce(p_input->>'owner','') !~ '^[A-Za-z0-9][A-Za-z0-9-]{0,38}$'
      or coalesce(p_input->>'repository','') !~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$'
      or coalesce(p_input->>'commitSha','') !~ '^[a-fA-F0-9]{40}([a-fA-F0-9]{24})?$'
      or coalesce(p_input->>'path','') !~ '^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*$'
      or p_input->>'path' ~ '(^|/)[.]{1,2}(/|$)'
      or jsonb_typeof(p_input->'firstLine') is distinct from 'number'
      or coalesce(p_input->>'firstLine','') !~ '^[0-9]{1,6}$'
      or (p_input->>'firstLine')::integer not between 1 and 100000 then
      raise exception 'Invalid pinned repository ingestion request' using errcode='22023';
    end if;
  else
    raise exception 'Unsupported evidence source' using errcode='22023';
  end if;
  fingerprint := sha256(convert_to(jsonb_build_array('evidence_ingestion',p_candidate,p_job,p_input)::text,'UTF8'));
  insert into workspace_internal.async_jobs(workspace_id,requested_by,request_id,request_hash,kind,candidate_id,input)
    values(workspace,actor,p_request,fingerprint,'evidence_ingestion',p_candidate,
      jsonb_build_object('jobId',p_job,'source',p_input)) on conflict do nothing returning * into queued;
  if not found then
    select j.* into queued from workspace_internal.async_jobs j where j.workspace_id=workspace and j.request_id=p_request;
    if not found or queued.requested_by<>actor or queued.kind<>'evidence_ingestion' or queued.request_hash<>fingerprint then
      raise exception 'Conflicting evidence ingestion request' using errcode='23505';
    end if;
  end if;
  return workspace_internal.async_job_status_json_v1(queued);
end;
$$;

create or replace function public.enqueue_evidence_ingestion_v1(p_request uuid,p_candidate bigint,p_job bigint,p_input jsonb)
returns jsonb language sql security invoker set search_path = pg_catalog as $$
  select workspace_internal.enqueue_evidence_ingestion_v1($1,$2,$3,$4)
$$;

create or replace function public.claim_async_job_v1(p_kind text)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare job workspace_internal.async_jobs; next_state text; reason text; at_time timestamptz:=clock_timestamp();
begin
  select j.* into job from workspace_internal.async_jobs j where j.kind=p_kind and j.state in ('queued','leased','dispatching')
    and coalesce(j.lease_until,j.available_at)<=at_time order by coalesce(j.lease_until,j.available_at),j.created_at,j.id for update skip locked limit 1;
  if not found then return null; end if;
  if job.state='dispatching' then next_state:='needs_reconciliation'; reason:='dispatch_interrupted';
  elsif job.attempt>=3 then next_state:='failed'; reason:='retry_budget_exhausted';
  elsif job.kind <> 'document_cleanup' and not workspace_internal.async_actor_allowed_v1(job.workspace_id,job.requested_by,
    case when job.kind in ('dataset_import','evidence_ingestion') then 'admin' else 'write' end) then
    next_state:='cancelled'; reason:='authorization_revoked';
  else next_state:='leased'; reason:=null; end if;
  update workspace_internal.async_jobs set state=next_state,failure_code=reason,
      input=case when next_state='leased' then input end,
      attempt=attempt+case when next_state='leased' then 1 else 0 end,
      lease_token=case when next_state='leased' then gen_random_uuid() end,
      lease_until=case when next_state='leased' then at_time+interval '2 minutes' end,updated_at=at_time
    where id=job.id returning * into job;
  if next_state<>'leased' then return null; end if;
  return jsonb_build_object('id',job.id,'lease',job.lease_token);
end;
$$;

create or replace function workspace_internal.read_async_job_v1(p_id uuid,p_cancel boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare actor uuid:=auth.uid(); workspace uuid:=workspace_internal.selected_read_workspace(); job workspace_internal.async_jobs;
begin
  if actor is null or (auth.jwt()->>'is_anonymous')='true'
    or not workspace_internal.async_actor_allowed_v1(workspace,actor,case when p_cancel then 'write' else 'read' end) then
    raise exception 'Workspace permission required' using errcode='42501';
  end if;
  if p_cancel then
    update workspace_internal.async_jobs j set state='cancelled',input=null,lease_token=null,lease_until=null,updated_at=clock_timestamp()
      where j.id=p_id and j.workspace_id=workspace and (j.state='queued' or (j.kind='evidence_ingestion' and j.state='leased'))
        and (j.requested_by=actor or workspace_internal.async_actor_allowed_v1(workspace,actor,'admin'))
        and j.kind <> 'document_cleanup'
        and (j.kind not in ('dataset_import','evidence_ingestion') or workspace_internal.async_actor_allowed_v1(workspace,actor,'admin'))
      returning * into job;
    if found then return workspace_internal.async_job_status_json_v1(job); end if;
  end if;
  select j.* into job from workspace_internal.async_jobs j where j.id=p_id and j.workspace_id=workspace;
  if not found then return null; end if;
  if p_cancel then raise exception 'Asynchronous job cannot be cancelled' using errcode='23514'; end if;
  return workspace_internal.async_job_status_json_v1(job);
end;
$$;

create or replace function workspace_internal.async_job_status_json_v1(job workspace_internal.async_jobs)
returns jsonb language sql stable set search_path = pg_catalog as $$
  select jsonb_build_object('id',job.id,'kind',job.kind,'state',job.state,'attempt',job.attempt,
    'failureCode',job.failure_code,'createdAt',job.created_at,'updatedAt',job.updated_at,
    'result',case when job.state='succeeded' then job.result end)
$$;

create or replace function public.load_evidence_ingestion_v1(p_id uuid,p_lease uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare job workspace_internal.async_jobs;
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'Worker access required' using errcode='42501'; end if;
  select j.* into job from workspace_internal.async_jobs j where j.id=p_id and j.kind='evidence_ingestion'
    and j.state='leased' and j.lease_token=p_lease and j.lease_until>clock_timestamp() for update;
  if not found then return null; end if;
  if not workspace_internal.async_actor_allowed_v1(job.workspace_id,job.requested_by,'admin') then
    update workspace_internal.async_jobs set state='cancelled',input=null,lease_token=null,lease_until=null,
      failure_code='authorization_revoked',updated_at=clock_timestamp() where id=job.id;
    return null;
  end if;
  return jsonb_build_object('id',job.id,'workspaceId',job.workspace_id,'actorId',job.requested_by,
    'candidateId',job.candidate_id,'attempt',job.attempt,'input',job.input);
end;
$$;

create or replace function public.heartbeat_evidence_ingestion_v1(p_id uuid,p_lease uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'Worker access required' using errcode='42501'; end if;
  update workspace_internal.async_jobs set lease_until=clock_timestamp()+interval '2 minutes',updated_at=clock_timestamp()
    where id=p_id and kind='evidence_ingestion' and state='leased' and lease_token=p_lease and lease_until>clock_timestamp();
  return found;
end;
$$;

create or replace function public.missing_evidence_job_embeddings_v1(p_id uuid,p_lease uuid,p_digests jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare job workspace_internal.async_jobs; source jsonb; missing jsonb;
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'Worker access required' using errcode='42501'; end if;
  if jsonb_typeof(p_digests) is distinct from 'array' or jsonb_array_length(p_digests) not between 1 and 32
    or exists(select 1 from jsonb_array_elements(p_digests) d where jsonb_typeof(d)<>'string' or d::text !~ '^"[a-f0-9]{64}"$') then
    raise exception 'Invalid embedding digest batch' using errcode='22023';
  end if;
  select j.* into job from workspace_internal.async_jobs j where j.id=p_id and j.kind='evidence_ingestion'
    and j.state='leased' and j.lease_token=p_lease and j.lease_until>clock_timestamp() for share;
  if not found or not workspace_internal.async_actor_allowed_v1(job.workspace_id,job.requested_by,'admin') then
    raise exception 'Worker lease or authorization unavailable' using errcode='42501';
  end if;
  source:=job.input->'source';
  perform set_config('request.jwt.claim.sub',job.requested_by::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',job.requested_by,'role','authenticated','is_anonymous',false)::text,true);
  perform set_config('request.headers',jsonb_build_object('x-workspace-id',job.workspace_id)::text,true);
  return public.phase_e_missing_embeddings_v1(job.candidate_id,(job.input->>'jobId')::bigint,p_digests);
end;
$$;

create or replace function public.complete_evidence_ingestion_v1(
  p_id uuid,p_lease uuid,p_source_ref text,p_revision text,p_observed_at timestamptz,p_fresh_until timestamptz,
  p_chunks jsonb,p_model text
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare job workspace_internal.async_jobs; source jsonb; ingested_result jsonb; kind text; source_key text; document_id uuid; job_id bigint;
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'Worker access required' using errcode='42501'; end if;
  select j.* into job from workspace_internal.async_jobs j where j.id=p_id and j.kind='evidence_ingestion'
    and j.state='leased' and j.lease_token=p_lease and j.lease_until>clock_timestamp() for update;
  if not found or not workspace_internal.async_actor_allowed_v1(job.workspace_id,job.requested_by,'admin') then
    raise exception 'Worker lease or authorization unavailable' using errcode='42501';
  end if;
  source:=job.input->'source'; kind:=source->>'sourceType'; job_id:=nullif(job.input->>'jobId','')::bigint;
  perform set_config('request.jwt.claim.sub',job.requested_by::text,true);
  perform set_config('request.jwt.claim.role','authenticated',true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',job.requested_by,'role','authenticated','is_anonymous',false)::text,true);
  perform set_config('request.headers',jsonb_build_object('x-workspace-id',job.workspace_id)::text,true);
  if kind='resume' then
    document_id:=(source->>'documentId')::uuid;
    if not exists(select 1 from workspace_internal.candidate_documents d where d.workspace_id=job.workspace_id
      and d.candidate_id=job.candidate_id and d.id=document_id and d.kind='resume' and d.revoked_at is null and d.storage_state='available') then
      raise exception 'Resume attachment was revoked' using errcode='P0002';
    end if;
    source_key:='document:'||document_id::text;
    ingested_result:=public.phase_e_ingest_resume_v1(job.candidate_id,job_id,'resume',source_key,source_key,p_revision,
      p_observed_at,p_fresh_until,p_chunks,p_model,document_id);
  elsif kind='source_code' then
    source_key:=lower(source->>'owner')||'/'||lower(source->>'repository')||'/'||(source->>'path')
      ||case when coalesce((source->>'firstLine')::integer,1)=1 then '' else ':'||(source->>'firstLine') end;
    ingested_result:=public.phase_e_ingest_indexed_v1(job.candidate_id,job_id,'source_code',source_key,p_source_ref,p_revision,
      p_observed_at,p_fresh_until,p_chunks,p_model);
  else raise exception 'Unsupported evidence source' using errcode='22023'; end if;
  update workspace_internal.async_jobs set state='succeeded',input=null,result=ingested_result,failure_code=null,
      lease_token=null,lease_until=null,updated_at=clock_timestamp() where id=job.id;
  return ingested_result;
end;
$$;

create or replace function public.fail_evidence_ingestion_v1(p_id uuid,p_lease uuid,p_failure text,p_retryable boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare job workspace_internal.async_jobs;
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'Worker access required' using errcode='42501'; end if;
  if p_failure not in ('source_unavailable','embedding_unavailable','invalid_source','document_revoked','temporary_database_error') then
    raise exception 'Invalid evidence failure code' using errcode='22023';
  end if;
  update workspace_internal.async_jobs j set
      state=case when p_failure='document_revoked' then 'cancelled' when p_retryable and j.attempt<3 then 'queued' else 'failed' end,
      failure_code=case when p_failure='document_revoked' then 'authorization_revoked'
        when p_retryable and j.attempt<3 then p_failure
        when not p_retryable then p_failure else 'retry_budget_exhausted' end,
      input=case when p_retryable and j.attempt<3 then j.input else null end,
      available_at=clock_timestamp()+make_interval(secs=>least(60,5*j.attempt)),lease_token=null,lease_until=null,updated_at=clock_timestamp()
    where j.id=p_id and j.kind='evidence_ingestion' and j.state='leased' and j.lease_token=p_lease and j.lease_until>clock_timestamp()
    returning * into job;
  if not found then raise exception 'Worker lease unavailable' using errcode='42501'; end if;
  return workspace_internal.async_job_status_json_v1(job);
end;
$$;

create or replace function public.load_document_cleanup_v1(p_id uuid,p_lease uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare job workspace_internal.async_jobs; doc workspace_internal.candidate_documents;
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'Worker access required' using errcode='42501'; end if;
  select j.* into job from workspace_internal.async_jobs j where j.id=p_id and j.kind='document_cleanup'
    and j.state='leased' and j.lease_token=p_lease and j.lease_until>clock_timestamp() for update;
  if not found then return null; end if;
  select d.* into doc from workspace_internal.candidate_documents d
    where d.id=(job.input->>'documentId')::uuid and d.workspace_id=job.workspace_id and d.candidate_id=job.candidate_id for share;
  if not found or doc.storage_state='deleted' then
    update workspace_internal.async_jobs set state='succeeded',input=null,result='{"deleted":true}'::jsonb,
      failure_code=null,lease_token=null,lease_until=null,updated_at=clock_timestamp() where id=job.id;
    return null;
  end if;
  if doc.revoked_at is null or doc.storage_state<>'cleanup_pending' then
    update workspace_internal.async_jobs set state='failed',input=null,failure_code='invalid_source',
      lease_token=null,lease_until=null,updated_at=clock_timestamp() where id=job.id;
    return null;
  end if;
  return jsonb_build_object('id',job.id,'documentId',doc.id,'storageKey',job.workspace_id::text||'/candidates/'||doc.candidate_id::text||'/'||doc.id::text);
end;
$$;

create or replace function public.complete_document_cleanup_v1(p_id uuid,p_lease uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare job workspace_internal.async_jobs; doc workspace_internal.candidate_documents;
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'Worker access required' using errcode='42501'; end if;
  select j.* into job from workspace_internal.async_jobs j where j.id=p_id and j.kind='document_cleanup'
    and j.state='leased' and j.lease_token=p_lease and j.lease_until>clock_timestamp() for update;
  if not found then raise exception 'Worker lease unavailable' using errcode='42501'; end if;
  update workspace_internal.candidate_documents set storage_state='deleted'
    where id=(job.input->>'documentId')::uuid and workspace_id=job.workspace_id and candidate_id=job.candidate_id
      and revoked_at is not null and storage_state='cleanup_pending' returning * into doc;
  if not found and not exists(select 1 from workspace_internal.candidate_documents d
      where d.id=(job.input->>'documentId')::uuid and d.workspace_id=job.workspace_id and d.candidate_id=job.candidate_id
        and d.storage_state='deleted') then
    raise exception 'Revoked document cleanup is unavailable' using errcode='P0002';
  end if;
  update workspace_internal.async_jobs set state='succeeded',input=null,result='{"deleted":true}'::jsonb,
      failure_code=null,lease_token=null,lease_until=null,updated_at=clock_timestamp() where id=job.id returning * into job;
  return workspace_internal.async_job_status_json_v1(job);
end;
$$;

create or replace function public.fail_document_cleanup_v1(p_id uuid,p_lease uuid,p_retryable boolean)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare job workspace_internal.async_jobs;
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then raise exception 'Worker access required' using errcode='42501'; end if;
  update workspace_internal.async_jobs j set
      state=case when p_retryable and j.attempt<3 then 'queued' else 'failed' end,
      failure_code=case when p_retryable and j.attempt<3 then 'temporary_database_error' else 'retry_budget_exhausted' end,
      input=case when p_retryable and j.attempt<3 then j.input else null end,
      available_at=clock_timestamp()+make_interval(secs=>least(60,5*j.attempt)),lease_token=null,lease_until=null,updated_at=clock_timestamp()
    where j.id=p_id and j.kind='document_cleanup' and j.state='leased' and j.lease_token=p_lease and j.lease_until>clock_timestamp()
    returning * into job;
  if not found then raise exception 'Worker lease unavailable' using errcode='42501'; end if;
  return workspace_internal.async_job_status_json_v1(job);
end;
$$;

revoke all on function workspace_internal.enqueue_evidence_ingestion_v1(uuid,bigint,bigint,jsonb),
  public.enqueue_evidence_ingestion_v1(uuid,bigint,bigint,jsonb), public.load_evidence_ingestion_v1(uuid,uuid),
  public.heartbeat_evidence_ingestion_v1(uuid,uuid), public.missing_evidence_job_embeddings_v1(uuid,uuid,jsonb),
  public.complete_evidence_ingestion_v1(uuid,uuid,text,text,timestamptz,timestamptz,jsonb,text),
  public.fail_evidence_ingestion_v1(uuid,uuid,text,boolean), public.load_document_cleanup_v1(uuid,uuid),
  public.complete_document_cleanup_v1(uuid,uuid), public.fail_document_cleanup_v1(uuid,uuid,boolean), public.claim_async_job_v1(text),
  public.get_async_job_v1(uuid), public.cancel_async_job_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function workspace_internal.enqueue_evidence_ingestion_v1(uuid,bigint,bigint,jsonb),
  public.enqueue_evidence_ingestion_v1(uuid,bigint,bigint,jsonb), public.get_async_job_v1(uuid),
  public.cancel_async_job_v1(uuid) to authenticated;
grant execute on function public.load_evidence_ingestion_v1(uuid,uuid), public.heartbeat_evidence_ingestion_v1(uuid,uuid),
  public.missing_evidence_job_embeddings_v1(uuid,uuid,jsonb),
  public.complete_evidence_ingestion_v1(uuid,uuid,text,text,timestamptz,timestamptz,jsonb,text),
  public.fail_evidence_ingestion_v1(uuid,uuid,text,boolean), public.load_document_cleanup_v1(uuid,uuid),
  public.complete_document_cleanup_v1(uuid,uuid), public.fail_document_cleanup_v1(uuid,uuid,boolean), public.claim_async_job_v1(text),
  public.complete_candidate_document_cleanup_v1(uuid) to service_role;

commit;
