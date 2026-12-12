begin;

create index candidate_documents_abandoned_upload_idx
  on workspace_internal.candidate_documents(created_at,id) where storage_state='uploading';

-- Only synthetic fixture workspaces are eligible. A crashed upload must never
-- become readable; preserve its index and recover through the existing queue.
create function public.recover_abandoned_document_uploads_v1(p_limit integer default 20)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare doc workspace_internal.candidate_documents; recovered integer:=0;
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then
    raise exception 'Worker access required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Invalid recovery batch' using errcode='22023';
  end if;
  for doc in select d.* from workspace_internal.candidate_documents d
    where d.storage_state='uploading' and d.created_by is not null
      and d.created_at<clock_timestamp()-interval '1 hour'
      and exists(select 1 from workspace_internal.evidence_fixture_workspaces f where f.workspace_id=d.workspace_id)
    order by d.created_at,d.id limit p_limit for update of d skip locked
  loop
    insert into workspace_internal.async_jobs(workspace_id,requested_by,request_id,request_hash,kind,candidate_id,input)
      values(doc.workspace_id,doc.created_by,doc.id,
        sha256(convert_to(jsonb_build_array('document_cleanup',doc.candidate_id,doc.id)::text,'UTF8')),
        'document_cleanup',doc.candidate_id,jsonb_build_object('documentId',doc.id))
      on conflict(workspace_id,request_id) do nothing;
    if not exists(select 1 from workspace_internal.async_jobs j where j.workspace_id=doc.workspace_id
        and j.request_id=doc.id and j.kind='document_cleanup' and j.candidate_id=doc.candidate_id) then
      raise exception 'Cleanup request conflicts with existing work' using errcode='23505';
    end if;
    update workspace_internal.candidate_documents set storage_state='cleanup_pending',
      revoked_at=coalesce(revoked_at,clock_timestamp()) where id=doc.id;
    recovered:=recovered+1;
  end loop;
  return recovered;
end;
$$;
revoke all on function public.recover_abandoned_document_uploads_v1(integer) from public,anon,authenticated,service_role;
grant execute on function public.recover_abandoned_document_uploads_v1(integer) to service_role;

commit;
