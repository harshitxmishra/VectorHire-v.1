begin;

-- The existing tenant is the sole eligible destination for any legacy rows.
-- If historical ownership is ambiguous, abort the transaction.
do $$
declare
  table_name text;
  has_unscoped_rows boolean;
  legacy_workspace uuid;
  workspace_count integer;
begin
  select count(*), (array_agg(w.id))[1] into workspace_count, legacy_workspace
  from public.workspaces w
  where w.status = 'active' and exists (
    select 1 from public.workspace_memberships m
    where m.workspace_id = w.id and m.role = 'owner' and m.status = 'active'
  );

  foreach table_name in array array[
    'candidates', 'job_descriptions', 'interviews', 'job_match_results', 'dataset_uploads',
    'email_logs', 'candidate_timeline', 'offer_letters', 'sourced_prospects', 'candidature',
    'agent_evaluation_traces', 'workflow_audit_logs', 'ai_evaluation_cache', 'github_intelligence_cache'
  ]
  loop
    execute format('select exists (select 1 from public.%I where workspace_id is null)', table_name)
      into has_unscoped_rows;
    if has_unscoped_rows then
      if workspace_count <> 1 then
        raise exception 'Identify the owner of legacy % rows before enabling workspace isolation', table_name;
      end if;
      execute format('update public.%I set workspace_id = $1 where workspace_id is null', table_name)
        using legacy_workspace;
    end if;
    execute format('alter table public.%I alter column workspace_id set not null', table_name);
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
    execute format('grant select, insert, update, delete on table public.%I to service_role', table_name);
  end loop;
end;
$$;

-- Preserve existing delete behavior and PostgREST relationship names, while
-- requiring every parent and child to belong to the same workspace.
alter table public.candidates add unique (workspace_id, id);
alter table public.job_descriptions add unique (workspace_id, id);
alter table public.dataset_uploads add unique (workspace_id, id);

do $$
declare
  relation record;
  fk_name text;
begin
  for relation in select * from (values
    ('candidates', 'dataset_id', 'dataset_uploads', 'set null'),
    ('interviews', 'candidate_id', 'candidates', 'cascade'),
    ('job_match_results', 'candidate_id', 'candidates', 'cascade'),
    ('job_match_results', 'job_description_id', 'job_descriptions', 'cascade'),
    ('email_logs', 'candidate_id', 'candidates', 'set null'),
    ('candidate_timeline', 'candidate_id', 'candidates', 'cascade'),
    ('offer_letters', 'candidate_id', 'candidates', 'cascade'),
    ('sourced_prospects', 'candidate_id', 'candidates', 'set null'),
    ('sourced_prospects', 'job_description_id', 'job_descriptions', 'cascade'),
    ('agent_evaluation_traces', 'candidate_id', 'candidates', 'cascade'),
    ('agent_evaluation_traces', 'job_description_id', 'job_descriptions', 'set null'),
    ('workflow_audit_logs', 'candidate_id', 'candidates', 'cascade')
  ) as relationships(child, column_name, parent, delete_action)
  loop
    fk_name := relation.child || '_' || relation.column_name || '_fkey';
    execute format('alter table public.%I drop constraint if exists %I', relation.child, fk_name);
    execute format(
      'alter table public.%I add constraint %I foreign key (workspace_id, %I) references public.%I(workspace_id, id) on delete %s',
      relation.child, fk_name, relation.column_name, relation.parent,
      case relation.delete_action when 'set null' then format('set null (%I)', relation.column_name) else 'cascade' end
    );
  end loop;
end;
$$;

-- Align the deployed schema with fields used by current repositories.
alter table public.interviews add column if not exists calendar_event_id text;
alter table public.interviews add column if not exists meet_link text;
alter table public.candidate_timeline add column if not exists details text;
alter table public.candidate_timeline add column if not exists title text;
alter table public.candidate_timeline alter column title set default 'Recruiting activity';
alter table public.email_logs add column if not exists recipient text;
alter table public.email_logs add column if not exists recipient_email text;
alter table public.email_logs add column if not exists subject text;
alter table public.email_logs add column if not exists sent_at timestamptz;
update public.email_logs set recipient = recipient_email where recipient is null;
alter table public.email_logs alter column recipient_email drop not null;
alter table public.email_logs alter column subject drop not null;
alter table public.email_logs alter column candidate_id drop not null;
alter table public.email_logs drop constraint if exists email_logs_status_check;
alter table public.email_logs add constraint email_logs_status_check check (status in ('pending', 'sent', 'failed'));

create or replace function workspace_internal.provision_default_workspace(p_user_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_workspace uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('vectorhire:provision:' || p_user_id::text, 0));
  if not exists (
    select 1 from auth.users where id = p_user_id and not is_anonymous and email_confirmed_at is not null
  ) then
    raise exception 'A confirmed account is required';
  end if;
  if exists (select 1 from public.workspace_memberships where user_id = p_user_id) then
    return;
  end if;
  insert into public.workspaces (name) values (p_name) returning id into new_workspace;
  insert into public.workspace_memberships (workspace_id, user_id, role)
    values (new_workspace, p_user_id, 'owner');
end;
$$;

create or replace function public.provision_default_workspace(p_user_id uuid, p_name text)
returns void language sql security invoker set search_path = ''
as $$ select workspace_internal.provision_default_workspace(p_user_id, p_name) $$;

revoke execute on function workspace_internal.provision_default_workspace(uuid, text) from public, anon, authenticated;
grant execute on function workspace_internal.provision_default_workspace(uuid, text) to service_role;

create table if not exists workspace_internal.usage_quota (
  kind text not null,
  window_started timestamptz not null,
  scope text not null,
  used integer not null,
  primary key (kind, window_started, scope)
);
revoke all on workspace_internal.usage_quota from public, anon, authenticated;
alter table workspace_internal.usage_quota enable row level security;
grant usage on schema workspace_internal to service_role;
grant select, insert, update, delete on workspace_internal.usage_quota to service_role;

create or replace function public.consume_workspace_quota(p_workspace_id uuid, p_kind text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  bucket timestamptz := pg_catalog.date_trunc('hour', pg_catalog.now(), 'UTC');
  tenant_cap integer;
  global_cap integer;
begin
  if p_workspace_id is null or p_kind is null or p_kind not in ('ai', 'email') then
    raise exception 'Invalid workspace quota request';
  end if;
  tenant_cap := case p_kind when 'ai' then 60 else 10 end;
  global_cap := case p_kind when 'ai' then 600 else 100 end;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('vectorhire:quota:' || p_kind, 0));
  delete from workspace_internal.usage_quota where kind = p_kind and window_started < bucket - interval '24 hours';
  if exists (
    select 1 from workspace_internal.usage_quota
    where kind = p_kind and window_started = bucket
      and ((scope = 'global' and used >= global_cap) or (scope = p_workspace_id::text and used >= tenant_cap))
  ) then
    return false;
  end if;
  insert into workspace_internal.usage_quota as q (kind, window_started, scope, used)
  values (p_kind, bucket, 'global', 1), (p_kind, bucket, p_workspace_id::text, 1)
  on conflict (kind, window_started, scope) do update set used = q.used + 1;
  return true;
end;
$$;

create or replace function public.vectorhire_database_health()
returns boolean language sql security invoker set search_path = ''
as $$ select true $$;

create or replace function public.find_offer_by_token(p_token text, p_candidate_id bigint, p_offer_id bigint)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'created_at', o.created_at, 'workspace_id', o.workspace_id, 'candidate_id', o.candidate_id,
    'token', o.token, 'role_title', o.role_title, 'annual_salary', o.annual_salary, 'currency', o.currency,
    'start_date', o.start_date, 'expiration_date', o.expiration_date, 'status', o.status,
    'workspace_name', w.name, 'candidates', jsonb_build_object('full_name', c.full_name)
  )
  from public.offer_letters o
  join public.candidates c on c.workspace_id = o.workspace_id and c.id = o.candidate_id
  join public.workspaces w on w.id = o.workspace_id and w.status = 'active'
  where o.token = p_token and o.candidate_id = p_candidate_id and (p_offer_id is null or o.id = p_offer_id);
$$;

alter table public.offer_letters add column if not exists issuance_key text;
alter table public.offer_letters add column if not exists delivery_state text;
alter table public.offer_letters add column if not exists delivery_message_id text;
alter table public.offer_letters add column if not exists delivery_attempted_at timestamptz;
create unique index if not exists offer_letters_workspace_issuance_key on public.offer_letters(workspace_id, issuance_key);

revoke execute on function public.provision_default_workspace(uuid, text),
  public.consume_workspace_quota(uuid, text), public.vectorhire_database_health(),
  public.find_offer_by_token(text, bigint, bigint) from public, anon, authenticated;
grant execute on function public.provision_default_workspace(uuid, text),
  public.consume_workspace_quota(uuid, text), public.vectorhire_database_health(),
  public.find_offer_by_token(text, bigint, bigint) to service_role;

revoke execute on function public.import_dataset_atomic(text, text, text, jsonb)
  from public, anon, authenticated, service_role;
revoke execute on function public.match_candidates_to_job(vector, double precision, integer)
  from public, anon, authenticated, service_role;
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

