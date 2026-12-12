begin;

-- 1. Add workspace_id column to all recruiting & intelligence tables
alter table public.candidates add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.job_descriptions add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.interviews add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.job_match_results add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.dataset_uploads add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.email_logs add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.candidate_timeline add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.offer_letters add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.sourced_prospects add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.candidature add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.agent_evaluation_traces add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.workflow_audit_logs add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.ai_evaluation_cache add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;
alter table public.github_intelligence_cache add column if not exists workspace_id uuid references public.workspaces(id) on delete cascade;

-- 2. Backfill only when there is a single workspace with an active owner
do $$
declare
  v_default_ws uuid;
begin
  select (array_agg(w.id))[1] into v_default_ws
  from public.workspaces w
  where w.status = 'active' and exists (
    select 1 from public.workspace_memberships m
    where m.workspace_id = w.id and m.role = 'owner' and m.status = 'active'
  )
  having count(*) = 1;

  if v_default_ws is not null then
    update public.candidates set workspace_id = v_default_ws where workspace_id is null;
    update public.job_descriptions set workspace_id = v_default_ws where workspace_id is null;
    update public.interviews set workspace_id = v_default_ws where workspace_id is null;
    update public.job_match_results set workspace_id = v_default_ws where workspace_id is null;
    update public.dataset_uploads set workspace_id = v_default_ws where workspace_id is null;
    update public.email_logs set workspace_id = v_default_ws where workspace_id is null;
    update public.candidate_timeline set workspace_id = v_default_ws where workspace_id is null;
    update public.offer_letters set workspace_id = v_default_ws where workspace_id is null;
    update public.sourced_prospects set workspace_id = v_default_ws where workspace_id is null;
    update public.candidature set workspace_id = v_default_ws where workspace_id is null;
    update public.agent_evaluation_traces set workspace_id = v_default_ws where workspace_id is null;
    update public.workflow_audit_logs set workspace_id = v_default_ws where workspace_id is null;
    update public.ai_evaluation_cache set workspace_id = v_default_ws where workspace_id is null;
    update public.github_intelligence_cache set workspace_id = v_default_ws where workspace_id is null;
  end if;
end $$;

-- 3. Scope unique constraints per workspace so tenants never collide on email or cache hashes
alter table public.candidates drop constraint if exists candidates_email_key;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'candidates_workspace_email_key') then
    alter table public.candidates add constraint candidates_workspace_email_key unique (workspace_id, email);
  end if;
end $$;

alter table public.ai_evaluation_cache drop constraint if exists ai_evaluation_cache_content_hash_key;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ai_evaluation_cache_workspace_hash_key') then
    alter table public.ai_evaluation_cache add constraint ai_evaluation_cache_workspace_hash_key unique (workspace_id, content_hash);
  end if;
end $$;

alter table public.github_intelligence_cache drop constraint if exists github_intelligence_cache_profile_hash_key;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'github_intelligence_cache_workspace_hash_key') then
    alter table public.github_intelligence_cache add constraint github_intelligence_cache_workspace_hash_key unique (workspace_id, profile_hash);
  end if;
end $$;

-- 4. Workspace indexes for fast tenant-scoped queries
create index if not exists idx_candidates_workspace_id on public.candidates (workspace_id);
create index if not exists idx_job_descriptions_workspace_id on public.job_descriptions (workspace_id);
create index if not exists idx_interviews_workspace_id on public.interviews (workspace_id);
create index if not exists idx_job_match_results_workspace_id on public.job_match_results (workspace_id);
create index if not exists idx_dataset_uploads_workspace_id on public.dataset_uploads (workspace_id);
create index if not exists idx_email_logs_workspace_id on public.email_logs (workspace_id);
create index if not exists idx_candidate_timeline_workspace_id on public.candidate_timeline (workspace_id);
create index if not exists idx_offer_letters_workspace_id on public.offer_letters (workspace_id);
create index if not exists idx_sourced_prospects_workspace_id on public.sourced_prospects (workspace_id);
create index if not exists idx_candidature_workspace_id on public.candidature (workspace_id);
create index if not exists idx_agent_evaluation_traces_workspace_id on public.agent_evaluation_traces (workspace_id);
create index if not exists idx_workflow_audit_logs_workspace_id on public.workflow_audit_logs (workspace_id);
create index if not exists idx_ai_evaluation_cache_workspace_id on public.ai_evaluation_cache (workspace_id);
create index if not exists idx_github_intelligence_cache_workspace_id on public.github_intelligence_cache (workspace_id);

-- 5. Update atomic dataset import RPC to scope replace/insert to p_workspace_id
create or replace function public.import_dataset_atomic(
  p_dataset_name text,
  p_uploaded_by text,
  p_mode text,
  p_candidates jsonb,
  p_workspace_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_dataset_id bigint;
  v_inserted_count integer := 0;
  v_candidate record;
  v_candidate_id bigint;
  v_workspace_id uuid;
begin
  v_workspace_id := p_workspace_id;
  if v_workspace_id is null then
    raise exception 'Workspace ID is required for dataset import';
  end if;

  if p_mode is null or p_mode not in ('replace', 'append') then
    raise exception 'Invalid mode: %. Must be replace or append', p_mode;
  end if;

  if p_candidates is null or jsonb_typeof(p_candidates) != 'array' or jsonb_array_length(p_candidates) = 0 then
    raise exception 'Candidates list cannot be empty';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('vectorhire:import:' || v_workspace_id::text, 0));
  if p_mode = 'replace' then
    delete from public.candidates where workspace_id = v_workspace_id;
  end if;

  insert into public.dataset_uploads (
    dataset_name,
    uploaded_by,
    mode,
    total_candidates,
    workspace_id
  ) values (
    p_dataset_name,
    p_uploaded_by,
    p_mode,
    jsonb_array_length(p_candidates),
    v_workspace_id
  )
  returning id into v_dataset_id;

  for v_candidate in select * from jsonb_to_recordset(p_candidates) as x(
    full_name text,
    email text,
    college text,
    cgpa numeric,
    github text,
    status text,
    ai_score numeric,
    branch text,
    best_ai_project text,
    research_work text,
    resume_url text,
    resume_text text,
    parsing_status text,
    test_la numeric,
    test_code numeric
  )
  loop
    insert into public.candidates (
      full_name,
      email,
      college,
      cgpa,
      github,
      status,
      ai_score,
      branch,
      best_ai_project,
      research_work,
      resume_url,
      resume_text,
      parsing_status,
      test_la,
      test_code,
      dataset_id,
      workspace_id
    ) values (
      v_candidate.full_name,
      v_candidate.email,
      coalesce(v_candidate.college, 'Unknown'),
      coalesce(v_candidate.cgpa, 0),
      v_candidate.github,
      coalesce(v_candidate.status, 'Applied'),
      coalesce(v_candidate.ai_score, 0),
      v_candidate.branch,
      v_candidate.best_ai_project,
      v_candidate.research_work,
      v_candidate.resume_url,
      v_candidate.resume_text,
      coalesce(v_candidate.parsing_status, 'not_applicable'),
      v_candidate.test_la,
      v_candidate.test_code,
      v_dataset_id,
      v_workspace_id
    )
    returning id into v_candidate_id;

    insert into public.candidate_timeline (
      candidate_id,
      event_type,
      details,
      workspace_id
    ) values (
      v_candidate_id,
      'applied',
      'Imported into dataset',
      v_workspace_id
    );

    v_inserted_count := v_inserted_count + 1;
  end loop;

  return jsonb_build_object(
    'dataset_id', v_dataset_id,
    'dataset_name', p_dataset_name,
    'mode', p_mode,
    'total_candidates', v_inserted_count,
    'workspace_id', v_workspace_id,
    'success', true
  );
end;
$$;

revoke execute on function public.import_dataset_atomic(text, text, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.import_dataset_atomic(text, text, text, jsonb, uuid) to service_role;

-- 6. Update pgvector candidate match RPC to filter by workspace_id
create or replace function public.match_candidates_to_job(
  query_embedding vector(768),
  match_threshold float DEFAULT 0.5,
  match_count int DEFAULT 10,
  p_workspace_id uuid DEFAULT null
)
returns table (
  candidate_id bigint,
  full_name text,
  email text,
  similarity float
)
language plpgsql
set search_path = public, extensions
as $$
begin
  return query
  select
    c.id as candidate_id,
    c.full_name,
    c.email,
    1 - (c.resume_embedding <=> query_embedding) as similarity
  from public.candidates c
  where c.resume_embedding is not null
    and c.workspace_id = p_workspace_id
    and 1 - (c.resume_embedding <=> query_embedding) > match_threshold
  order by c.resume_embedding <=> query_embedding
  limit match_count;
end;
$$;

revoke execute on function public.match_candidates_to_job(vector(768), float, int, uuid) from public, anon, authenticated;
grant execute on function public.match_candidates_to_job(vector(768), float, int, uuid) to service_role;

commit;
