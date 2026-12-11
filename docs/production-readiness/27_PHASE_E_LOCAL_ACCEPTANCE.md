# Phase E local acceptance and staging verification

The local slice uses immutable evidence versions and pinned, extractive evaluations. The embedding cache is keyed by workspace, chunk digest and model version. Equal writes deduplicate. Conflicting or invalid vectors fail atomically. A workspace admin can invalidate a derived entry for one model through the fixture route. Every matching chunk in that workspace loses that model's vector until a valid replay of current, fresh evidence rebuilds it. Evidence and reviews remain intact. There is no automatic retry or provider call. The upgrade preserves valid legacy vectors and removes legacy derived entries with invalid values or MiniLM padding.

The database-backed Nest test reads `lib/workspaces/access.ts` from local Git, ingests it with its pinned revision for a synthetic candidate, and uses it in a rubric evaluation and review. The test connects Nest to isolated PGlite via a test-only Auth/PostgREST adapter. The local vector tests use deterministic fixture vectors. The test makes no repository API or embedding provider calls.

## Reproduce locally

```sh
npm install --prefix /path/to/local-test-tools --save-exact @electric-sql/pglite@0.6.3 @electric-sql/pglite-pgvector@0.1.3
VECTORHIRE_PHASE_E_SQL_TOOLS=/path/to/local-test-tools npm --prefix backend test -- test/integration/evidence-postgres.integration.spec.ts
node scripts/check-workspace-tenant-enforcement.cjs /path/to/local-test-tools --phase-e --phase-e-extensions
```

## Isolated staging checklist

Run this checklist only after the owner approves an isolated project, its migration batch and synthetic writes.

1. Confirm the staging project reference against both the database connection and Auth URL. Use a fresh synthetic baseline, keep production keys and connectors absent, then apply the ordered migrations through `evidence_embedding_lifecycle`. Confirm pgvector's namespace, the applied versions, private evidence tables with RLS enabled, and that `workspace_internal` is outside the exposed schemas. Record effective function grants for `anon`, `authenticated` and `service_role`. [Supabase Data API security](https://supabase.com/docs/guides/api/securing-your-api)
2. Seed two workspaces with distinct synthetic Auth users, candidate and job records. Enable fixture intake for those two workspaces only. Give A an admin membership and B a recruiter membership. Sign in to staging Auth with each test account and use its bearer session and the staging publishable key. See the repository's SQL rehearsal for the exact synthetic request shapes.
3. From a shell using the A session, confirm PostgREST resolves the selected workspace. Then run the same request with no session, with B's session and A's workspace header, and targeting B's candidate with A's session. Require no evidence in each denied response. Verify private tables cannot be read directly and that the service role has no execute grant on these fixture RPCs.

   ```sh
   curl -sS "$STAGING_URL/rest/v1/rpc/phase_e_candidate_evidence_v1" \
     -H "apikey: $STAGING_PUBLISHABLE_KEY" -H "Authorization: Bearer $STAGING_A_JWT" \
     -H "x-workspace-id: $FIXTURE_A_WORKSPACE" -H 'Content-Type: application/json' \
     --data "{\"p_candidate\":$FIXTURE_A_CANDIDATE,\"p_job\":null,\"p_limit\":10}"
   ```

4. Seed current, partial and superseded fixture evidence through the checked RPCs. Reproduce a valid retrieval → rubric → evaluation → review and an empty finding. Verify partial and forged citations are rejected, superseded context cannot be submitted or reviewed, and B cannot read, cite or invalidate A's evidence. Invalidate and rebuild one fixture model entry and check that the other model and workspace still retrieve normally. Record only the commit, migration versions, synthetic operation outcomes, HTTP codes and SQLSTATEs. Keep tokens and evidence bodies out of the record.

Hosted Auth, real PostgREST request context and a production embedding provider remain separate verification gates. The existing recruiting hold and production schema freeze remain in effect.
