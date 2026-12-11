begin;

-- The legacy vector extension may live in public or extensions. Resolve its
-- exact namespace from the catalog and keep runtime definer paths immutable.
set local search_path = pg_catalog, public, extensions;
do $$
declare vector_schema name;
begin
  select n.nspname into vector_schema from pg_extension e join pg_namespace n on n.oid=e.extnamespace
    where e.extname='vector';
  if vector_schema is null then raise exception 'Phase E requires the pgvector extension'; end if;
  execute format($def$
    create or replace function workspace_internal.evidence_vector(input text)
    returns %1$I.vector language sql immutable strict set search_path = pg_catalog
    as $fn$ select input::%1$I.vector(768) $fn$
  $def$, vector_schema);
  execute format($def$
    create or replace function workspace_internal.evidence_distance(a %1$I.vector,b %1$I.vector)
    returns double precision language sql immutable strict set search_path = pg_catalog
    as $fn$ select a operator(%1$I.<=>) b $fn$
  $def$, vector_schema);
  execute format($def$
    create or replace function workspace_internal.evidence_vector_norm(input %1$I.vector)
    returns double precision language sql immutable strict set search_path = pg_catalog
    as $fn$ select %1$I.vector_norm(input) $fn$
  $def$, vector_schema);
  execute format('revoke all on function workspace_internal.evidence_distance(%1$I.vector,%1$I.vector), workspace_internal.evidence_vector_norm(%1$I.vector) from public,anon,authenticated,service_role', vector_schema);
end;
$$;
revoke all on function workspace_internal.evidence_vector(text) from public,anon,authenticated,service_role;

-- An application role cannot activate synthetic data intake in any workspace.
create table if not exists workspace_internal.evidence_fixture_workspaces (
  workspace_id uuid primary key references public.workspaces(id),
  enabled_at timestamptz not null default clock_timestamp()
);
alter table workspace_internal.evidence_fixture_workspaces enable row level security;
revoke all on workspace_internal.evidence_fixture_workspaces from public,anon,authenticated,service_role;

create table if not exists workspace_internal.evidence_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  candidate_id bigint not null,
  job_id bigint,
  source_type text not null check (source_type in ('resume','github_repository','source_code','assessment','interview','recruiter_notes')),
  source_key text not null check (length(source_key) between 1 and 200),
  source_ref text not null check (length(source_ref) between 1 and 500),
  current_version_id uuid,
  foreign key (workspace_id,candidate_id) references public.candidates(workspace_id,id) on delete restrict,
  foreign key (workspace_id,job_id) references public.job_descriptions(workspace_id,id) on delete restrict,
  unique (workspace_id,id),
  unique nulls not distinct (workspace_id,candidate_id,job_id,source_type,source_key)
);

create table if not exists workspace_internal.evidence_versions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  source_id uuid not null,
  source_revision text not null check (length(source_revision) between 1 and 200),
  -- Immutable ref even when source metadata changes in future releases.
  source_ref text not null check (length(source_ref) between 1 and 500),
  content_hash bytea not null check (octet_length(content_hash)=32),
  observed_at timestamptz not null,
  fresh_until timestamptz not null check (fresh_until>observed_at),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid not null,
  provenance text not null default 'local_fixture' check (provenance='local_fixture'),
  collection_status text not null check (collection_status in ('complete','partial')),
  foreign key (workspace_id,source_id) references workspace_internal.evidence_sources(workspace_id,id) on delete restrict,
  unique (workspace_id,id),
  unique (workspace_id,source_id,id),
  unique (workspace_id,source_id,source_revision)
);

alter table workspace_internal.evidence_sources drop constraint if exists evidence_source_current_version;
alter table workspace_internal.evidence_sources add constraint evidence_source_current_version foreign key
  (workspace_id,id,current_version_id) references workspace_internal.evidence_versions(workspace_id,source_id,id);

create table if not exists workspace_internal.evidence_chunks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  version_id uuid not null,
  chunk_index integer not null check (chunk_index between 0 and 31),
  locator text check (length(locator) between 1 and 300),
  body text not null check (length(body) between 1 and 2400),
  content_hash bytea not null check (octet_length(content_hash)=32),
  lexical tsvector generated always as (to_tsvector('pg_catalog.english',body)) stored,
  foreign key (workspace_id,version_id) references workspace_internal.evidence_versions(workspace_id,id) on delete restrict,
  unique (workspace_id,id),
  unique (workspace_id,version_id,chunk_index)
);

create table if not exists workspace_internal.evidence_embeddings (
  workspace_id uuid not null references public.workspaces(id),
  content_hash bytea not null check (octet_length(content_hash)=32),
  model text not null check (model in ('fixture-hash-768-v1','minilm-l6-v2-offline-v1')),
  embedding vector(768) not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (workspace_id,content_hash,model)
);

alter table workspace_internal.evidence_sources enable row level security;
alter table workspace_internal.evidence_versions enable row level security;
alter table workspace_internal.evidence_chunks enable row level security;
alter table workspace_internal.evidence_embeddings enable row level security;
revoke all on workspace_internal.evidence_sources, workspace_internal.evidence_versions,
  workspace_internal.evidence_chunks, workspace_internal.evidence_embeddings from public,anon,authenticated,service_role;
create index if not exists evidence_lexical_idx on workspace_internal.evidence_chunks using gin(lexical);

-- Private helpers see only the verified workspace and active owned resources.
create or replace function workspace_internal.phase_e_scope(p_candidate bigint,p_job bigint)
returns uuid language plpgsql stable security invoker set search_path = pg_catalog
as $$
declare workspace uuid := workspace_internal.selected_read_workspace();
begin
  if workspace is null or (auth.jwt()->>'is_anonymous')::boolean is true or not exists(
    select 1 from public.workspace_memberships m where m.workspace_id=workspace and m.user_id=auth.uid() and m.status='active'
      and m.role in ('owner','admin','recruiter')) then
    raise exception 'Workspace evidence access is required' using errcode='42501';
  end if;
  if (p_candidate is not null and not exists(select 1 from public.candidates c
      where c.workspace_id=workspace and c.id=p_candidate and c.archived_at is null))
    or (p_job is not null and not exists(select 1 from public.job_descriptions j
      where j.workspace_id=workspace and j.id=p_job and j.archived_at is null)) then
    raise exception 'Evidence subject was not found' using errcode='P0002';
  end if;
  return workspace;
end;
$$;
revoke all on function workspace_internal.phase_e_scope(bigint,bigint) from public,anon,authenticated,service_role;

create or replace function workspace_internal.phase_e_ingest_v1(
  p_candidate bigint,p_job bigint,p_source_type text,p_source_key text,p_source_ref text,p_revision text,
  p_observed_at timestamptz,p_fresh_until timestamptz,p_chunks jsonb,p_model text,p_collection_status text default 'complete')
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $$
declare
  workspace uuid := workspace_internal.phase_e_scope(p_candidate,p_job);
  source workspace_internal.evidence_sources;
  version workspace_internal.evidence_versions;
  chunk jsonb;
  item workspace_internal.evidence_chunks;
  vec workspace_internal.evidence_embeddings.embedding%type;
  position integer := 0;
  ids uuid[];
  digest bytea;
  inserted boolean := false;
  became_current boolean;
  fresh_until timestamptz := coalesce(p_fresh_until,p_observed_at+interval '90 days');
  canonical jsonb := '[]'::jsonb;
begin
  perform workspace_internal.assert_recruitment_writer_v1(workspace,auth.uid(),false);
  if not exists(select 1 from workspace_internal.evidence_fixture_workspaces f where f.workspace_id=workspace) then
    raise exception 'Evidence intake is restricted to explicitly configured fixture workspaces' using errcode='42501';
  end if;
  if p_candidate is null or p_source_type is null or p_source_type not in ('resume','github_repository','source_code','assessment','interview','recruiter_notes')
    or coalesce(length(btrim(p_source_key)),0) not between 1 and 200
    or coalesce(length(btrim(p_source_ref)),0) not between 1 and 500
    or coalesce(length(btrim(p_revision)),0) not between 1 and 200
    or p_observed_at is null or not isfinite(p_observed_at) or p_observed_at>statement_timestamp()+interval '5 minutes'
    or not isfinite(fresh_until) or fresh_until<=p_observed_at or fresh_until>p_observed_at+interval '1 year'
    or p_collection_status is null or p_collection_status not in ('complete','partial')
    or (p_model is not null and p_model not in ('fixture-hash-768-v1','minilm-l6-v2-offline-v1'))
    or jsonb_typeof(p_chunks) is distinct from 'array' or pg_column_size(p_chunks)>1000000 then
    raise exception 'Invalid evidence ingestion contract' using errcode='22023';
  end if;
  if p_source_type in ('source_code','github_repository') then
    if p_revision !~ '^[a-f0-9]{40}([a-f0-9]{24})?$'
      or p_source_ref !~ ('^https://github[.]com/[a-zA-Z0-9-]{1,39}/[A-Za-z0-9_.-]{1,100}/blob/'||p_revision||'/[A-Za-z0-9._@%/-]+$')
      or p_source_ref ~ '(^|/)[.]{1,2}(/|$)' or p_source_ref ~* '%(?!40)' then
      raise exception 'Repository evidence needs a public commit-pinned reference' using errcode='22023';
    end if;
  elsif p_source_ref <> p_source_key or p_source_ref !~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$'
    or p_source_ref like '%://%' or p_source_ref ~ '(^|/)[.]{1,2}(/|$)' then
    raise exception 'Private evidence needs an opaque source reference' using errcode='22023';
  end if;
  if jsonb_array_length(p_chunks) not between 1 and 32 then raise exception 'Invalid evidence chunk count' using errcode='22023'; end if;

  for chunk in select value from jsonb_array_elements(p_chunks) loop
    if jsonb_typeof(chunk) is distinct from 'object' or chunk-'chunk_index'-'locator'-'body'-'embedding'<>'{}'::jsonb
      or jsonb_typeof(chunk->'chunk_index') is distinct from 'number'
      or chunk->'chunk_index'<>to_jsonb(position)
      or jsonb_typeof(chunk->'body') is distinct from 'string' or (length(chunk->>'body')>2400 or btrim(chunk->>'body')='')
      or (chunk?'locator' and chunk->'locator'<>'null'::jsonb and
          (jsonb_typeof(chunk->'locator')<>'string' or length(btrim(chunk->>'locator')) not between 1 and 300)) then
      raise exception 'Invalid evidence chunk' using errcode='22023';
    end if;
    if chunk?'embedding' and chunk->'embedding'<>'null'::jsonb then
      if p_model is null or jsonb_typeof(chunk->'embedding')<>'array' then
        raise exception 'Invalid embedding model or dimensions' using errcode='22023';
      end if;
      if jsonb_array_length(chunk->'embedding')<>768 or exists(
        select 1 from jsonb_array_elements(chunk->'embedding') v where jsonb_typeof(v)<>'number') then
        raise exception 'Invalid embedding model or dimensions' using errcode='22023';
      end if;
    end if;
    canonical := canonical || jsonb_build_array(jsonb_build_object(
      'chunk_index',position,'body',chunk->>'body','locator',nullif(btrim(chunk->>'locator'),'')));
    position := position+1;
  end loop;

  digest := sha256(convert_to(canonical::text,'UTF8'));
  insert into workspace_internal.evidence_sources(workspace_id,candidate_id,job_id,source_type,source_key,source_ref)
    values(workspace,p_candidate,p_job,p_source_type,btrim(p_source_key),btrim(p_source_ref)) on conflict do nothing;
  select s.* into strict source from workspace_internal.evidence_sources s where s.workspace_id=workspace
    and s.candidate_id=p_candidate and s.job_id is not distinct from p_job and s.source_type=p_source_type
    and s.source_key=btrim(p_source_key) for update;
  select v.* into version from workspace_internal.evidence_versions v where v.workspace_id=workspace
    and v.source_id=source.id and v.source_revision=btrim(p_revision);
  if found then
    if version.content_hash<>digest or version.source_ref<>btrim(p_source_ref) or version.collection_status<>p_collection_status then
      raise exception 'Evidence revision already identifies different content or provenance' using errcode='23505';
    end if;
  else
    insert into workspace_internal.evidence_versions(workspace_id,source_id,source_revision,source_ref,content_hash,observed_at,fresh_until,created_by,collection_status)
      values(workspace,source.id,btrim(p_revision),btrim(p_source_ref),digest,p_observed_at,fresh_until,auth.uid(),p_collection_status) returning * into version;
    inserted := true;
    insert into workspace_internal.evidence_chunks(workspace_id,version_id,chunk_index,locator,body,content_hash)
      select workspace,version.id,(v->>'chunk_index')::integer,v->>'locator',v->>'body',sha256(convert_to(v->>'body','UTF8'))
      from jsonb_array_elements(canonical) v;
  end if;

  for chunk in select value from jsonb_array_elements(p_chunks) loop
    if chunk?'embedding' and chunk->'embedding'<>'null'::jsonb then
      select c.* into strict item from workspace_internal.evidence_chunks c where c.workspace_id=workspace
        and c.version_id=version.id and c.chunk_index=(chunk->>'chunk_index')::integer;
      vec := workspace_internal.evidence_vector((chunk->'embedding')::text);
      if workspace_internal.evidence_vector_norm(vec)=0 then raise exception 'Zero evidence embedding' using errcode='22023'; end if;
      insert into workspace_internal.evidence_embeddings(workspace_id,content_hash,model,embedding)
        values(workspace,item.content_hash,p_model,vec) on conflict do nothing;
    end if;
  end loop;

  became_current := source.current_version_id=version.id;
  if inserted and (source.current_version_id is null or exists(
    select 1 from workspace_internal.evidence_versions v where v.id=source.current_version_id
      and v.workspace_id=workspace and v.observed_at<version.observed_at)) then
    update workspace_internal.evidence_sources set current_version_id=version.id,source_ref=version.source_ref
      where id=source.id and workspace_id=workspace;
    became_current := true;
  end if;
  select array_agg(c.id order by c.chunk_index) into ids from workspace_internal.evidence_chunks c
    where c.workspace_id=workspace and c.version_id=version.id;
  return jsonb_build_object('source_id',source.id,'version_id',version.id,'chunk_ids',ids,
    'created',inserted,'current',coalesce(became_current,false));
end;
$$;

create or replace function workspace_internal.phase_e_scoped_chunks(p_workspace uuid,p_candidate bigint,p_job bigint,p_source_types text[])
returns table(id uuid,candidate_id bigint,job_id bigint,source_id uuid,version_id uuid,source_type text,source_ref text,
  source_revision text,chunk_index integer,locator text,body text,observed_at timestamptz,fresh_until timestamptz,collection_status text,
  content_hash bytea,lexical tsvector)
language sql stable security invoker set search_path = pg_catalog
as $$
  select c.id,s.candidate_id,s.job_id,s.id,v.id,s.source_type,v.source_ref,v.source_revision,c.chunk_index,c.locator,c.body,
    v.observed_at,v.fresh_until,v.collection_status,c.content_hash,c.lexical
  from workspace_internal.evidence_sources s
  join workspace_internal.evidence_versions v on v.workspace_id=s.workspace_id and v.source_id=s.id and v.id=s.current_version_id
  join workspace_internal.evidence_chunks c on c.workspace_id=s.workspace_id and c.version_id=v.id
  join public.candidates candidate on candidate.workspace_id=s.workspace_id and candidate.id=s.candidate_id and candidate.archived_at is null
  left join public.job_descriptions job on job.workspace_id=s.workspace_id and job.id=s.job_id
  where s.workspace_id=p_workspace and v.fresh_until>statement_timestamp()
    and (p_candidate is null or s.candidate_id=p_candidate)
    and (s.job_id is null or (s.job_id=p_job and job.archived_at is null))
    and (p_source_types is null or s.source_type=any(p_source_types));
$$;
revoke all on function workspace_internal.phase_e_scoped_chunks(uuid,bigint,bigint,text[]) from public,anon,authenticated,service_role;

create or replace function workspace_internal.phase_e_retrieve_v1(
  p_query text,p_candidate bigint,p_job bigint,p_source_types text[],p_mode text,p_model text,
  p_query_embedding text,p_limit integer)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog
as $$
declare
  workspace uuid := workspace_internal.phase_e_scope(p_candidate,p_job);
  query_vector workspace_internal.evidence_embeddings.embedding%type;
  terms tsquery;
  result jsonb;
begin
  if coalesce(length(btrim(p_query)),0) not between 1 and 1000 or p_limit is null or p_limit not between 1 and 50
    or p_mode is null or p_mode not in ('lexical','semantic','hybrid')
    or (p_source_types is not null and (
      cardinality(p_source_types) not between 1 and 6 or array_position(p_source_types,null) is not null
      or not p_source_types<@array['resume','github_repository','source_code','assessment','interview','recruiter_notes']))
    or (p_mode<>'lexical' and (p_model is null or p_model not in ('fixture-hash-768-v1','minilm-l6-v2-offline-v1')
      or p_query_embedding is null or length(p_query_embedding)>35000))
    or (p_mode='lexical' and (p_model is not null or p_query_embedding is not null)) then
    raise exception 'Invalid evidence retrieval query' using errcode='22023';
  end if;
  if p_mode<>'lexical' then
    query_vector := workspace_internal.evidence_vector(p_query_embedding);
    if workspace_internal.evidence_vector_norm(query_vector)=0 then raise exception 'Zero query embedding' using errcode='22023'; end if;
  end if;
  terms := plainto_tsquery('pg_catalog.english',p_query);
  with scoped as not materialized (
    select * from workspace_internal.phase_e_scoped_chunks(workspace,p_candidate,p_job,p_source_types)
  ), lexical_top as (
    select id,ts_rank_cd(lexical,terms) as relevance from scoped
      where p_mode<>'semantic' and lexical@@terms
      order by relevance desc,id limit 100
  ), lexical as (
    select id,row_number() over(order by relevance desc,id) as rank from lexical_top
  ), semantic_top as (
    select scoped.id,workspace_internal.evidence_distance(e.embedding,query_vector) as distance
      from scoped join workspace_internal.evidence_embeddings e
        on e.workspace_id=workspace and e.model=p_model and e.content_hash=scoped.content_hash
      where p_mode<>'lexical' and workspace_internal.evidence_distance(e.embedding,query_vector)<1
      order by distance,scoped.id limit 100
  ), semantic as (
    select id,row_number() over(order by distance,id) as rank from semantic_top
  ), fused as (
    select coalesce(l.id,s.id) as id,l.rank as lexical_rank,s.rank as semantic_rank,
      coalesce(1.0/(20+l.rank),0)+coalesce(1.0/(20+s.rank),0) as score
      from lexical l full join semantic s using(id)
      order by score desc,id limit p_limit
  )
  select coalesce(jsonb_agg(to_jsonb(scoped)-'content_hash'-'lexical'
    ||jsonb_build_object('score',f.score,'lexical_rank',f.lexical_rank,'semantic_rank',f.semantic_rank)
    order by f.score desc,scoped.id),'[]'::jsonb)
    into result from fused f join scoped on scoped.id=f.id;
  return result;
end;
$$;

create or replace function workspace_internal.phase_e_candidate_evidence_v1(p_candidate bigint,p_job bigint,p_limit integer)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog
as $$
declare workspace uuid := workspace_internal.phase_e_scope(p_candidate,p_job); result jsonb;
begin
  if p_candidate is null or p_limit is null or p_limit not between 1 and 50 then raise exception 'Invalid evidence dossier request' using errcode='22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows)-'content_hash'-'lexical'
      ||jsonb_build_object('score',null,'lexical_rank',null,'semantic_rank',null)
      order by rows.observed_at desc,rows.id),'[]'::jsonb) into result
    from (select * from workspace_internal.phase_e_scoped_chunks(workspace,p_candidate,p_job,null)
      order by observed_at desc,id limit p_limit) rows;
  return result;
end;
$$;

create or replace function workspace_internal.phase_e_evidence_snapshot_v1(p_candidate bigint,p_job bigint,p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = pg_catalog
as $$
declare workspace uuid := workspace_internal.phase_e_scope(p_candidate,p_job); result jsonb;
begin
  if p_candidate is null or p_ids is null or cardinality(p_ids) not between 1 and 50
    or array_position(p_ids,null) is not null then raise exception 'Invalid evidence snapshot request' using errcode='22023'; end if;
  select coalesce(jsonb_agg(to_jsonb(rows)-'content_hash'-'lexical'
      ||jsonb_build_object('score',null,'lexical_rank',null,'semantic_rank',null)
      order by array_position(p_ids,rows.id)),'[]'::jsonb) into result
    from workspace_internal.phase_e_scoped_chunks(workspace,p_candidate,p_job,null) rows where rows.id=any(p_ids);
  if jsonb_array_length(result)<>cardinality(p_ids) then
    raise exception 'Evidence snapshot absent, stale, or duplicated' using errcode='P0002';
  end if;
  return result;
end;
$$;

create or replace function public.phase_e_ingest_v1(
  p_candidate bigint,p_job bigint,p_source_type text,p_source_key text,p_source_ref text,p_revision text,
  p_observed_at timestamptz,p_fresh_until timestamptz,p_chunks jsonb,p_model text,p_collection_status text default 'complete')
returns jsonb language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.phase_e_ingest_v1($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) $$;

create or replace function public.phase_e_retrieve_v1(
  p_query text,p_candidate bigint,p_job bigint,p_source_types text[],p_mode text,p_model text,p_query_embedding text,p_limit integer)
returns jsonb language sql stable security invoker set search_path = pg_catalog
as $$ select workspace_internal.phase_e_retrieve_v1($1,$2,$3,$4,$5,$6,$7,$8) $$;

create or replace function public.phase_e_candidate_evidence_v1(p_candidate bigint,p_job bigint,p_limit integer)
returns jsonb language sql stable security invoker set search_path = pg_catalog
as $$ select workspace_internal.phase_e_candidate_evidence_v1($1,$2,$3) $$;

create or replace function public.phase_e_evidence_snapshot_v1(p_candidate bigint,p_job bigint,p_ids uuid[])
returns jsonb language sql stable security invoker set search_path = pg_catalog
as $$ select workspace_internal.phase_e_evidence_snapshot_v1($1,$2,$3) $$;

revoke all on function workspace_internal.phase_e_ingest_v1(bigint,bigint,text,text,text,text,timestamptz,timestamptz,jsonb,text,text),
  workspace_internal.phase_e_retrieve_v1(text,bigint,bigint,text[],text,text,text,integer),
  workspace_internal.phase_e_candidate_evidence_v1(bigint,bigint,integer),
  workspace_internal.phase_e_evidence_snapshot_v1(bigint,bigint,uuid[]),
  public.phase_e_ingest_v1(bigint,bigint,text,text,text,text,timestamptz,timestamptz,jsonb,text,text),
  public.phase_e_retrieve_v1(text,bigint,bigint,text[],text,text,text,integer),
  public.phase_e_candidate_evidence_v1(bigint,bigint,integer),
  public.phase_e_evidence_snapshot_v1(bigint,bigint,uuid[]) from public,anon,authenticated,service_role;
grant execute on function workspace_internal.phase_e_ingest_v1(bigint,bigint,text,text,text,text,timestamptz,timestamptz,jsonb,text,text),
  workspace_internal.phase_e_retrieve_v1(text,bigint,bigint,text[],text,text,text,integer),
  workspace_internal.phase_e_candidate_evidence_v1(bigint,bigint,integer),
  workspace_internal.phase_e_evidence_snapshot_v1(bigint,bigint,uuid[]),
  public.phase_e_ingest_v1(bigint,bigint,text,text,text,text,timestamptz,timestamptz,jsonb,text,text),
  public.phase_e_retrieve_v1(text,bigint,bigint,text[],text,text,text,integer),
  public.phase_e_candidate_evidence_v1(bigint,bigint,integer),
  public.phase_e_evidence_snapshot_v1(bigint,bigint,uuid[]) to authenticated;

commit;
