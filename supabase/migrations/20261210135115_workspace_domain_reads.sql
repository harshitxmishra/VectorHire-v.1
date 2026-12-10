begin;

-- T1c validated the composite workspace/candidate references. A visible child
-- has a candidate in the same workspace, and null workspace rows stay quarantined.
do $$
declare
  resource text;
begin
  foreach resource in array array['interviews', 'candidate_timeline'] loop
    if not exists (
      select 1 from pg_constraint
      where conrelid = format('public.%I', resource)::regclass
        and conname = resource || '_ws_candidate_id_fk' and contype = 'f' and convalidated
    ) then
      raise exception 'Missing validated workspace parent constraint for %', resource;
    end if;
    execute format('alter table public.%I enable row level security', resource);
    execute format('drop policy if exists ownership_migration_hold on public.%I', resource);
    execute format('drop policy if exists t2b_read_boundary on public.%I', resource);
    execute format('drop policy if exists t2b_member_read on public.%I', resource);
    execute format('drop policy if exists t2b_hold_insert on public.%I', resource);
    execute format('drop policy if exists t2b_hold_update on public.%I', resource);
    execute format('drop policy if exists t2b_hold_delete on public.%I', resource);
    execute format('create policy t2b_read_boundary on public.%I as restrictive for select to anon, authenticated
      using (workspace_id is not null and workspace_id = (select workspace_internal.selected_read_workspace()))', resource);
    execute format('create policy t2b_member_read on public.%I for select to authenticated using (true)', resource);
    execute format('create policy t2b_hold_insert on public.%I as restrictive for insert to anon, authenticated with check (false)', resource);
    execute format('create policy t2b_hold_update on public.%I as restrictive for update to anon, authenticated using (false) with check (false)', resource);
    execute format('create policy t2b_hold_delete on public.%I as restrictive for delete to anon, authenticated using (false)', resource);
  end loop;
end;
$$;

grant select (requirements) on public.job_descriptions to authenticated;
grant select (id, workspace_id, candidate_id, scheduled_date, duration_minutes, status)
  on public.interviews to authenticated;
grant select (id, workspace_id, candidate_id, created_at, event_type)
  on public.candidate_timeline to authenticated;

create or replace function public.recruitment_overview_v1()
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog
as $$
declare
  workspace uuid := workspace_internal.selected_read_workspace();
  result jsonb;
begin
  if workspace is null then raise exception 'Active workspace required' using errcode = '42501'; end if;

  with counts as (
    select count(*) as total, count(*) filter (where lower(status) = 'hired') as hired,
      count(*) filter (where lower(status) = 'shortlisted') as shortlisted,
      count(*) filter (where lower(status) in ('applied', 'pending', 'reviewing')) as pending,
      count(*) filter (where lower(status) in ('interview scheduled', 'interview eligible')) as interview_stage,
      count(*) filter (where lower(status) = 'assessment sent') as assessment_stage,
      count(*) filter (where lower(status) = 'assessment completed') as assessment_completed_stage,
      count(*) filter (where lower(status) = 'offer extended') as offer_stage,
      count(validated_evaluation_score) as validated,
      round(avg(validated_evaluation_score), 1) as average_score,
      round(avg(cgpa) filter (where cgpa > 0 and cgpa <= 10), 2) as average_cgpa,
      count(*) filter (where validated_evaluation_score >= 70) as score_at_least_70,
      count(*) filter (where validated_evaluation_score >= 80) as score_at_least_80,
      count(*) filter (where validated_evaluation_score >= 90) as score_90,
      count(*) filter (where validated_evaluation_score between 80 and 89) as score_80,
      count(*) filter (where validated_evaluation_score between 70 and 79) as score_70,
      count(*) filter (where validated_evaluation_score < 70) as score_below_70
    from public.candidates where workspace_id = workspace
  ), college_counts as (
    select coalesce(nullif(btrim(college), ''), 'Unspecified') as college,
      count(*) as total,
      count(*) filter (where lower(status) = 'shortlisted') as shortlisted
    from public.candidates where workspace_id = workspace
    group by 1 order by total desc, college asc limit 12
  ), interview_counts as (
    select count(*) as total,
      count(*) filter (where status = 'scheduled' and scheduled_date >= statement_timestamp()) as upcoming,
      count(*) filter (where status = 'scheduled' and scheduled_date >= statement_timestamp()
        and scheduled_date < statement_timestamp() + interval '168 hours') as next_seven_days
    from public.interviews where workspace_id = workspace
  )
  select jsonb_build_object(
    'candidates', to_jsonb(counts), 'interviews', to_jsonb(interview_counts),
    'jobs', (select count(*) from public.job_descriptions where workspace_id = workspace),
    'colleges', (select coalesce(jsonb_agg(to_jsonb(college_counts) order by total desc, college asc), '[]'::jsonb) from college_counts)
  ) into result from counts cross join interview_counts;

  return result;
end;
$$;

revoke all on function public.recruitment_overview_v1() from public, anon, authenticated, service_role;
grant execute on function public.recruitment_overview_v1() to authenticated;

create or replace function public.recruitment_page_v1(
  p_resource text, p_page integer default 1, p_limit integer default 20,
  p_search text default null, p_status text default null, p_candidate bigint default null
)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog
as $$
declare
  workspace uuid := workspace_internal.selected_read_workspace();
  projection text;
  relation text;
  restriction text;
  date_column text;
  result jsonb;
begin
  if workspace is null then raise exception 'Active workspace required' using errcode = '42501'; end if;
  if p_page is null or p_page not between 1 and 1000 or p_limit is null or p_limit not between 1 and 100
    or length(p_search) > 120 or p_status not in ('scheduled', 'completed', 'cancelled') or p_candidate < 1
    or (p_resource <> 'jobs' and p_search is not null)
    or (p_resource <> 'interviews' and p_status is not null)
    or (p_resource = 'jobs' and p_candidate is not null) then
    raise exception 'Invalid recruitment read parameters' using errcode = '22023';
  end if;
  case p_resource
    when 'jobs' then
      relation := 'job_descriptions'; projection := 'id, title, created_at'; date_column := 'created_at';
      restriction := '($2::text is null or strpos(lower(title), lower($2)) > 0)';
    when 'interviews' then
      relation := 'interviews'; projection := 'id, candidate_id, scheduled_date, duration_minutes, status'; date_column := 'scheduled_date';
      restriction := '($3::text is null or status = $3) and ($4::bigint is null or candidate_id = $4)';
    when 'timeline' then
      relation := 'candidate_timeline'; projection := 'id, candidate_id, created_at, event_type'; date_column := 'created_at';
      restriction := '($4::bigint is null or candidate_id = $4)';
    else raise exception 'Invalid recruitment resource' using errcode = '22023';
  end case;
  if p_candidate is not null and not exists (
    select 1 from public.candidates where workspace_id = workspace and id = p_candidate
  ) then raise exception 'Candidate not found' using errcode = 'P0002'; end if;

  -- All SQL fragments are fixed per resource. User inputs are bound parameters.
  execute format($page$
    with filtered as not materialized (
      select %1$s from public.%2$I where workspace_id = $1 and %3$s
    ), page_rows as (
      select * from filtered order by %4$I desc, id asc limit $5 offset $6
    )
    select jsonb_build_object(
      'total', (select count(*) from filtered),
      'rows', (select coalesce(jsonb_agg(to_jsonb(page_rows) order by %4$I desc, id asc), '[]'::jsonb) from page_rows)
    )
  $page$, projection, relation, restriction, date_column)
  into result using workspace, nullif(btrim(p_search), ''), p_status, p_candidate, p_limit, (p_page - 1) * p_limit;
  return result;
end;
$$;

revoke all on function public.recruitment_page_v1(text,integer,integer,text,text,bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.recruitment_page_v1(text,integer,integer,text,text,bigint)
  to authenticated;

commit;
