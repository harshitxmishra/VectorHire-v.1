# VectorHire integration handoff to Antigravity

This is an execution report, not a new roadmap. Implementation baseline: `a971dbb238d392d1ce1c7f0301396356f45f5b90` on `codex/vectorhire-coordination`. Draft PR: [#14](https://github.com/harshitxmishra/VectorHire-v.1/pull/14), targeting `integration/vectorhire`. Main has not been merged or deployed by this work.

## Git state and synchronization

All completed application changes are already pushed to `codex/vectorhire-coordination`. `codex/phase-e-evidence` is an older checkpoint at `8fdfa08`; it is not the latest integration baseline. Gemini's `af118a5` is preserved on `gemini/vec-3-recruiter-frontend` and reconciled into the coordinator as `e34a79a`. Do not apply that same frontend patch twice.

Run `git fetch origin` to see the coordinator branch. Inspect `git status` before changing the active Antigravity checkout. Preserve its uncommitted changes; do not reset, force checkout, or blindly pull. Antigravity can review/run the dedicated Codex checkout or create its own task branch from `origin/codex/vectorhire-coordination`. This report does not authorize a merge or alteration of Gemini's active worktree.

## Implemented and committed

- `a76aa8f`: durable evidence ingestion using the existing PostgreSQL jobs/leases, resume and pinned repository intake, embedding preflight reuse, private PDF registration/upload, revocation and queued cleanup, plus initial recruiter controls.
- `4d834ec`: explicit hybrid staging gate for tenant-scoped APIs, workers and private storage; matching staging URL/reference required, both existing hosted projects rejected. Local Next/Nest, worker, MiniLM and PDF extraction can be used with a separately approved isolated hosted Supabase project. Legacy repositories remain restricted. Local PDF extraction uses pypdf and fails explicitly for unreadable input instead of silently using a remote AI provider in hybrid mode.
- `e34a79a`: Gemini rubric-key, intake-normalization, abort-handling and accessibility changes reconciled without changing its worktree.
- `a971dbb`: heartbeat rejection handling, malformed job failure handling, cleanup acknowledgement recovery, and bounded abandoned-upload recovery. New migration `20261212091213_recover_abandoned_document_uploads.sql` queues cleanup for synthetic-workspace uploads older than one hour. No hosted migration was applied.

## Actual verification and limits

The latest application commit `a971dbb` passed GitHub CI, including typechecks, tests, isolated database rehearsal, Next production build and infrastructure checks. Earlier local consolidated checks passed 246 root tests and 320 backend tests; those counts are historical results, not a claim that every current workflow has browser coverage. Targeted verification of the latest increment passed six worker tests, five recruiter-view tests and the expanded database-backed Nest integration.

The expanded integration creates candidates and a dataset, checks idempotent creation and directory search, creates a job/rubric, ingests synthetic evidence, evaluates, approves reviews and compares candidates. Cross-workspace access is denied. PostgreSQL runs in isolated PGlite; Nest serves real local HTTP. Auth/PostgREST transport and repository collection use adapters. Actual local MiniLM ran through the durable TypeScript worker; a second unchanged-content job added zero embedding invocations. This is not real Supabase Auth/PostgREST or private-storage acceptance.

The real local browser was checked separately: `/evidence-workbench` redirected to `/login?redirect=%2Fevidence-workbench`; a synthetic sign-in showed `Failed to fetch` when local Auth was unavailable, without claiming success. Warm unauthenticated HTTP requests to `/api/workspace` and `/api/v1/candidate-directory` returned 401. Cold Next compilation caused an initial timeout. No backend defect was reproduced by that browser pass. The task-owned Next service was stopped afterward.

Authenticated browser enqueue/status/cancel, real attachment upload/download/revocation, evaluation/review/comparison and workspace switching remain unverified. No local Supabase Auth/PostgREST/storage service was running and Docker was unavailable. No approved isolated hosted staging project exists. A synthetic preview or test adapter must not be reported as this missing evidence.

## Next integration work and contracts

Gemini owns the recruiter frontend and browser checks; Codex owns backend defects and release integration. The actionable handoff is also posted in PR #14 comments. Gemini's remote branch remained at `af118a5` at the last check; posting instructions is not proof that Gemini has executed them. Linear is optional while unavailable.

Replace SourceIntake's synchronous fixture calls with durable requests. Resume: POST `/api/v1/evidence-intelligence/ingestion-jobs/resume`, body `{idempotencyKey,candidateId,documentId,jobId?}`. Repository: POST `/ingestion-jobs/repository` under the same prefix, replacing documentId with owner/repository/commitSha/path/firstLine. Both return 202 async status. Retain the same request key on an ambiguous retry; recover with GET `/api/v1/async-jobs/by-request/:key`. Poll GET `/api/v1/async-jobs/:id`; cancel eligible jobs with POST `/:id/cancel`. Refresh a dossier only after succeeded with current evidence. Queued, leased, failed, cancelled, unavailable and stale results must remain distinct.

Private resume upload is POST `/api/v1/sensitive-reads/candidates/:candidateId/documents/resume`, multipart `file`; response `{id,candidateId,state,sha256}`. Document download uses POST `/:documentId/link` under that candidate's documents path. Revocation uses POST `/:documentId/revoke` and queues cleanup. Use bearer authentication, verified workspace selection and appropriate owner/admin permissions. Existing `AGENTS.md` records the runtime flags. Use synthetic accounts/documents and approved source material only.

Run Next/Nest on loopback ports 3000/4000 for Codex, 3001/4001 for Gemini, with matching BACKEND_URL and FRONTEND_URL. MiniLM uses 8123; local PDF extraction uses 8124. Establish an actual isolated Auth/PostgREST/storage runtime before claiming the complete authenticated browser journey. Do not weaken authorization or substitute production credentials to get through login.

## Staging authorization package and blockers

- **Project to pause:** none selected or authorized. Seoul contains VectorHire objects and its dependencies remain unresolved. Database authentication fails; no more database retries were made. Read-only control-plane metadata reports an active Seoul project. Vercel's Supabase integration lookup returned no configuration, which does not exclude manual environment variables or other clients. Independent dependency evidence and explicit owner approval are required before any pause, deletion or repurposing.
- **New project:** `vectorhire-staging`, organization `harshitxmishra` (`lmmnclhfxrprmeyflmzt`), Mumbai `ap-south-1`, Free. Expected cost is $0/month; stop if a current quote differs. Both current project slots are occupied.
- **Migration source:** exact commit `a971dbb238d392d1ce1c7f0301396356f45f5b90`, ordered checked-in chain through `20261212091213`. Apply only to the newly approved empty staging project after explicit authorization. Production's previously observed migration ledger differs from the historical 0011 baseline; do not use that old assumption for a production rollout.
- **Synthetic writes requiring approval:** two Auth users, two workspaces/memberships, intake allowlist entries, private document storage and test PDFs, synthetic candidates/dataset/job/rubric, durable jobs, embeddings, evaluations and reviews. No real messages or recruiting connectors.
- **Runtime:** hybrid local application/services with the new isolated hosted Supabase project. This proves hybrid staging only; fully hosted deployment remains a separate gate. Enter staging secrets through local/provider configuration outside Git and chat.

Keep production restrictions and the schema freeze, main protection and publication safeguards. No hosted writes, resource creation, pause, deployment, merge or marketplace publication is authorized by this handoff. The earlier Repository Intelligence package remains independent; its local tests and isolated CLI proof do not establish marketplace-delivered execution.
