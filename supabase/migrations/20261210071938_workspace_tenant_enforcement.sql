begin;

-- Refuse to install policies under a role graph that can bypass them.
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_roles client
    join pg_catalog.pg_roles privileged on privileged.rolsuper or privileged.rolbypassrls
    where client.rolname in ('anon', 'authenticated')
      and pg_catalog.pg_has_role(client.oid, privileged.oid, 'MEMBER')
  ) then
    raise exception 'A client role can inherit an RLS-bypassing role';
  end if;
end;
$$;

-- Defaults for objects created by this migration owner in public. Global and
-- other creators' defaults require separate catalog review.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;

grant select (id, name, status) on public.workspaces to authenticated;
grant select (user_id, workspace_id, role, status) on public.workspace_memberships to authenticated;

drop policy if exists own_active_membership on public.workspace_memberships;
create policy own_active_membership on public.workspace_memberships for select to authenticated
  using (user_id = (select auth.uid()) and status = 'active'
    and (select auth.jwt()->>'is_anonymous') is distinct from 'true');

drop policy if exists own_active_workspace on public.workspaces;
create policy own_active_workspace on public.workspaces for select to authenticated
  using (status = 'active' and exists (
    select 1 from public.workspace_memberships m
    where m.workspace_id = workspaces.id and m.user_id = (select auth.uid()) and m.status = 'active'
  ));

-- An untrusted selector is accepted only after checking the request subject's
-- active membership. SECURITY INVOKER preserves both membership policies.
create or replace function workspace_internal.selected_read_workspace()
returns uuid
language sql
stable
security invoker
set search_path = pg_catalog
as $$
  with selector as (
    select nullif(current_setting('request.headers', true), '')::jsonb->>'x-workspace-id' as value
  )
  select w.id
  from selector
  join public.workspaces w on w.id = case
    when selector.value ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then selector.value::uuid
  end
  join public.workspace_memberships m on m.workspace_id = w.id
  where w.status = 'active' and m.status = 'active' and m.user_id = (select auth.uid())
$$;

revoke all on function workspace_internal.selected_read_workspace() from public, anon, authenticated, service_role;
grant usage on schema workspace_internal to authenticated;
grant execute on function workspace_internal.selected_read_workspace() to authenticated;

-- Only a bounded candidate/job projection is opened. Keep restrictive write
-- holds separately so an accidental future grant cannot enable mutations.
do $$
declare
  resource text;
begin
  foreach resource in array array['candidates', 'job_descriptions'] loop
    execute format('drop policy if exists ownership_migration_hold on public.%I', resource);
    execute format('drop policy if exists t1c_read_boundary on public.%I', resource);
    execute format('drop policy if exists t1c_member_read on public.%I', resource);
    execute format('create policy t1c_read_boundary on public.%I as restrictive for select to anon, authenticated using
      (workspace_id is not null and workspace_id = (select workspace_internal.selected_read_workspace()))', resource);
    execute format('create policy t1c_member_read on public.%I for select to authenticated using (true)', resource);
    execute format('drop policy if exists t1c_hold_insert on public.%I', resource);
    execute format('drop policy if exists t1c_hold_update on public.%I', resource);
    execute format('drop policy if exists t1c_hold_delete on public.%I', resource);
    execute format('create policy t1c_hold_insert on public.%I as restrictive for insert to anon, authenticated with check (false)', resource);
    execute format('create policy t1c_hold_update on public.%I as restrictive for update to anon, authenticated using (false) with check (false)', resource);
    execute format('create policy t1c_hold_delete on public.%I as restrictive for delete to anon, authenticated using (false)', resource);
  end loop;
end;
$$;

grant select (id, workspace_id, created_at, status) on public.candidates to authenticated;
grant select (id, workspace_id, created_at, title) on public.job_descriptions to authenticated;

-- Keep 0002's canonical columns alongside master-schema history. Preserve the
-- old narrative and never synthesize an assessment from legacy text.
alter table public.job_match_results
  add column if not exists matched_skills text[],
  add column if not exists experience_match text,
  add column if not exists education_match text,
  add column if not exists recommendation text,
  add column if not exists evaluated_at timestamptz;

do $$
declare
  column_spec record;
begin
  for column_spec in select * from (values
    ('matched_skills', 'text[]'::regtype),
    ('experience_match', 'text'::regtype),
    ('education_match', 'text'::regtype),
    ('recommendation', 'text'::regtype),
    ('evaluated_at', 'timestamp with time zone'::regtype)
  ) as expected(column_name, column_type)
  loop
    if not exists (
      select 1 from pg_attribute where attrelid = 'public.job_match_results'::regclass
        and attname = column_spec.column_name and atttypid = column_spec.column_type and not attisdropped
    ) then
      raise exception 'Unexpected job-match column type for %', column_spec.column_name;
    end if;
  end loop;

  if exists (select 1 from pg_attribute where attrelid = 'public.job_match_results'::regclass
    and attname = 'reasoning' and not attisdropped) then
    alter table public.job_match_results alter column reasoning drop not null;
  end if;
end;
$$;

alter table public.job_match_results
  alter column matched_skills drop default,
  alter column evaluated_at drop default,
  drop constraint if exists job_match_canonical_shape,
  add constraint job_match_canonical_shape check (
    num_nonnulls(matched_skills, experience_match, education_match, recommendation, evaluated_at) in (0, 5)
  );

do $$
declare
  target record;
begin
  for target in
    select c.conrelid::regclass as relation, c.convalidated, expected.constraint_name
    from (values
        ('candidates', 'candidates_ws_dataset_id_fk'),
        ('interviews', 'interviews_ws_candidate_id_fk'),
        ('offer_letters', 'offer_letters_ws_candidate_id_fk'),
        ('candidate_timeline', 'candidate_timeline_ws_candidate_id_fk'),
        ('workflow_audit_logs', 'workflow_audit_logs_ws_candidate_id_fk'),
        ('email_logs', 'email_logs_ws_candidate_id_fk'),
        ('job_match_results', 'job_match_results_ws_candidate_id_fk'),
        ('job_match_results', 'job_match_results_ws_job_description_id_fk'),
        ('agent_evaluation_traces', 'agent_evaluation_traces_ws_candidate_id_fk'),
        ('agent_evaluation_traces', 'agent_evaluation_traces_ws_job_description_id_fk'),
        ('sourced_prospects', 'sourced_prospects_ws_candidate_id_fk'),
        ('sourced_prospects', 'sourced_prospects_ws_job_description_id_fk')
    ) as expected(table_name, constraint_name)
    left join pg_constraint c on c.conrelid = to_regclass(format('public.%I', expected.table_name))
      and c.conname = expected.constraint_name and c.contype = 'f'
  loop
    if target.relation is null then
      raise exception 'Missing required workspace foreign key %', target.constraint_name;
    end if;
    if not target.convalidated then
      execute format('alter table %s validate constraint %I', target.relation, target.constraint_name);
    end if;
  end loop;
end;
$$;

-- Deployment-specific views may bypass underlying RLS. Require explicit
-- operator review rather than silently changing or adopting an unknown view.
do $$
begin
  if exists (
    with recursive relations(oid) as (
      select c.oid from pg_class c where c.relnamespace = 'public'::regnamespace
        and c.relname in ('workspaces', 'workspace_memberships', 'candidates', 'job_descriptions',
          'dataset_uploads', 'interviews', 'offer_letters', 'job_match_results', 'email_logs',
          'candidate_timeline', 'workflow_audit_logs', 'sourced_prospects',
          'agent_evaluation_traces', 'ai_evaluation_cache', 'github_intelligence_cache')
      union
      select rw.ev_class from relations r
        join pg_depend d on d.refobjid = r.oid and d.refclassid = 'pg_class'::regclass and d.classid = 'pg_rewrite'::regclass
        join pg_rewrite rw on rw.oid = d.objid
    )
    select 1 from relations r join pg_class c on c.oid = r.oid
    where c.relkind in ('v', 'm')
      and (has_any_column_privilege('anon', c.oid, 'SELECT') or has_any_column_privilege('authenticated', c.oid, 'SELECT'))
  ) then
    raise exception 'An exposed dependent view requires explicit tenant review';
  end if;

  if to_regclass('storage.objects') is not null or to_regclass('storage.buckets') is not null then
    if (
      select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'storage' and c.relname in ('objects', 'buckets') and c.relrowsecurity
    ) <> 2 then
      raise exception 'The storage bucket and object catalogs must both enforce RLS';
    end if;
    execute $policy$update storage.buckets set public = false where id = 'documents' and public$policy$;
    execute 'drop policy if exists t1c_documents_bucket_hold on storage.buckets';
    execute $policy$create policy t1c_documents_bucket_hold on storage.buckets as restrictive
      for all to anon, authenticated using (id <> 'documents') with check (id <> 'documents')$policy$;
    execute 'drop policy if exists t1c_documents_hold on storage.objects';
    execute $policy$create policy t1c_documents_hold on storage.objects as restrictive
      for all to anon, authenticated using (bucket_id <> 'documents') with check (bucket_id <> 'documents')$policy$;
  end if;
end;
$$;

-- Readiness should never need a key or grant that can fetch recruiting records.
create or replace function public.workspace_data_ready()
returns boolean language sql stable security invoker set search_path = pg_catalog
as $$ select true $$;

revoke all on function public.workspace_data_ready() from public, anon, authenticated, service_role;
grant execute on function public.workspace_data_ready() to anon, authenticated, service_role;

commit;
