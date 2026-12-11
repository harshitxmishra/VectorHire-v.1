begin;
create function workspace_internal.phase_e_authorize_resume_v1(p_candidate bigint,p_job bigint,p_document uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog as $$
declare
  workspace uuid := workspace_internal.phase_e_scope(p_candidate,p_job);
begin
  perform workspace_internal.assert_recruitment_writer_v1(workspace,auth.uid(),true);
  if not exists (select 1 from workspace_internal.evidence_fixture_workspaces f where f.workspace_id=workspace) then
    raise exception 'Fixture workspace required' using errcode='42501';
  end if;
  if not exists (
    select 1 from workspace_internal.candidate_documents d
    where d.workspace_id=workspace and d.candidate_id=p_candidate and d.id=p_document
      and d.kind='resume' and d.revoked_at is null
    for share
  ) then
    raise exception 'Resume document unavailable' using errcode='P0002';
  end if;
  return workspace_internal.t2c_authorize_document_link(p_candidate,p_document);
end;
$$;

create function public.phase_e_authorize_resume_v1(p_candidate bigint,p_job bigint,p_document uuid)
returns boolean language sql security invoker set search_path = pg_catalog
as $$ select workspace_internal.phase_e_authorize_resume_v1($1,$2,$3) $$;

revoke all on function workspace_internal.phase_e_authorize_resume_v1(bigint,bigint,uuid),
  public.phase_e_authorize_resume_v1(bigint,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function workspace_internal.phase_e_authorize_resume_v1(bigint,bigint,uuid),
  public.phase_e_authorize_resume_v1(bigint,bigint,uuid) to authenticated;

create function public.phase_e_ingest_resume_v1(
  p_candidate bigint,p_job bigint,p_source_type text,p_source_key text,p_source_ref text,p_revision text,
  p_observed_at timestamptz,p_fresh_until timestamptz,p_chunks jsonb,p_model text,p_document uuid
) returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
begin
  if p_source_type is distinct from 'resume' or p_source_key is distinct from ('document:' || p_document::text)
    or p_document is null then
    raise exception 'Invalid resume provenance' using errcode='22023';
  end if;
  perform workspace_internal.phase_e_authorize_resume_v1(p_candidate,p_job,p_document);
  return public.phase_e_ingest_indexed_v1(p_candidate,p_job,p_source_type,p_source_key,p_source_ref,p_revision,
    p_observed_at,p_fresh_until,p_chunks,p_model);
end;
$$;
revoke all on function public.phase_e_ingest_resume_v1(bigint,bigint,text,text,text,text,timestamptz,timestamptz,jsonb,text,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.phase_e_ingest_resume_v1(bigint,bigint,text,text,text,text,timestamptz,timestamptz,jsonb,text,uuid)
  to authenticated;
commit;
