-- Production proposal for vectorhire-prod. Execute only with explicit approval.
-- This is an operational script, not an automatically applied migration.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Close client API privileges across the current dedicated recruiting schema.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- Table-level REVOKE does not remove separately granted column privileges.
DO $containment$
DECLARE
    relation record;
BEGIN
    FOR relation IN
        SELECT c.relname, string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum) AS columns
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
        GROUP BY c.oid, c.relname
    LOOP
        EXECUTE format(
            'REVOKE SELECT (%2$s), INSERT (%2$s), UPDATE (%2$s), REFERENCES (%2$s)
             ON TABLE public.%1$I FROM PUBLIC, anon, authenticated',
            relation.relname, relation.columns
        );
    END LOOP;
END
$containment$;

REVOKE EXECUTE ON FUNCTION public.rls_auto_enable()
    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.import_dataset_atomic(text, text, text, jsonb)
    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.match_candidates_to_job(vector, double precision, integer)
    FROM PUBLIC, anon, authenticated;

DROP POLICY "Allow insert access to agent_evaluation_traces" ON public.agent_evaluation_traces;
DROP POLICY "Allow read access to agent_evaluation_traces" ON public.agent_evaluation_traces;
DROP POLICY "Allow update access to agent_evaluation_traces" ON public.agent_evaluation_traces;
DROP POLICY "Allow all on candidate_timeline" ON public.candidate_timeline;
DROP POLICY "Allow all on candidates" ON public.candidates;
DROP POLICY "Allow all on dataset_uploads" ON public.dataset_uploads;
DROP POLICY "Allow all on email_logs" ON public.email_logs;
DROP POLICY "Allow all on interviews" ON public.interviews;
DROP POLICY "Allow all on job_descriptions" ON public.job_descriptions;
DROP POLICY "Allow all on job_match_results" ON public.job_match_results;
DROP POLICY "Allow insert access to sourced_prospects" ON public.sourced_prospects;
DROP POLICY "Allow read access to sourced_prospects" ON public.sourced_prospects;
DROP POLICY "Allow update access to sourced_prospects" ON public.sourced_prospects;

-- Abort before commit if inherited, column-level or definer privileges survive.
DO $verify$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(role_name)
        WHERE n.nspname = 'public' AND (
            (c.relkind IN ('r', 'p', 'v', 'm', 'f') AND (
                has_table_privilege(r.role_name, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
                OR has_any_column_privilege(r.role_name, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
            ))
            OR (c.relkind = 'S' AND has_sequence_privilege(r.role_name, c.oid, 'USAGE,SELECT,UPDATE'))
        )
    ) OR EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        CROSS JOIN (VALUES ('anon'), ('authenticated')) AS r(role_name)
        WHERE n.nspname = 'public' AND (p.prosecdef OR p.proname IN (
            'rls_auto_enable', 'import_dataset_atomic', 'match_candidates_to_job'
        )) AND has_function_privilege(r.role_name, p.oid, 'EXECUTE')
    ) THEN
        RAISE EXCEPTION 'C1 assertion failed. Client privileges remain in the public schema.';
    END IF;
END
$verify$;

COMMIT;
