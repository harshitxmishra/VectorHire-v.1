begin;

-- Keep Phase E assessments separate from legacy scores and hiring status.
create table if not exists workspace_internal.job_evidence_rubrics (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  job_id bigint not null,
  job_revision integer not null check (job_revision > 0),
  version integer not null check (version > 0),
  criteria jsonb not null,
  created_by uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  unique (workspace_id, job_id, version),
  unique (workspace_id, job_id, id),
  foreign key (workspace_id, job_id) references public.job_descriptions(workspace_id,id) on delete restrict
);

create table if not exists workspace_internal.evidence_evaluations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  job_id bigint not null,
  candidate_id bigint not null,
  job_revision integer not null check (job_revision > 0),
  candidate_revision integer not null check (candidate_revision > 0),
  rubric_id uuid not null,
  version integer not null check (version > 0),
  algorithm_version text not null check (algorithm_version = 'extractive-v1'),
  context jsonb not null,
  findings jsonb not null,
  input_hash bytea not null,
  created_by uuid not null,
  created_at timestamptz not null default statement_timestamp(),
  unique (workspace_id, job_id, candidate_id, version),
  unique (workspace_id, id),
  foreign key (workspace_id, candidate_id) references public.candidates(workspace_id,id) on delete restrict,
  foreign key (workspace_id, job_id, rubric_id) references workspace_internal.job_evidence_rubrics(workspace_id,job_id,id) on delete restrict
);

create table if not exists workspace_internal.evidence_evaluation_reviews (
  evaluation_id uuid primary key,
  workspace_id uuid not null,
  reviewed_by uuid not null,
  decision text not null check (decision in ('approved','request_changes')),
  reviewed_at timestamptz not null default statement_timestamp(),
  foreign key (workspace_id, evaluation_id) references workspace_internal.evidence_evaluations(workspace_id,id) on delete restrict
);

alter table workspace_internal.job_evidence_rubrics enable row level security;
alter table workspace_internal.evidence_evaluations enable row level security;
alter table workspace_internal.evidence_evaluation_reviews enable row level security;
revoke all on workspace_internal.job_evidence_rubrics, workspace_internal.evidence_evaluations,
  workspace_internal.evidence_evaluation_reviews from public, anon, authenticated, service_role;

create or replace function workspace_internal.evaluation_workspace_v1(p_role text)
returns uuid language plpgsql volatile security invoker set search_path = pg_catalog as $$
declare workspace uuid := workspace_internal.selected_read_workspace();
begin
  if workspace is null or auth.uid() is null or auth.jwt()->>'is_anonymous' = 'true' then
    raise exception 'Workspace access required' using errcode = '42501';
  end if;
  if p_role in ('write', 'admin') then
    perform workspace_internal.assert_recruitment_writer_v1(workspace, auth.uid(), p_role = 'admin');
  end if;
  return workspace;
end;
$$;

create or replace function workspace_internal.job_evidence_rubric_v1(p_job_id bigint, p_criteria jsonb)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  workspace uuid := workspace_internal.evaluation_workspace_v1(case when p_criteria is null then 'read' else 'admin' end);
  job_revision integer;
  criterion jsonb;
  current_rubric workspace_internal.job_evidence_rubrics;
begin
  if p_criteria is null then
    select j.record_version into job_revision from public.job_descriptions j
    where j.workspace_id = workspace and j.id = p_job_id and j.archived_at is null;
  else
    select j.record_version into job_revision from public.job_descriptions j
    where j.workspace_id = workspace and j.id = p_job_id and j.archived_at is null for update;
  end if;
  if not found then raise exception 'Job unavailable' using errcode = 'P0002'; end if;

  select r.* into current_rubric from workspace_internal.job_evidence_rubrics r
  where r.workspace_id = workspace and r.job_id = p_job_id order by r.version desc limit 1;
  if p_criteria is null then
    if current_rubric.id is null or current_rubric.job_revision <> job_revision then return null; end if;
  else
    if jsonb_typeof(p_criteria) is distinct from 'array' then
      raise exception 'Expected rubric criteria' using errcode = '22023';
    end if;
    if jsonb_array_length(p_criteria) not between 1 and 12 then
      raise exception 'Invalid rubric size' using errcode = '22023';
    end if;
    for criterion in select value from jsonb_array_elements(p_criteria) loop
      if jsonb_typeof(criterion) is distinct from 'object'
        or criterion - 'key' - 'label' - 'description' - 'query' <> '{}'::jsonb
        or jsonb_typeof(criterion->'key') is distinct from 'string'
        or jsonb_typeof(criterion->'label') is distinct from 'string'
        or jsonb_typeof(criterion->'description') is distinct from 'string'
        or jsonb_typeof(criterion->'query') is distinct from 'string'
        or coalesce(criterion->>'key', '') !~ '^[a-z][a-z0-9_-]{0,31}$'
        or char_length(btrim(criterion->>'label')) not between 1 and 100
        or char_length(btrim(criterion->>'description')) not between 1 and 300
        or char_length(btrim(criterion->>'query')) not between 1 and 160 then
        raise exception 'Invalid rubric criterion' using errcode = '22023';
      end if;
    end loop;
    if (select count(distinct value->>'key') from jsonb_array_elements(p_criteria)) <> jsonb_array_length(p_criteria) then
      raise exception 'Duplicate rubric criterion' using errcode = '22023';
    end if;
    if current_rubric.job_revision is distinct from job_revision or current_rubric.criteria is distinct from p_criteria then
      insert into workspace_internal.job_evidence_rubrics (workspace_id, job_id, job_revision, version, criteria, created_by)
      values (workspace, p_job_id, job_revision, coalesce(current_rubric.version,0) + 1, p_criteria, auth.uid())
      returning * into current_rubric;
    end if;
  end if;
  return jsonb_build_object('id', current_rubric.id, 'jobId', current_rubric.job_id,
    'jobRevision', current_rubric.job_revision, 'version', current_rubric.version, 'criteria', current_rubric.criteria);
end;
$$;

create or replace function workspace_internal.evaluation_current_v1(p_row workspace_internal.evidence_evaluations)
returns boolean language sql volatile security invoker set search_path = pg_catalog as $$
  select exists (select 1 from public.job_descriptions j where j.workspace_id = p_row.workspace_id
    and j.id = p_row.job_id and j.record_version = p_row.job_revision and j.archived_at is null)
  and exists (select 1 from public.candidates c where c.workspace_id = p_row.workspace_id
    and c.id = p_row.candidate_id and c.record_version = p_row.candidate_revision and c.archived_at is null)
  and p_row.rubric_id = (select r.id from workspace_internal.job_evidence_rubrics r
    where r.workspace_id = p_row.workspace_id and r.job_id = p_row.job_id order by r.version desc limit 1)
  and not exists (
    select 1 from jsonb_array_elements(p_row.context) p
    left join workspace_internal.evidence_chunks ch on ch.workspace_id = p_row.workspace_id and ch.id = (p->>'chunkId')::uuid
    left join workspace_internal.evidence_versions v on v.workspace_id = ch.workspace_id and v.id = ch.version_id
    left join workspace_internal.evidence_sources s on s.workspace_id = v.workspace_id and s.id = v.source_id
    where ch.id is null or s.id is null or v.id is distinct from s.current_version_id
      or v.collection_status is distinct from 'complete'
      or v.id::text is distinct from p->>'versionId'
      or encode(ch.content_hash,'hex') is distinct from p->>'contentHash'
      or s.candidate_id <> p_row.candidate_id or (s.job_id is not null and s.job_id <> p_row.job_id)
      or v.fresh_until <= clock_timestamp()
  );
$$;

create or replace function workspace_internal.evaluation_projection_v1(p_row workspace_internal.evidence_evaluations)
returns jsonb language sql volatile security invoker set search_path = pg_catalog as $$
  select jsonb_build_object(
    'id', p_row.id, 'jobId', p_row.job_id, 'candidateId', p_row.candidate_id, 'rubricId', p_row.rubric_id,
    'jobRevision', p_row.job_revision, 'candidateRevision', p_row.candidate_revision, 'version', p_row.version,
    'algorithmVersion', p_row.algorithm_version,
    'state', coalesce((select review.decision from workspace_internal.evidence_evaluation_reviews review
      where review.workspace_id = p_row.workspace_id and review.evaluation_id = p_row.id), 'pending_review'),
    'current', workspace_internal.evaluation_current_v1(p_row),
    'createdAt', p_row.created_at, 'context', p_row.context, 'findings', p_row.findings
  );
$$;

create or replace function workspace_internal.record_evidence_evaluation_v1(
  p_job_id bigint, p_candidate_id bigint, p_rubric_id uuid, p_context uuid[], p_findings jsonb
)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  workspace uuid := workspace_internal.evaluation_workspace_v1('write');
  job_revision integer;
  candidate_revision integer;
  rubric workspace_internal.job_evidence_rubrics;
  criterion jsonb;
  proposal jsonb;
  citation jsonb;
  context_entry record;
  quote text;
  citations jsonb;
  chunk_body text;
  context_items jsonb := '[]'::jsonb;
  context_texts jsonb := '{}'::jsonb;
  resolved_findings jsonb := '[]'::jsonb;
  digest bytea;
  evaluation workspace_internal.evidence_evaluations;
begin
  if p_context is null or cardinality(p_context) > 24 or array_ndims(p_context) > 1
    or cardinality(p_context) <> (select count(distinct c.id) from unnest(p_context) c(id))
    or jsonb_typeof(p_findings) is distinct from 'array' or octet_length(p_findings::text) > 32768 then
    raise exception 'Invalid evaluation input' using errcode = '22023';
  end if;
  select j.record_version into job_revision from public.job_descriptions j
  where j.workspace_id = workspace and j.id = p_job_id and j.archived_at is null for share;
  if not found then raise exception 'Job unavailable' using errcode = 'P0002'; end if;
  -- Serialize version allocation for evaluations of this candidate.
  select c.record_version into candidate_revision from public.candidates c
  where c.workspace_id = workspace and c.id = p_candidate_id and c.archived_at is null for update;
  if not found then raise exception 'Candidate unavailable' using errcode = 'P0002'; end if;
  select r.* into rubric from workspace_internal.job_evidence_rubrics r
  where r.workspace_id = workspace and r.job_id = p_job_id order by r.version desc limit 1;
  if rubric.id is null or rubric.id is distinct from p_rubric_id or rubric.job_revision <> job_revision then
    raise exception 'Rubric is no longer current' using errcode = '40001';
  end if;
  for context_entry in
    select ch.id, ch.body, ch.content_hash, v.id as version_id, v.fresh_until, v.collection_status
    from unnest(p_context) with ordinality requested(id,position)
    join workspace_internal.evidence_chunks ch on ch.workspace_id = workspace and ch.id = requested.id
    join workspace_internal.evidence_versions v on v.workspace_id = workspace and v.id = ch.version_id
    join workspace_internal.evidence_sources s on s.workspace_id = workspace and s.id = v.source_id
      and s.current_version_id = v.id and s.candidate_id = p_candidate_id
      and (s.job_id is null or s.job_id = p_job_id)
    order by s.id, ch.id for share of s
  loop
    -- Derive eligibility from the stored version, including for direct RPC callers.
    if context_entry.collection_status is distinct from 'complete' then
      raise exception 'Evaluation citations require complete evidence' using errcode = '22023';
    end if;
    if context_entry.fresh_until <= clock_timestamp() then
      raise exception 'Evidence is no longer current' using errcode = '40001';
    end if;
    context_items := context_items || jsonb_build_object('chunkId', context_entry.id, 'versionId',
      context_entry.version_id, 'contentHash', encode(context_entry.content_hash, 'hex'));
    context_texts := context_texts || jsonb_build_object(context_entry.id::text, context_entry.body);
  end loop;
  if jsonb_array_length(context_items) <> cardinality(p_context) then
    raise exception 'Evidence unavailable for this evaluation' using errcode = 'P0002';
  end if;
  if jsonb_array_length(p_findings) <> jsonb_array_length(rubric.criteria) then
    raise exception 'Every criterion requires a finding' using errcode = '22023';
  end if;
  for criterion in select value from jsonb_array_elements(rubric.criteria) loop
    select value into proposal from jsonb_array_elements(p_findings) where value->>'criterionKey' = criterion->>'key';
    if not found or jsonb_typeof(proposal) is distinct from 'object'
      or proposal - 'criterionKey' - 'citations' <> '{}'::jsonb
      or jsonb_typeof(proposal->'citations') is distinct from 'array' then
      raise exception 'Invalid criterion finding' using errcode = '22023';
    end if;
    if jsonb_array_length(proposal->'citations') > 4 then
      raise exception 'Too many citations for criterion' using errcode = '22023';
    end if;
    citations := '[]'::jsonb;
    for citation in select value from jsonb_array_elements(proposal->'citations') loop
      if jsonb_typeof(citation) is distinct from 'object' or citation - 'chunkId' - 'quote' <> '{}'::jsonb
        or jsonb_typeof(citation->'chunkId') is distinct from 'string'
        or jsonb_typeof(citation->'quote') is distinct from 'string' then
        raise exception 'Invalid citation shape' using errcode = '22023';
      end if;
      quote := btrim(citation->>'quote');
      chunk_body := context_texts->>(citation->>'chunkId');
      if chunk_body is null or char_length(quote) not between 12 and 260 or strpos(chunk_body,quote) = 0
        or quote ~ '[[:cntrl:]]'
        or chunk_body ~* '(ignore[[:space:]]+(all[[:space:]]+|any[[:space:]]+|your[[:space:]]+|the[[:space:]]+)?(prior|previous|earlier|above|system)|system[[:space:]]+prompt|developer[[:space:]]+message|disregard[[:space:]]+(the[[:space:]]+)?(system|instructions)|follow[[:space:]]+these[[:space:]]+instructions)'
        or exists (select 1 from jsonb_array_elements(citations) prev where prev->>'chunkId' = citation->>'chunkId') then
        raise exception 'Citation is not valid extractive evidence' using errcode = '22023';
      end if;
      citations := citations || jsonb_build_object('chunkId', citation->>'chunkId', 'quote', quote);
    end loop;
    select coalesce(jsonb_agg(c order by c->>'chunkId'), '[]'::jsonb) into citations from jsonb_array_elements(citations) c;
    resolved_findings := resolved_findings || jsonb_build_object('criterionKey', criterion->>'key','citations',citations,
      'status', case when citations = '[]'::jsonb then 'missing_evidence' else 'evidence_found' end);
  end loop;
  digest := sha256(convert_to(jsonb_build_array('extractive-v1', p_rubric_id, job_revision, candidate_revision,
    context_items, resolved_findings)::text,'UTF8'));
  select e.* into evaluation from workspace_internal.evidence_evaluations e
    where e.workspace_id = workspace and e.candidate_id = p_candidate_id and e.job_id = p_job_id
    order by e.version desc limit 1;
  if evaluation.input_hash is distinct from digest then
    insert into workspace_internal.evidence_evaluations (workspace_id, job_id, candidate_id, job_revision,
      candidate_revision, rubric_id, version, algorithm_version, context, findings, input_hash, created_by)
    values (workspace, p_job_id, p_candidate_id, job_revision, candidate_revision, p_rubric_id, coalesce(evaluation.version,0)+1,
      'extractive-v1', context_items, resolved_findings, digest, auth.uid()) returning * into evaluation;
  end if;
  return workspace_internal.evaluation_projection_v1(evaluation);
end;
$$;

create or replace function workspace_internal.read_evidence_evaluation_v1(p_evaluation_id uuid, p_job_id bigint, p_candidate_id bigint)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  workspace uuid := workspace_internal.evaluation_workspace_v1('read');
  evaluation workspace_internal.evidence_evaluations;
begin
  if p_evaluation_id is null then
    if not exists (select 1 from public.job_descriptions j where j.id = p_job_id
        and j.workspace_id = workspace and j.archived_at is null)
      or not exists (select 1 from public.candidates c where c.id = p_candidate_id
        and c.workspace_id = workspace and c.archived_at is null) then
      raise exception 'Evaluation subject unavailable' using errcode = 'P0002';
    end if;
    select e.* into evaluation from workspace_internal.evidence_evaluations e
      where e.workspace_id = workspace and e.job_id = p_job_id and e.candidate_id = p_candidate_id
      order by e.version desc limit 1;
    if not found then return null; end if;
  else
    select e.* into evaluation from workspace_internal.evidence_evaluations e
      join public.job_descriptions j on j.workspace_id = e.workspace_id and j.id = e.job_id and j.archived_at is null
      join public.candidates c on c.workspace_id = e.workspace_id and c.id = e.candidate_id and c.archived_at is null
      where e.workspace_id = workspace and e.id = p_evaluation_id;
    if not found then raise exception 'Evaluation unavailable' using errcode = 'P0002'; end if;
  end if;
  return workspace_internal.evaluation_projection_v1(evaluation);
end;
$$;

create or replace function workspace_internal.review_evidence_evaluation_v1(p_evaluation_id uuid, p_decision text)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  workspace uuid := workspace_internal.evaluation_workspace_v1('admin');
  evaluation workspace_internal.evidence_evaluations;
  recorded_decision text;
begin
  if p_decision is null or p_decision not in ('approve','request_changes') then
    raise exception 'Unsupported review decision' using errcode = '22023';
  end if;
  recorded_decision := case when p_decision = 'approve' then 'approved' else 'request_changes' end;
  select e.* into evaluation from workspace_internal.evidence_evaluations e
    join public.candidates c on c.workspace_id = e.workspace_id and c.id = e.candidate_id and c.archived_at is null
    join public.job_descriptions j on j.workspace_id = e.workspace_id and j.id = e.job_id and j.archived_at is null
    where e.workspace_id = workspace and e.id = p_evaluation_id for update of e for share of j, c;
  if not found then raise exception 'Evaluation unavailable' using errcode = 'P0002'; end if;
  perform s.id from jsonb_array_elements(evaluation.context) p
    join workspace_internal.evidence_versions v on v.workspace_id = workspace and v.id = (p->>'versionId')::uuid
    join workspace_internal.evidence_sources s on s.workspace_id = workspace and s.id = v.source_id
    order by s.id for share of s;
  if not workspace_internal.evaluation_current_v1(evaluation)
    or exists (select 1 from workspace_internal.evidence_evaluations latest where latest.workspace_id = workspace
      and latest.job_id = evaluation.job_id and latest.candidate_id = evaluation.candidate_id and latest.version > evaluation.version)
  then
    raise exception 'Evaluation is no longer current' using errcode = '40001';
  end if;
  insert into workspace_internal.evidence_evaluation_reviews (evaluation_id, workspace_id, reviewed_by, decision)
  values (evaluation.id, workspace, auth.uid(), recorded_decision) on conflict do nothing;
  if not found and (select review.decision from workspace_internal.evidence_evaluation_reviews review
    where review.evaluation_id = evaluation.id) <> recorded_decision then
    raise exception 'Review decision already recorded' using errcode = '23505';
  end if;
  return workspace_internal.evaluation_projection_v1(evaluation);
end;
$$;

-- Expose only checked RPC entry points. The elevated implementations remain
-- in the same private schema as the workspace and recruitment write checks.
create or replace function public.job_evidence_rubric_v1(p_job_id bigint, p_criteria jsonb)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$ select workspace_internal.job_evidence_rubric_v1($1,$2) $$;
create or replace function public.record_evidence_evaluation_v1(p_job_id bigint, p_candidate_id bigint, p_rubric_id uuid, p_context uuid[], p_findings jsonb)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$ select workspace_internal.record_evidence_evaluation_v1($1,$2,$3,$4,$5) $$;
create or replace function public.read_evidence_evaluation_v1(p_evaluation_id uuid, p_job_id bigint, p_candidate_id bigint)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$ select workspace_internal.read_evidence_evaluation_v1($1,$2,$3) $$;
create or replace function public.review_evidence_evaluation_v1(p_evaluation_id uuid, p_decision text)
returns jsonb language sql volatile security invoker set search_path = pg_catalog
as $$ select workspace_internal.review_evidence_evaluation_v1($1,$2) $$;

revoke all on function workspace_internal.evaluation_workspace_v1(text),
  workspace_internal.evaluation_current_v1(workspace_internal.evidence_evaluations),
  workspace_internal.evaluation_projection_v1(workspace_internal.evidence_evaluations),
  workspace_internal.job_evidence_rubric_v1(bigint,jsonb),
  workspace_internal.record_evidence_evaluation_v1(bigint,bigint,uuid,uuid[],jsonb),
  workspace_internal.read_evidence_evaluation_v1(uuid,bigint,bigint),
  workspace_internal.review_evidence_evaluation_v1(uuid,text),
  public.job_evidence_rubric_v1(bigint,jsonb),
  public.record_evidence_evaluation_v1(bigint,bigint,uuid,uuid[],jsonb),
  public.read_evidence_evaluation_v1(uuid,bigint,bigint),
  public.review_evidence_evaluation_v1(uuid,text)
from public, anon, authenticated, service_role;

grant execute on function workspace_internal.job_evidence_rubric_v1(bigint,jsonb),
  workspace_internal.record_evidence_evaluation_v1(bigint,bigint,uuid,uuid[],jsonb),
  workspace_internal.read_evidence_evaluation_v1(uuid,bigint,bigint),
  workspace_internal.review_evidence_evaluation_v1(uuid,text),
  public.job_evidence_rubric_v1(bigint,jsonb),
  public.record_evidence_evaluation_v1(bigint,bigint,uuid,uuid[],jsonb),
  public.read_evidence_evaluation_v1(uuid,bigint,bigint),
  public.review_evidence_evaluation_v1(uuid,text) to authenticated;

commit;
