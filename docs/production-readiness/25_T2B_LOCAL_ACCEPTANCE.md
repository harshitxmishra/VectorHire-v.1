# T2b local acceptance · Related recruitment reads

## Decision

Phase I, consolidated T1 and T2a are accepted as LOCAL PASS. T2b is accepted as LOCAL PASS. See [the consolidated foundation report](26_FOUNDATIONS_LOCAL_ACCEPTANCE.md) for T2c–T4. C1 remains PARTIAL. Hosted staging and GitHub publication are pending. Production promotion remains restricted and the schema freeze is in effect.

The original Dashboard and Analytics used `useAppData` to fetch all available candidates, job descriptions and interviews plus a recent timeline. It computed counts and distributions in the browser. Secondary fetch failures could appear as empty datasets, the UI labeled all jobs as open, and repeated navigation repeated the four requests. PostgREST row caps could undercount the actual workspace. The previous interview list also fetched the candidate directory and joined names in the browser. Historical match access was already restricted by Phase I, so T2b preserves that restriction.

## Scope and files

- `supabase/migrations/20261210135115_workspace_domain_reads.sql` attaches scoped read policies to interviews and candidate timelines and maintains restrictive write policies. The migration checks the T1c validated composite foreign keys before replacing either full hold. Job detail adds grants for requirements only. Two invoker RPCs expose paged read models and aggregate metrics. No application data is rewritten.
- `backend/src/recruitment-reads/` owns the read-side controller, DTO validation and projections. It consumes the published database contracts without importing legacy write services or queue producers. It and the T2a candidate repository share the verified-session client under `backend/src/common/workspace-read-client.ts`. The client uses the publishable key and JWT, never an unrestricted server credential.
- `lib/repositories/recruitment-read-contract.ts`, `lib/hooks/use-workspace-read.ts`, `components/recruitment/recruitment-reads.tsx` and the Dashboard, Analytics, job directory/detail, and interview pages use versioned reads. Candidate detail loads its timeline on expansion. Loading, error, retry, empty and beyond-end states are distinct. Development against loopback fixtures retains the legacy UI through `?legacy=1`. Production-mode guards still deny the new API, and the remaining legacy consumers stay behind their existing guards.
- The SQL rehearsal runs through the ordered T1/T2a chain in CI. The new Nest integration fixture verifies the versioned API against a synthetic HTTP backend. No connector operation executes.

## Query matrix extension

All routes below use the existing Next gateway and Nest membership guard. The table counts candidate-domain database round trips after auth. The existing proxy and Nest can each do an Auth request and a membership request, so the browser path adds up to four authorization calls per API request. Neither layer caches workspace authorization.

| UI | Nest and database path | Projection and join | Pagination, count and failures |
| --- | --- | --- | --- |
| Job descriptions | `GET /api/v1/recruitment-reads/jobs` → `jobs` → `recruitment_page_v1('jobs', …)` | ID, title, creation time. Workspace predicate and RLS. No join. | One DB call. Literal case-insensitive title search, date descending then ID ascending. Exact filtered count and rows from one statement. |
| Job detail and matching availability | `GET /api/v1/recruitment-reads/jobs/:id` → `job` → projected PostgREST lookup | List projection plus requirements from the verified workspace and job ID. Explicit versioned-results-required status. No match-table query, grant, score, candidate count or narrative. | One DB call, no per-candidate reads. Wrong or missing ID returns 404. Phase E versioned evidence and T4 job ownership gate durable match rankings. |
| Interview records | `GET /api/v1/recruitment-reads/interviews` → `interviews` → paged RPC | ID, candidate ID, scheduled timestamp, duration and recorded status. T1c composite key binds the parent workspace. Optional candidate ID is validated against the visible candidates in the same RPC. No candidate full-list fetch, calendar IDs, join URLs or interviewer identifiers. | One DB call. Optional status and candidate, exact count, scheduled date descending then ID ascending. Candidate links defer detail requests to user navigation. |
| Dashboard activity and candidate timeline | `GET /api/v1/recruitment-reads/timeline` → `timeline` → paged RPC | ID, candidate ID, creation time and event type. Same parent authorization and composite key. Client maps known event types to neutral recorded activity labels and uses a generic label for others. Raw titles, bodies and metadata stay withheld. | One DB call when the panel expands. Date descending then ID ascending. A missing, foreign or unassigned requested parent yields 404. No per-event candidate query. |
| Dashboard and Analytics | `GET /api/v1/recruitment-reads/overview` → `overview` → `recruitment_overview_v1()` | Aggregate candidate stages, CGPA, validated scores, job count, recorded interview counts and top 12 colleges. No personal rows or joins across private data. The one-row aggregate CTEs combine in one snapshot. | One DB call per opened view, zero child requests on initial render. Two candidate scans, one job scan and one interview scan. No cross-page client cache. Activity is a separate intentional request. |

The page API bounds offset to 1,000 pages and size to 100. Invalid inputs return 400 at the API and are rejected by the RPC when called directly. Unauthorized workspace returns 403. Unexpected database or DTO failures return generic 503, and responses are uncached. Offset ordering is stable for tied values within a snapshot. Concurrent changes can shift rows between requests.

Candidate stage counts describe current recorded status. Hire rate is hired divided by visible candidates, with no rate for an empty workspace. CGPA averages recorded values above zero through ten, excluding the legacy zero default. The AI average and buckets use only the T2a validated score column and retain genuine zeroes. A workspace without eligible evaluations has a null average. Interview metrics refer to recorded status and the next 168 hours, with no assertion about booking or delivery. Job totals count descriptions and do not imply an open/closed state.

## Reproducible database evidence

```sh
npm install --prefix /path/to/tools --save-exact @electric-sql/pglite@0.6.3 @electric-sql/pglite-pgvector@0.1.3
node scripts/check-workspace-tenant-enforcement.cjs /path/to/tools --domain-reads
```

For the native Windows relational rehearsal, add `--native-windows` and install `pg` and `@embedded-postgres/windows-x64` in the tools directory. The runner also executes T2a and uses 1,201 scoped candidates, 1,201 jobs, 1,100 interviews, 20 synthetic colleges, a second workspace, quarantined records and a historical match. Both database mechanisms passed.

| Engine | Legacy-shaped four transfers | New one-round-trip overview | Inner SQL execution times from EXPLAIN |
| --- | --- | --- | --- |
| PostgreSQL 17.12 native | 1,741,919 JSON bytes, 42.3 ms | 1,032 JSON bytes, 6.8 ms | Overview 3.735 ms, jobs page 1.753 ms, interviews 1.458 ms, timeline 1.058 ms, job detail 0.520 ms |
| PGlite with full pgvector migrations | 1,826,389 JSON bytes, 69.9 ms | 1,032 JSON bytes, 8.6 ms | Overview 7.913 ms, jobs page 3.188 ms, interviews 2.120 ms, timeline 0.365 ms, job detail 0.207 ms |

The native job page sent 1,708 JSON bytes, interview page 2,414, and single-row candidate timeline 118. The candidate aggregate used the existing workspace index and job detail the primary key. Jobs and interviews used sequential scans in the single-workspace-heavy fixture. The small timeline also used sequential scans. The ordered jobs and interview pages used bounded top-N sorts. The harness prints `EXPLAIN (ANALYZE, BUFFERS)` for each shape. No new index, cache or materialized view was introduced.

The older transfer sample is a scoped, local reproduction of the query shapes before browser aggregation and Data API caps. Elapsed values include local driver work and do not include HTTP or browser timing. The benchmark does not establish a hosted latency or SLA. Recheck plans with representative workspace distributions and deep pages on isolated staging.

## Regression and tooling

- Database verification covered T2a regressions, list field grants, anonymous and suspended/revoked memberships, quarantined rows, wrong workspace and mismatched parents, historical score/match exclusion, exact totals beyond the end, stable ties, literal search and the 12-college bound. PostgreSQL and Nest HTTP evidence are independent. The new HTTP fixture also covers response field stripping, malformed and failed database responses, the production hold and consistent client errors.
- Root regression passed 212 tests across 35 files. Backend passed 291 across 47 files at default parallelism. One HTTP test was added. No tests or coverage were removed. Root route types, TypeScript, Nest production build and Actionlint passed.
- The original workspace HTTP test passed in the baseline all-worker run in 1.223 seconds. The existing Supertest pattern opened and closed five listeners for five requests in a loopback reproduction. The revised fixture binds one loopback listener and closes it in `finally`, verified as one open/close. It passed in 3.019 seconds during parallel checks and 0.263 seconds in a focused run. The original five-second timeout was not reproduced. Competing builds and repeated listener setup are plausible contributors. The timing varies with host load and the exact original cause remains unproven. The timeout and project concurrency settings remain intact.
- Next 16.2.9 default Turbopack production build passed from fresh Windows checkouts with in-tree dependencies for both the accepted T2a baseline and the T2b code tip. The earlier worktree-level node_modules junction resolved outside the configured Turbopack root. Reusing the already-built standalone checkout reproduced a missing webpack-lib module before compilation. A fresh checkout and frozen install recovered the default build without changing product configuration. A separate T2b webpack build also passed. Linux Node 22, repeat standalone builds and artifact relocation remain outside this verification. [Turbopack root documentation](https://nextjs.org/docs/app/api-reference/config/next-config-js/turbopack) · [Windows standalone rebuild issue](https://github.com/vercel/next.js/issues/82157)

## Hosted gates and recovery

Stage only in an approved isolated project with synthetic data. Verify JWT and PostgREST role/column grants, active and revoked memberships, a two-workspace browser flow, query volumes, timeline labels and scope after cache navigation. Recheck deployment-only client access, Linux containers and GitHub-hosted checks. None of these hosted gates is closed by the local results.

T2c still owns export, documents and signed attachments, datasets and signed offer reads. T3 owns writes and T4 owns workers and external effects. Phase E owns versioned matching and evidence. Preserve the Scrini-inspired product plan and modular-monolith boundaries.

For a failed staging transaction, roll it back and keep the recruiting hold. For an applied staging change, keep the new endpoints denied and use the prior restricted artifact. If privileges must be reverted, revoke authenticated EXECUTE on the two T2b RPCs, revoke the new job requirements and interview/timeline column grants, and restore the restrictive `ownership_migration_hold` for interviews and timelines before removing the T2b read policies. Preserve ownership, records and Phase I/T2a safeguards. Production is outside the scope of the rollback.

The local engineering commits after `0b6ef99` are `59f2a8d` for database reads and verification, `f8c8006` for the API and HTTP fixture, `07b583e` for the UI and `6088daf` for the workspace test lifecycle. The private publication delta records the exact final proposed range.
