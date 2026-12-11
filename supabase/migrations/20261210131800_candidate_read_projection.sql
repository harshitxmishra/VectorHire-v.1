begin;

-- Matches the Phase I v2 integrity gate. Keep this evaluator version frozen.
create or replace function workspace_internal.evaluation_text(value jsonb)
returns boolean language sql immutable security invoker set search_path = pg_catalog
as $$
  select coalesce(jsonb_typeof(value) = 'string' and
    btrim(value #>> '{}', U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '', false)
$$;

create or replace function workspace_internal.evaluation_text_list(value jsonb)
returns boolean language sql immutable security invoker set search_path = pg_catalog
as $$
  select case when jsonb_typeof(value) = 'array' then not exists (
    select from jsonb_array_elements(value) as item where not workspace_internal.evaluation_text(item)
  ) else false end
$$;

create or replace function workspace_internal.validated_candidate_score_v2(evaluation jsonb)
returns smallint language plpgsql immutable security invoker set search_path = pg_catalog
as $$
declare
  score numeric;
  verdict text;
  turn jsonb;
  claim jsonb;
  stage text;
  stage_index integer := 0;
  has_support boolean := false;
begin
  if jsonb_typeof(evaluation) is distinct from 'object'
    or evaluation->'evaluationVersion' is distinct from '2'::jsonb
    or jsonb_typeof(evaluation->'score') is distinct from 'number' then return null;
  end if;
  score := (evaluation->>'score')::numeric;
  if score < 0 or score > 100 or trunc(score) <> score
    or evaluation->'calibrated_score' is distinct from evaluation->'score'
    or (evaluation ? 'overall_score' and evaluation->'overall_score' is distinct from evaluation->'score') then return null;
  end if;

  verdict := case when score >= 85 then 'STRONG_HIRE' when score >= 70 then 'LEAN_HIRE'
    when score >= 55 then 'LEAN_NO_HIRE' else 'NO_HIRE' end;
  if evaluation->>'verdict' is distinct from verdict
    or not workspace_internal.evaluation_text(evaluation->'summary')
    or not workspace_internal.evaluation_text(evaluation->'recommendation')
    or not workspace_internal.evaluation_text_list(evaluation->'strengths')
    or not workspace_internal.evaluation_text_list(evaluation->'weaknesses')
    or not workspace_internal.evaluation_text_list(evaluation->'interviewQuestions')
    or jsonb_typeof(evaluation->'debate_transcript') is distinct from 'array'
    or jsonb_typeof(evaluation->'claim_verification_matrix') is distinct from 'array' then return null;
  end if;
  if jsonb_array_length(evaluation->'debate_transcript') <> 3
    or jsonb_array_length(evaluation->'claim_verification_matrix') = 0 then return null;
  end if;

  foreach stage in array array['ADVOCATE', 'SKEPTIC', 'HIRING_MANAGER'] loop
    turn := evaluation->'debate_transcript'->stage_index;
    if turn->>'agent' is distinct from stage
      or not workspace_internal.evaluation_text(turn->'claim')
      or not workspace_internal.evaluation_text_list(turn->'evidence_citations') then return null;
    end if;
    if jsonb_array_length(turn->'evidence_citations') = 0 then return null; end if;
    stage_index := stage_index + 1;
  end loop;
  for claim in select value from jsonb_array_elements(evaluation->'claim_verification_matrix') loop
    if coalesce(claim->>'status', '') not in ('VERIFIED_IN_CODE', 'RESUME_ONLY', 'CONTRADICTED', 'MISSING')
      or not workspace_internal.evaluation_text(claim->'skill')
      or not workspace_internal.evaluation_text(claim->'citation') then return null;
    end if;
    has_support := has_support or claim->>'status' in ('VERIFIED_IN_CODE', 'RESUME_ONLY');
  end loop;
  if verdict in ('STRONG_HIRE', 'LEAN_HIRE') and not has_support then return null; end if;
  return score::smallint;
end;
$$;

revoke all on function workspace_internal.evaluation_text(jsonb), workspace_internal.evaluation_text_list(jsonb),
  workspace_internal.validated_candidate_score_v2(jsonb) from public, anon, authenticated, service_role;
-- Existing server-side candidate writers need the private score validator for the trigger.
grant usage on schema workspace_internal to service_role;
grant execute on function workspace_internal.evaluation_text(jsonb), workspace_internal.evaluation_text_list(jsonb),
  workspace_internal.validated_candidate_score_v2(jsonb) to service_role;

alter table public.candidates add column if not exists validated_evaluation_score smallint;

create or replace function workspace_internal.set_validated_candidate_score()
returns trigger language plpgsql security invoker set search_path = pg_catalog
as $$
begin
  new.validated_evaluation_score := workspace_internal.validated_candidate_score_v2(new.ai_evaluation);
  return new;
end;
$$;

revoke all on function workspace_internal.set_validated_candidate_score() from public, anon, authenticated, service_role;
drop trigger if exists candidate_validate_score on public.candidates;
create trigger candidate_validate_score before insert or update of ai_evaluation, validated_evaluation_score
  on public.candidates for each row execute function workspace_internal.set_validated_candidate_score();

-- Update the derived field only. The ownership trigger never runs on this update.
update public.candidates
set validated_evaluation_score = workspace_internal.validated_candidate_score_v2(ai_evaluation)
where validated_evaluation_score is distinct from workspace_internal.validated_candidate_score_v2(ai_evaluation);

-- Scope remains enforced by T1c RLS for both RPC and direct table reads.
grant select (full_name, email, college, branch, test_code, test_la, cgpa, github, parsing_status, validated_evaluation_score)
  on public.candidates to authenticated;

create or replace function public.candidate_directory_v1(
  p_search text default null, p_status text default null, p_college text default null,
  p_min_score integer default null, p_max_score integer default null,
  p_sort text default 'created_at', p_direction text default 'desc',
  p_page integer default 1, p_limit integer default 20
)
returns jsonb language plpgsql stable security invoker set search_path = pg_catalog
as $$
declare
  workspace uuid := workspace_internal.selected_read_workspace();
  sort_column text;
  ordering text;
  result jsonb;
begin
  if workspace is null then raise exception 'Active workspace required' using errcode = '42501'; end if;
  if p_page is null or p_page not between 1 and 1000 or p_limit is null or p_limit not between 1 and 100
    or coalesce(length(p_search), 0) > 120 or coalesce(length(p_status), 0) > 64 or coalesce(length(p_college), 0) > 160
    or p_min_score not between 0 and 100 or p_max_score not between 0 and 100
    or p_min_score > p_max_score
    or p_direction is null or p_direction not in ('asc', 'desc') then
    raise exception 'Invalid candidate filters or pagination' using errcode = '22023';
  end if;
  sort_column := case p_sort when 'ai_score' then 'ai_score' when 'created_at' then 'created_at'
    when 'full_name' then 'full_name' when 'test_code' then 'test_code' when 'id' then 'id' end;
  if sort_column is null then raise exception 'Invalid candidate sort' using errcode = '22023'; end if;
  ordering := format('%I %s nulls last, id asc', sort_column, upper(p_direction));

  execute format($query$
    with filtered as not materialized (
      select id, full_name, email, college, branch, status, test_code, test_la, created_at,
        validated_evaluation_score as ai_score
      from public.candidates
      where workspace_id = $1
        and ($2 is null or strpos(lower(concat_ws(' ', full_name, email, college, branch)), lower($2)) > 0)
        and ($3 is null or lower(status) = lower($3))
        and ($4 is null or college = $4)
        and ($5 is null or validated_evaluation_score >= $5)
        and ($6 is null or validated_evaluation_score <= $6)
    ), page_rows as (
      select * from filtered order by %1$s limit $7 offset $8
    )
    select jsonb_build_object(
      'total', (select count(*) from filtered),
      'candidates', (select coalesce(jsonb_agg(to_jsonb(page_rows) order by %1$s), '[]'::jsonb) from page_rows)
    )
  $query$, ordering)
  into result using workspace, nullif(btrim(p_search), ''), nullif(p_status, 'all'), nullif(p_college, 'all'),
    p_min_score, p_max_score, p_limit, (p_page - 1) * p_limit;
  return result;
end;
$$;

revoke all on function public.candidate_directory_v1(text,text,text,integer,integer,text,text,integer,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.candidate_directory_v1(text,text,text,integer,integer,text,text,integer,integer)
  to authenticated;

commit;
