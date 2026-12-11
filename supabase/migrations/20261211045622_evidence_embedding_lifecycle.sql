begin;

-- Keep existing content and valid cache entries when upgrading the Phase E draft.
alter table workspace_internal.evidence_embeddings
  drop constraint evidence_embeddings_model_check,
  add constraint evidence_embeddings_model_check
    check (model in ('fixture-hash-768-v1','fixture-hash-768-v2','minilm-l6-v2-offline-v1'));

create or replace function workspace_internal.phase_e_embedding_payload_valid(p_model text,items jsonb)
returns boolean language sql immutable set search_path = pg_catalog
as $$
  select case when p_model is null or p_model not in ('fixture-hash-768-v1','fixture-hash-768-v2','minilm-l6-v2-offline-v1')
    or jsonb_typeof(items) is distinct from 'array' then false
  else jsonb_array_length(items)=768 and not exists(
    select 1 from jsonb_array_elements(items) with ordinality item(value,position)
    where case when jsonb_typeof(item.value)<>'number' then true else
      (item.value::text)::numeric not between -10 and 10
      or (p_model='minilm-l6-v2-offline-v1' and item.position>384 and (item.value::text)::numeric<>0) end
  ) end
$$;
revoke all on function workspace_internal.phase_e_embedding_payload_valid(text,jsonb) from public,anon,authenticated,service_role;

-- Legacy direct RPC calls could bypass bounds and MiniLM padding. Remove only
-- those invalid derived entries so the owning workspace can rebuild them.
delete from workspace_internal.evidence_embeddings
  where not workspace_internal.phase_e_embedding_payload_valid(model,embedding::text::jsonb);

create or replace function workspace_internal.phase_e_checked_vector(p_model text,p_input text)
returns workspace_internal.evidence_embeddings.embedding%type
language plpgsql immutable set search_path = pg_catalog
as $$
declare
  items jsonb := p_input::jsonb;
  vec workspace_internal.evidence_embeddings.embedding%type;
begin
  if not workspace_internal.phase_e_embedding_payload_valid(p_model,items) then
    raise exception 'Invalid evidence embedding dimensions or values' using errcode='22023';
  end if;
  vec := workspace_internal.evidence_vector(items::text);
  if workspace_internal.evidence_vector_norm(vec)=0 then
    raise exception 'Zero evidence embedding' using errcode='22023';
  end if;
  return vec;
end;
$$;
revoke all on function workspace_internal.phase_e_checked_vector(text,text) from public,anon,authenticated,service_role;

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
  existing_embedding text;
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
    or (p_model is not null and p_model not in ('fixture-hash-768-v1','fixture-hash-768-v2','minilm-l6-v2-offline-v1'))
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

  became_current := source.current_version_id=version.id;
  if inserted and (source.current_version_id is null or exists(
    select 1 from workspace_internal.evidence_versions v where v.id=source.current_version_id
      and v.workspace_id=workspace and v.observed_at<version.observed_at)) then
    update workspace_internal.evidence_sources set current_version_id=version.id,source_ref=version.source_ref
      where id=source.id and workspace_id=workspace;
    became_current := true;
  end if;
  for chunk in select value from jsonb_array_elements(p_chunks) loop
    if chunk?'embedding' and chunk->'embedding'<>'null'::jsonb then
      if not coalesce(became_current,false) or version.fresh_until<=clock_timestamp() then
        raise exception 'Only current, fresh evidence can be indexed' using errcode='40001';
      end if;
      select c.* into strict item from workspace_internal.evidence_chunks c where c.workspace_id=workspace
        and c.version_id=version.id and c.chunk_index=(chunk->>'chunk_index')::integer;
      vec := workspace_internal.phase_e_checked_vector(p_model,(chunk->'embedding')::text);
      insert into workspace_internal.evidence_embeddings(workspace_id,content_hash,model,embedding)
        values(workspace,item.content_hash,p_model,vec) on conflict do nothing;
      if not found then
        select e.embedding::text into existing_embedding from workspace_internal.evidence_embeddings e
          where e.workspace_id=workspace and e.content_hash=item.content_hash and e.model=p_model for share;
        if not found then raise exception 'Retry after embedding invalidation' using errcode='40001'; end if;
        if existing_embedding is distinct from vec::text then
          raise exception 'Embedding differs for the same content and model version' using errcode='23505';
        end if;
      end if;
    end if;
  end loop;

  select array_agg(c.id order by c.chunk_index) into ids from workspace_internal.evidence_chunks c
    where c.workspace_id=workspace and c.version_id=version.id;
  return jsonb_build_object('source_id',source.id,'version_id',version.id,'chunk_ids',ids,
    'created',inserted,'current',coalesce(became_current,false));
end;
$$;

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
    or (p_mode<>'lexical' and (p_model is null or p_model not in ('fixture-hash-768-v1','fixture-hash-768-v2','minilm-l6-v2-offline-v1')
      or p_query_embedding is null or length(p_query_embedding)>35000))
    or (p_mode='lexical' and (p_model is not null or p_query_embedding is not null)) then
    raise exception 'Invalid evidence retrieval query' using errcode='22023';
  end if;
  if p_mode<>'lexical' then
    query_vector := workspace_internal.phase_e_checked_vector(p_model,p_query_embedding);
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

create or replace function workspace_internal.phase_e_invalidate_embedding_v1(p_chunk uuid,p_model text)
returns boolean language plpgsql security definer set search_path = pg_catalog
as $$
declare
  workspace uuid := workspace_internal.phase_e_scope(null,null);
  content_digest bytea;
begin
  perform workspace_internal.assert_recruitment_writer_v1(workspace,auth.uid(),true);
  if not exists(select 1 from workspace_internal.evidence_fixture_workspaces f where f.workspace_id=workspace) then
    raise exception 'Embedding maintenance requires an enabled fixture workspace' using errcode='42501';
  end if;
  if p_model is null or p_model not in ('fixture-hash-768-v1','fixture-hash-768-v2','minilm-l6-v2-offline-v1') then
    raise exception 'Invalid evidence embedding model' using errcode='22023';
  end if;
  select ch.content_hash into content_digest
    from workspace_internal.evidence_chunks ch
    join workspace_internal.evidence_versions v on v.workspace_id=workspace and v.id=ch.version_id
    join workspace_internal.evidence_sources s on s.workspace_id=workspace and s.current_version_id=v.id
    join public.candidates c on c.workspace_id=workspace and c.id=s.candidate_id and c.archived_at is null
    left join public.job_descriptions j on j.workspace_id=workspace and j.id=s.job_id
    where ch.workspace_id=workspace and ch.id=p_chunk and v.fresh_until>clock_timestamp()
      and (s.job_id is null or (j.id is not null and j.archived_at is null))
    for share of s;
  if not found then raise exception 'Evidence chunk unavailable' using errcode='P0002'; end if;
  delete from workspace_internal.evidence_embeddings e
    where e.workspace_id=workspace and e.content_hash=content_digest and e.model=p_model;
  return found;
end;
$$;

create or replace function public.phase_e_invalidate_embedding_v1(p_chunk uuid,p_model text)
returns boolean language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.phase_e_invalidate_embedding_v1($1,$2) $$;

revoke all on function workspace_internal.phase_e_invalidate_embedding_v1(uuid,text),
  public.phase_e_invalidate_embedding_v1(uuid,text) from public,anon,authenticated,service_role;
grant execute on function workspace_internal.phase_e_invalidate_embedding_v1(uuid,text),
  public.phase_e_invalidate_embedding_v1(uuid,text) to authenticated;

commit;
