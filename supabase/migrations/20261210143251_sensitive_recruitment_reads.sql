begin;

-- T3 uses the same archive markers. Sensitive reads must honor them
-- even when this migration runs before the corresponding mutations.
alter table public.candidates add column if not exists archived_at timestamptz;
alter table public.dataset_uploads add column if not exists archived_at timestamptz;

-- Sensitive access audits retain identifiers and event counts, without copying
-- candidate values, credentials, object keys or recipient capability tokens.
create table if not exists workspace_internal.sensitive_read_audit (
  id bigint generated always as identity primary key,
  workspace_id uuid not null,
  actor_id uuid,
  operation text not null check (operation in ('candidate_export', 'document_link_authorized', 'offer_read')),
  resource_id text,
  result_count integer not null check (result_count >= 0),
  created_at timestamptz not null default statement_timestamp(),
  check ((operation = 'offer_read') = (actor_id is null))
);
alter table workspace_internal.sensitive_read_audit enable row level security;
revoke all on table workspace_internal.sensitive_read_audit from public, anon, authenticated, service_role;

-- Only a verified ingestion or operator workflow may register a private object.
-- Legacy resume URLs are preserved in their existing records and are never adopted.
create table if not exists workspace_internal.candidate_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  candidate_id bigint not null,
  kind text not null check (kind in ('resume', 'supporting_document')),
  created_at timestamptz not null default statement_timestamp(),
  revoked_at timestamptz,
  foreign key (workspace_id, candidate_id) references public.candidates (workspace_id, id) on delete restrict
);
create index if not exists candidate_documents_workspace_candidate_idx
  on workspace_internal.candidate_documents (workspace_id, candidate_id, created_at desc, id);
alter table workspace_internal.candidate_documents enable row level security;
revoke all on table workspace_internal.candidate_documents from public, anon, authenticated, service_role;

-- A private, deliberately scoped capability is needed to keep audit writes
-- inseparable from the sensitive reads. Public RPCs are invoker wrappers.
create or replace function workspace_internal.t2c_member_workspace()
returns table (workspace_id uuid, member_role text)
language sql stable security invoker set search_path = pg_catalog
as $$
  select m.workspace_id, m.role::text
  from public.workspace_memberships m
  where m.workspace_id = workspace_internal.selected_read_workspace()
    and m.user_id = auth.uid() and m.status = 'active'
    and auth.jwt()->>'is_anonymous' is distinct from 'true'
$$;

create or replace function workspace_internal.t2c_dataset_page(p_before bigint, p_limit integer)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog
as $$
declare
  selected_workspace uuid;
  result jsonb;
begin
  select workspace_id into selected_workspace from workspace_internal.t2c_member_workspace();
  if selected_workspace is null then raise exception 'Active workspace required' using errcode = '42501'; end if;
  if p_before <= 0 or p_limit is null or p_limit not between 1 and 50 then
    raise exception 'Invalid dataset page' using errcode = '22023';
  end if;
  with page as (
    select d.id, d.created_at, d.dataset_name, d.mode, d.total_candidates, d.archived_at
    from public.dataset_uploads d
    where d.workspace_id = selected_workspace and (p_before is null or d.id < p_before)
    order by d.id desc limit p_limit + 1
  ), visible as (
    select * from page order by id desc limit p_limit
  )
  select jsonb_build_object(
    'rows', coalesce(jsonb_agg(to_jsonb(visible) order by id desc), '[]'::jsonb),
    'nextBefore', case when (select count(*) from page) > p_limit then min(visible.id) end
  ) into result from visible;
  return result;
end;
$$;

create or replace function workspace_internal.t2c_export_candidates(p_after bigint, p_limit integer)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  selected_workspace uuid;
  assigned_role text;
  result jsonb;
begin
  select workspace_id, member_role into selected_workspace, assigned_role from workspace_internal.t2c_member_workspace();
  if selected_workspace is null or assigned_role not in ('owner', 'admin') then
    raise exception 'Workspace export permission required' using errcode = '42501';
  end if;
  if p_after is null or p_after < 0 or p_limit is null or p_limit not between 1 and 500 then
    raise exception 'Invalid export page' using errcode = '22023';
  end if;
  with page as (
    select c.id, c.full_name, c.email, c.college, c.branch, c.status as recorded_pipeline_stage,
           c.validated_evaluation_score as validated_ai_score
    from public.candidates c where c.workspace_id = selected_workspace and c.archived_at is null and c.id > p_after
    order by c.id limit p_limit + 1
  ), visible as (
    select * from page order by id limit p_limit
  )
  select jsonb_build_object(
    'rows', coalesce(jsonb_agg(to_jsonb(visible) order by id), '[]'::jsonb),
    'nextAfter', case when (select count(*) from page) > p_limit then max(visible.id) end
  ) into result from visible;
  if octet_length(result::text) > 2000000 then raise exception 'Export batch too large' using errcode = '54000'; end if;
  insert into workspace_internal.sensitive_read_audit (workspace_id, actor_id, operation, result_count)
  values (selected_workspace, auth.uid(), 'candidate_export', jsonb_array_length(result->'rows'));
  return result;
end;
$$;

create or replace function workspace_internal.t2c_candidate_documents(p_candidate bigint, p_before uuid)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog
as $$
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
      where workspace_id = selected_workspace and candidate_id = p_candidate and id = p_before;
    if boundary_created_at is null then raise exception 'Document page not found' using errcode = 'P0002'; end if;
  end if;
  with page as (
    select id, kind, created_at from workspace_internal.candidate_documents
    where workspace_id = selected_workspace and candidate_id = p_candidate and revoked_at is null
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
returns boolean language plpgsql security definer set search_path = pg_catalog
as $$
declare
  selected_workspace uuid;
  assigned_role text;
begin
  select workspace_id, member_role into selected_workspace, assigned_role from workspace_internal.t2c_member_workspace();
  if selected_workspace is null or assigned_role not in ('owner', 'admin', 'recruiter') then
    raise exception 'Workspace document permission required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from workspace_internal.candidate_documents d
    join public.candidates c on c.workspace_id = d.workspace_id and c.id = d.candidate_id
    where d.workspace_id = selected_workspace and d.candidate_id = p_candidate and d.id = p_document
      and d.revoked_at is null and c.archived_at is null
  ) then raise exception 'Document not found' using errcode = 'P0002'; end if;
  insert into workspace_internal.sensitive_read_audit (workspace_id, actor_id, operation, resource_id, result_count)
  values (selected_workspace, auth.uid(), 'document_link_authorized', p_document::text, 1);
  return true;
end;
$$;

create or replace function workspace_internal.t2c_read_offer_capability(p_candidate bigint, p_offer bigint, p_digest text)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  selected_workspace uuid;
  selected_offer bigint;
  result jsonb;
begin
  if p_candidate is null or p_candidate <= 0 or p_offer <= 0 or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid offer capability' using errcode = '22023';
  end if;
  select o.workspace_id, o.id, jsonb_build_object(
    'candidateName', c.full_name, 'roleTitle', o.role_title, 'annualSalary', o.annual_salary,
    'currency', o.currency, 'startDate', o.start_date, 'expirationDate', o.expiration_date, 'status', o.status
  ) into selected_workspace, selected_offer, result
  from public.offer_letters o
  join public.candidates c on c.id = o.candidate_id and c.workspace_id = o.workspace_id
  join public.workspaces w on w.id = o.workspace_id and w.status = 'active'
  where o.candidate_id = p_candidate and c.archived_at is null and (p_offer is null or o.id = p_offer)
    and encode(sha256(convert_to(o.token, 'UTF8')), 'hex') = p_digest
    and o.status in ('sent', 'accepted', 'declined') and o.expiration_date > statement_timestamp();
  if result is null then raise exception 'Offer not found' using errcode = 'P0002'; end if;
  insert into workspace_internal.sensitive_read_audit (workspace_id, operation, resource_id, result_count)
  values (selected_workspace, 'offer_read', selected_offer::text, 1);
  return result;
end;
$$;

create or replace function public.t2c_dataset_page_v1(p_before bigint default null, p_limit integer default 20)
returns jsonb language sql stable security invoker set search_path = pg_catalog
as $$ select workspace_internal.t2c_dataset_page(p_before, p_limit) $$;

create or replace function public.t2c_export_candidates_v1(p_after bigint default 0, p_limit integer default 500)
returns jsonb language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.t2c_export_candidates(p_after, p_limit) $$;

create or replace function public.t2c_candidate_documents_v1(p_candidate bigint, p_before uuid default null)
returns jsonb language sql stable security invoker set search_path = pg_catalog
as $$ select workspace_internal.t2c_candidate_documents(p_candidate, p_before) $$;

create or replace function public.t2c_authorize_document_link_v1(p_candidate bigint, p_document uuid)
returns boolean language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.t2c_authorize_document_link(p_candidate, p_document) $$;

create or replace function public.t2c_read_offer_capability_v1(p_candidate bigint, p_offer bigint, p_digest text)
returns jsonb language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.t2c_read_offer_capability(p_candidate, p_offer, p_digest) $$;

revoke all on function workspace_internal.t2c_member_workspace() from public, anon, authenticated, service_role;
revoke all on function workspace_internal.t2c_dataset_page(bigint, integer),
  workspace_internal.t2c_export_candidates(bigint, integer),
  workspace_internal.t2c_candidate_documents(bigint, uuid), workspace_internal.t2c_authorize_document_link(bigint, uuid),
  workspace_internal.t2c_read_offer_capability(bigint, bigint, text),
  public.t2c_dataset_page_v1(bigint, integer), public.t2c_export_candidates_v1(bigint, integer),
  public.t2c_candidate_documents_v1(bigint, uuid), public.t2c_authorize_document_link_v1(bigint, uuid),
  public.t2c_read_offer_capability_v1(bigint, bigint, text)
from public, anon, authenticated, service_role;

grant execute on function workspace_internal.t2c_dataset_page(bigint, integer),
  workspace_internal.t2c_export_candidates(bigint, integer),
  workspace_internal.t2c_candidate_documents(bigint, uuid), workspace_internal.t2c_authorize_document_link(bigint, uuid),
  public.t2c_dataset_page_v1(bigint, integer), public.t2c_export_candidates_v1(bigint, integer),
  public.t2c_candidate_documents_v1(bigint, uuid), public.t2c_authorize_document_link_v1(bigint, uuid)
to authenticated;

grant usage on schema workspace_internal to service_role;
grant execute on function workspace_internal.t2c_read_offer_capability(bigint, bigint, text),
  public.t2c_read_offer_capability_v1(bigint, bigint, text)
to service_role;

commit;
