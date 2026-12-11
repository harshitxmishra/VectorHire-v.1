begin;

create function workspace_internal.phase_e_missing_embeddings_v1(
  p_candidate bigint, p_job bigint, p_digests jsonb
) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare
  workspace uuid := workspace_internal.phase_e_scope(p_candidate,p_job);
begin
  perform workspace_internal.assert_recruitment_writer_v1(workspace,auth.uid(),true);
  if not exists (select 1 from workspace_internal.evidence_fixture_workspaces f where f.workspace_id=workspace) then
    raise exception 'Fixture workspace required' using errcode='42501';
  end if;
  if jsonb_typeof(p_digests) is distinct from 'array' then
    raise exception 'Invalid digest batch' using errcode='22023';
  end if;
  if jsonb_array_length(p_digests) not between 1 and 32 or exists (
    select 1 from jsonb_array_elements_text(p_digests) d(value)
    where d.value is null or d.value !~ '^[0-9a-f]{64}$'
  ) then
    raise exception 'Invalid digest batch' using errcode='22023';
  end if;
  return coalesce((
    select jsonb_agg(d.value order by d.ordinality)
    from jsonb_array_elements_text(p_digests) with ordinality d(value,ordinality)
    where not exists (
      select 1 from workspace_internal.evidence_embeddings e
      where e.workspace_id=workspace and e.content_hash=decode(d.value,'hex')
        and e.model='minilm-l6-v2-offline-v1'
      for share
    )
  ),'[]'::jsonb);
end;
$$;

create function public.phase_e_missing_embeddings_v1(p_candidate bigint,p_job bigint,p_digests jsonb)
returns jsonb language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.phase_e_missing_embeddings_v1($1,$2,$3) $$;
revoke all on function workspace_internal.phase_e_missing_embeddings_v1(bigint,bigint,jsonb) from public,anon,authenticated,service_role;
grant execute on function workspace_internal.phase_e_missing_embeddings_v1(bigint,bigint,jsonb) to authenticated;
revoke all on function public.phase_e_missing_embeddings_v1(bigint,bigint,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.phase_e_missing_embeddings_v1(bigint,bigint,jsonb) to authenticated;

create function public.phase_e_ingest_indexed_v1(
  p_candidate bigint,p_job bigint,p_source_type text,p_source_key text,p_source_ref text,p_revision text,
  p_observed_at timestamptz,p_fresh_until timestamptz,p_chunks jsonb,p_model text
) returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
  result jsonb;
  digests jsonb;
begin
  if p_model is distinct from 'minilm-l6-v2-offline-v1' then
    raise exception 'Unsupported embedding model' using errcode='22023';
  end if;
  result := public.phase_e_ingest_v1(p_candidate,p_job,p_source_type,p_source_key,p_source_ref,
    p_revision,p_observed_at,p_fresh_until,p_chunks,p_model);
  select jsonb_agg(encode(sha256(convert_to(c.value->>'body','UTF8')),'hex'))
    into digests from jsonb_array_elements(p_chunks) c(value);
  if not (result->>'current')::boolean or (p_fresh_until is not null and p_fresh_until <= clock_timestamp())
    or public.phase_e_missing_embeddings_v1(p_candidate,p_job,digests) <> '[]'::jsonb then
    raise exception 'Evidence or embedding cache changed during intake' using errcode='40001';
  end if;
  return result;
end;
$$;
revoke all on function public.phase_e_ingest_indexed_v1(bigint,bigint,text,text,text,text,timestamptz,timestamptz,jsonb,text)
  from public,anon,authenticated,service_role;
grant execute on function public.phase_e_ingest_indexed_v1(bigint,bigint,text,text,text,text,timestamptz,timestamptz,jsonb,text)
  to authenticated;
commit;
