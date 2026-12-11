# T2a local acceptance · Candidate reads

## Decision and scope

Phase I and consolidated T1 are LOCAL PASS and accepted. T2a is accepted as LOCAL PASS. [T2b evidence](25_T2B_LOCAL_ACCEPTANCE.md) records the follow-up Turbopack and workspace HTTP investigations. C1 remains PARTIAL. Hosted staging and GitHub publication are pending. Production remains restricted and the schema freeze is in effect.

The legacy directory used a broad projection containing evaluation JSON and resume references. Score sorting and filtering required the entire database result in Node.js. When the exact count exceeded PostgREST’s returned rows, Phase I correctly refused to rank the incomplete set. The new directory computes the score, ranking and count in PostgreSQL and returns a bounded projection.

## Implementation and query matrix

| Operation | Frontend and gateway | Nest controller and repository | Database and selected fields | Authorization, results and failure behavior |
| --- | --- | --- | --- | --- |
| List | `app/candidates/page.tsx` renders `CandidateDirectory`, calling same-origin `GET /api/v1/candidate-directory` through `fetchWithAuth`. Next proxy checks workspace membership and rewrites to Nest. | `CandidateReadController.list` validates query inputs. `CandidateReadRepository.list` calls the directory RPC with the verified session and workspace. | `candidate_directory_v1` returns ID, name, email, college, branch, status, assessment scores, creation date and validated AI score. The exact filtered count and page share a statement snapshot. | Nest independently verifies membership. PostgreSQL resolves it again and applies workspace RLS. One candidate DB call, two inner scans for count and page, no per-candidate reads. Bad inputs return 400, denied workspace access returns 403, and unexpected storage errors return a generic 503. The UI distinguishes loading, error, empty results and an out-of-range page. |
| Detail | `app/candidates/[id]/page.tsx` renders `CandidateDetailView` and requests `GET /api/v1/candidate-directory/:id` through the same gateway. | `CandidateReadController.detail` validates the identifier. `CandidateReadRepository.detail` selects the DTO column list and constrains both workspace and ID. | One indexed candidate lookup. It adds CGPA, GitHub and resume processing status to the list projection. No resume text, document URL, tokens, raw evaluations, timeline, interviews or provider data. | Same active membership and RLS requirements. A missing, foreign or unassigned ID yields the same 404. A database failure yields 503. The view displays an unavailable score explicitly and preserves a genuine zero. |

`backend/src/candidates/candidates.module.ts` registers the new boundary. `lib/repositories/candidate-read-contract.ts` defines route and sort names and DTOs. The repository validates and strips unexpected response fields. Success responses are private and uncached. The API reports repository errors by operation and code, without logging candidate values. Browser requests abort on navigation. The same-origin path has up to five Supabase requests at steady state: two identity/membership calls each at the proxy and Nest, plus one candidate call. Direct Nest has three. This keeps both existing auth boundaries. Measure gateway overhead in staging before changing either guard.

The migration `20261210131800_candidate_read_projection.sql` adds only the candidate read projection, its authenticated column grants, the invoker RPC and an internally maintained score. A trigger derives the score on insert or evaluation update, including repair if a writer tries to set the derived field directly. The backfill updates only the derived column. The validator mirrors the Phase I v2 evaluation contract, with required stage evidence, claim checks and verdict thresholds. Original values and ownership remain intact. A v1 or invalid evaluation yields null. Null scores sort last in both directions and are excluded by numeric score filters. The structural validator relies on the existing trusted evaluation writer. Evidence replay and versioned provenance remain Phase E work.

Search is case-insensitive, literal substring matching over name, email, college and branch. The query supports status, college and optional score bounds and sorts by date, name, recorded coding score, validated score or ID. Sort fields and directions are allowlisted. Stable ID tie-breaking resolves equal values. Offset supports numbered pages with a maximum size of 100 and page number of 1,000. Exact totals describe all matched rows. Deep offsets cost more, and concurrent changes can move rows between successive page requests. Reassess cursor pagination if stable traversal across changing snapshots becomes a product requirement.

Legacy directory and dossier components remain accessible with `?legacy=1` in opted-in development against loopback fixtures. The hosted route hold applies to the new API too. The portfolio and synthetic preview retain their existing routes.

## Local query evidence

The runner seeds 1,200 assigned candidates in the selected workspace, 600 eligible v2 evaluations, 600 historical v1 evaluations and 4,000 additional quarantined candidates. The underlying table also has the earlier tenant fixtures. The comparison captures a scoped, legacy-shaped full transfer and the new filtered page. It uses synthetic JSON payload bytes and single local runs without HTTP. Differences in query shape and runtime load rule out a production speedup claim.

| Run | Legacy-shaped transfer | New filtered page | Exact RPC inner SQL plan | Scoped detail plan |
| --- | --- | --- | --- | --- |
| PostgreSQL 17.12, native relational chain | 1,200 rows, 677,587 bytes, 93.3 ms | 20 rows, 4,660 bytes, 33.0 ms | 19.758 ms | 9.925 ms |
| PGlite, full ordered pgvector chain | 1,200 rows, 675,187 bytes, 166.1 ms | 20 rows, 4,600 bytes, 27.5 ms | 30.731 ms | 1.126 ms |

The plan for the actual RPC inner SQL used `candidates_workspace_key` for both scans and a 27 kB top-N sort. Detail used the primary-key index plus the workspace check. No additional index was warranted by this corpus. Substring search still scans rows inside the selected workspace. Rehearse common and deep pages in a larger isolated hosted corpus, observe migrations and lock durations, and revisit text indexing if that load warrants it.

```sh
npm install --prefix /path/to/tools --save-exact @electric-sql/pglite@0.6.3 @electric-sql/pglite-pgvector@0.1.3
node scripts/check-workspace-tenant-enforcement.cjs /path/to/tools --candidate-reads
```

For native Windows, the same harness uses `--native-windows` with `pg` and `@embedded-postgres/windows-x64` installed at the supplied tool path.

## Acceptance evidence

- Both SQL rehearsals passed. They cover correct scores and counts, malformed and unsupported evidence, preservation of original scores, manual derived-score overwrite, invalid pagination, tied ordering, empty pages, literal search, status/college/score filters, raw field denial, anonymous and suspended membership denial, cross-workspace and unassigned denial, and migration replay. Native PostgreSQL also verified the T1 ownership row-lock race.
- The Nest HTTP fixture exercises runtime routes, real framework auth/serialization and fake Supabase HTTP responses, including request credentials and workspace selection, missing and foreign records, revoked membership, invalid inputs, response field stripping, a valid zero score, database failures and the production-mode hold.
- Root Vitest passed 212 tests across 35 files. Backend Vitest passed 290 tests across 46 files with two workers. An earlier parallel run hit the existing workspace HTTP test’s five-second timeout. It passed on the full rerun.
- T1c’s backend count went from 290 to 289 when `backend/test/health.service.spec.ts` replaced three table-probe cases with two data-free readiness RPC cases in `f2b3c71`. The combined test covers invalid responses and rejected calls. T2a adds one HTTP test, bringing the suite to 290.
- Root type generation and TypeScript, the Nest production build, and Actionlint passed. Next 16.2.9 production build passed with webpack. Default Turbopack rejected the Windows worktree dependency junction because it resolves outside the project root. GitHub CI still uses the default build on a normal checkout.
- Unverified here: browser-driven end-to-end flow with hosted Supabase, real PostgREST and JWT behavior, hosted migration lock time, realistic tenant volumes, and GitHub-hosted CI. PostgreSQL and Nest HTTP were verified independently using synthetic data.

## Staging, dependencies and recovery

In an approved isolated Supabase project, replay the ordered migrations, compare the T1/T2 catalog and role grants, and verify the two-workspace matrix through real Auth and PostgREST. Include direct table restrictions, score/count parity, cached and revoked sessions, gateway latency and read-only UI states. Verify capability rollout independently of the current global recruiting hold.

T2b owns the job, timeline, matches, interview and dashboard reads. T2c owns export, documents, datasets, signed links and offers. T3 and T4 still own write authorization and asynchronous effects. T1 and T2a do not complete whole-application tenant isolation.

If staging fails, keep the application and new endpoints restricted. Roll back an uncommitted migration in the same transaction. After an approved staging rollout, disable the new endpoints and revert to the prior restricted artifact if needed. If privileges must be removed, revoke authenticated EXECUTE on `candidate_directory_v1` and only the authenticated candidate-column grants introduced by T2a, preserving T1c’s original minimal grants. Preserve evaluation payloads, ownership and audit history, and prefer a forward correction. Do not switch back to unscoped reads or restore a permissive database policy. No database changes are authorized for production.

## Review commits

The integrated baseline is `d588dfb`. Database implementation and executable rehearsal are in `d80b762`. Application and HTTP coverage are in `d92091a`. The private operator package enumerates the final exact public proposal range and its approval gates. The original checkout and recovery references are preserved.
