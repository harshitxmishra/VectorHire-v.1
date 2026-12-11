# T1c local verification and consolidated T1 acceptance

## What changed

- [Tenant enforcement migration](../../supabase/migrations/20261210071938_workspace_tenant_enforcement.sql) validates 12 workspace-qualified foreign keys. It preserves existing assignments and quarantined records, adds a narrow authenticated read policy, verifies critical role and view assumptions, and restricts the documents bucket.
- [Workspace authorization](../../lib/workspaces/server-access.ts) uses the caller’s verified access token and a publishable key for membership queries. [Legacy database access](../../lib/supabase/client.ts) selects a service-role key exclusively for explicit development fixtures on loopback. Hosted recruiting routes remain behind the existing restrictions while T2–T4 scope their repositories and actions.
- [Health readiness](../../backend/src/health/health.service.ts) uses a data-free invoker RPC instead of reading candidate rows. This verifies database transport and RPC availability. It is one readiness signal.
- The [Next document adapter](../../lib/services/storage-service.ts) and [Nest document adapter](../../backend/src/storage/storage.service.ts) reject hosted upload, signing, and deletion operations while document authorization remains pending.
- [CI](../../.github/workflows/ci.yml) now has one contributor entry point and calls the [reusable infrastructure workflow](../../.github/workflows/ci-cd.yml). It uses frozen dependency resolution, synthetic settings, and the three workspace SQL checks. The Windows Rolldown binding is an optional dependency, so other platforms can select their own binding.

## Final local database authorization model

| Surface | Anonymous | Authenticated user | Privileged owner or recovery |
|---|---|---|---|
| Workspaces and memberships | Denied | Column-level access to eligible workspace metadata and the user’s own active memberships. Anonymous Auth subjects are denied. | Owner administers membership. T1a audit remains in force. |
| Candidate projection | Denied | Selected workspace plus active membership and an active workspace. Granted fields are `id`, `workspace_id`, `created_at`, and `status`. | Existing protected recovery access remains. |
| Job projection | Denied | Same workspace rules. Granted fields are `id`, `workspace_id`, `created_at`, and `title`. | Existing protected recovery access remains. |
| Full records, matches, traces, communications, caches, and other legacy tables | Held | T1b holds remain. Recruiter writes and owned sequences stay held, including on the two projected tables. | Verified assignments use the private operator routine. The platform service role retains bypass privileges, so normal application traffic must never use it. |
| Legacy import and vector-match RPCs | Denied | Denied | Retained only for authorized recovery. |
| Readiness RPC | Boolean response | Boolean response | Boolean response. |
| Documents bucket and objects | Held | Held. Local migration makes the existing documents bucket private. It aborts if only one managed storage catalog is present or either catalog lacks RLS. | Existing platform recovery access stays restricted by the operator. |

The selected-workspace policy uses the request header only as a selector. It resolves an active membership for the verified database subject using an invoker helper in the unexposed `workspace_internal` schema. Sensitive columns stay outside the candidate and job projections. These minimal grants are a local database result. Application read cutover and hosted exposure require their separate approval gates.

The migration revokes migration-owner per-schema defaults for client table, sequence, and function grants in `public`. It aborts if a client role can assume a bypass role or access an unexpected view transitively depending on the reviewed tables. Schema-level default revocations have limited scope. Hosted catalog review must cover global defaults, other creator roles, effective inherited grants, owners, exposed schemas, and deployed routines. Explicit function ACLs remain essential because PostgreSQL grants function execution to PUBLIC by default.

## Job-match schema reconciliation

Historical `reasoning` is retained. The migration adds the application’s canonical fields with explicit types and rejects a partial canonical result. An existing legacy row can retain all canonical fields as null. A canonical result supplies `matched_skills`, `experience_match`, `education_match`, `recommendation`, and `evaluated_at` together. Unexpected column types stop migration. Legacy text stays intact and receives no fabricated mapping or timestamp. Canonical writes and history ranking remain held under the Phase I restrictions.

## Local verification evidence

| Check | Actual result |
|---|---|
| Root Vitest | 212 passed across 35 files. Three credential-selection cases were added. The storage fixture tests were replaced with two focused boundary and fallback tests. |
| Backend Vitest | 289 passed across 45 files. Readiness error cases were combined while retaining positive and negative assertions. The Nest HTTP test verified the membership request carries the caller’s token and publishable key. |
| TypeScript and builds | Root TypeScript, NestJS TypeScript/build, and the integrated Next.js production webpack build passed. Its standalone workspace HTTP smoke test passed against synthetic data. |
| T1b ownership regression | The pgvector rehearsal preserved 20 synthetic records, completed 13 reviewed assignments and left 7 quarantined. |
| PGlite rehearsal | Passed the full repository migration chain with pgvector. Verified repeatability, preservation, all 12 validated constraints, job-match shape, role/column/sequence/RPC holds, dependent-view refusal, and document policies. |
| Native PostgreSQL 17.12 | Passed the relational chain against a disposable loopback PostgreSQL instance. PGlite separately covered pgvector DDL and the vector RPC. With two native sessions, the second waited on the ownership lock. Rollback of the first allowed the second to assign. A conflicting retry was denied. |
| Query plan | Both engines chose an index-only scan on the existing `candidates_workspace_key` for a bounded workspace read after seeding 4,000 extra synthetic candidates. No index addition was justified by the tested query. |
| CI configuration | Local frozen-lockfile verification passed. GitHub-hosted runner execution, Terraform validation and the Docker build remain to be observed. |

Synthetic authorization tests covered positive reads in two workspaces, anonymous and anonymous-Auth denial, missing or revoked membership, membership and workspace suspension, missing or unauthorized selectors, withheld raw fields, cross-workspace joins, quarantined rows, insufficient write authority, direct privilege escalation attempts, and legacy RPC denial. The fixtures also showed a hosted attachment helper refuses to generate a signed URL before contacting storage. The export and evaluation protections in the integrated root and backend suites remain covered.

## Hosted verification and safe recovery

- Before any hosted migration, compare the deployed catalog, ownership assignments, table owners, grants, defaults, views, RPCs and storage configuration with the reviewed migration. Record lock durations and rollback evidence under isolated representative data. Keep the production schema freeze until explicit approval.
- On an isolated hosted Supabase project, verify real JWT and request-header behavior, users and roles, Data API exposure, PostgREST result filtering, storage bucket visibility, signing, and pre-existing link handling. Native and PGlite fixtures simulate Supabase roles and claims.
- **T2** migrates hosted recruiter reads, including scoped repositories, exports, joins and attachment signing. **T3** owns tenant-scoped write permissions and approvals. **T4** owns workspace jobs, external effects, worker identity, and provider reconciliation. Keep these capabilities restricted until their respective gates.
- On a migration failure, keep the transaction rolled back and C1 containment in force. After an approved environment cutover, preserve assignments and audit evidence, reapply the restrictive client hold and remove the new projection grants if necessary. Keep documents private, use the previous protected artifact or deny the affected route, and prefer a forward repair. Never restore permissive access or clear quarantine as rollback.

## Consolidated T1 decision

| Milestone | Local status | Evidence |
|---|---|---|
| T1a · Identity | Accepted locally | [Membership and authorization](21_T1A_ENGINEERING_AND_PUBLICATION.md) |
| T1b · Ownership | Accepted locally | [Verified assignment and quarantine](22_T1B_LOCAL_ACCEPTANCE.md) |
| T1c · Database enforcement | Accepted as LOCAL PASS | This report and the executable SQL rehearsals |

Phase I remains LOCAL PASS. Staging verification, remote publication, and production promotion remain separate open gates. C1 remains PARTIAL and the production schema remains frozen. Consolidated T1 is accepted as LOCAL PASS. T2a is tracked in the [candidate read acceptance report](24_T2A_LOCAL_ACCEPTANCE.md). The modular monolith and existing Phase E and U scope remain in force.

## Publication readiness

The T1c proposal used `codex/t1c-tenant-enforcement`, based on reviewed remote `main` at `aa2e7cd`. The T2a operator package supersedes the T1c proposal and records the exact branch, range, inventory and scan outputs. Private C1 evidence and recovery artifacts are outside that range.

Approve the range and review the notices and license first. Configure main to require a PR and reviewer approval, dismiss stale approvals, prohibit force pushes and deletion, and require successful app and infrastructure checks after their exact runner check names are observed. Verify read-only permissions, synthetic inputs, fork approval settings, and no production credentials or privileged deployment jobs on contributor workflows. The production deployment remains separately approved.

Vercel can build a Git branch independently of Actions. Confirm the real linked project and either disable builds for the exact proposed branch or prove preview isolation, including protected preview access and isolated environment bindings, before approving a push. The connected Vercel account scope did not return a matching project. Hosted settings and credential exposure remain unverified. [Vercel Git deployments](https://vercel.com/docs/git)

Evaluate MIT for simple permissive redistribution or Apache-2.0 for a permissive license with explicit patent terms. Confirm dependency notices and third-party asset rights before making a decision. Root licensing remains unselected. [MIT](https://opensource.org/license/mit) · [Apache-2.0](https://opensource.org/license/apache-2-0)
