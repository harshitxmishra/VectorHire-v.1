# I4 and Phase I local acceptance

## Scope and previous behavior

Candidate scores could rank and filter the directory before any evaluation was checked. Exports serialized the full row. Dashboard averages treated unavailable scores as zero. Unversioned GitHub summaries, matches, sourced prospects, queue results and action histories could appear as current evidence or external confirmation.

## Implementation and evidence map

| Surface | Local control | Evidence |
|---|---|---|
| Candidate AI scores, recommendations, committee and repository traces | Candidate repository uses the I2 structurally validated assessment as the source of scores and recommendations. Legacy detail and indexed score are withheld. Repository ranking and filtering occur before pagination against the validated score. A clipped scan fails closed and asks for a narrower search. Shortlisting starts with no preselected candidates. | Candidate repository and scoring tests inject high legacy scores, valid current results, inconsistent scores and clipped reads. |
| Dashboard, analytics and export | Score buckets and averages exclude unavailable evaluations. Export checks the session, projects approved fields and escapes CSV formulas. Pipeline stage is a recorded field. | Scoring and historical export tests exercise mixed data and session denial. |
| GitHub profile and repository interrogation | The I4 cache namespace requires a collection version and a validated complete result. Partial results remain unscored and temporary. Old candidate profile columns are untouched. The current GitHub views consume fresh or valid cached responses. | GitHub collection, cache, interrogation and queue tests. |
| Hiring committee and AI cache | I2 evaluation version, stage and evidence validation continue for active results, cache reads, direct responses, streams and queue completions. Re-evaluation requires an explicit request. Existing legacy Next handlers use the workspace session check and Nest handlers retain their guard. | Committee, provider validation, stream and backend AI/queue suites. |
| Resume and job matching | Individual match previews require evidence and valid provider output. Historical stored matches are withheld from lists, ranks and metrics. Batch matching and upsert are paused because the old unique candidate/job key could overwrite an archive row. | Resume-match, matching service and match repository tests. |
| Sourcing | A current run returns newly collected evidence in the response. Reloaded records retain their identifiers and recorded status while historical scores, citations and drafts are withheld. I3 dispatch/import restrictions remain. | Sourcing failure-injection and preserved-record assertions. |
| Email, interviews and offers | Legacy completed email jobs remain unknown. The assessment queue labels attempt and stage records. Interview lists mark external booking unverified. Timeline details with unsupported claims are projected conservatively. Offer pages describe the durable recorded response. Signed-token lookups still require a durable row and offer responses cannot advance a candidate. | Action integrity, offer-link, timeline, queue, interview and candidate workflow tests. |

The gates perform read-time projection. They do not rewrite, backfill, replay, or delete historical data. An intentional authorized committee run uses the existing current-assessment slot. Candidate-specific immutable evidence history and durable match versions belong to Phase E. Current sourcing and individual match previews are session-scoped. Bulk match ranking remains unavailable until versioned storage preserves old rows alongside new evaluations. Existing workspace authentication provides the local entry point. Tenant and per-operation authorization remain staging and T1 requirements.

## Integrated staging verification plan

Use an already approved isolated environment with synthetic datasets, separate database and Redis credentials, fake provider endpoints and outbound traffic disabled by default. Record the artifact digest, fixture version, policy revision, relevant responses and before/after metadata. Strip tokens and personal data from evidence.

1. Seed deliberately high legacy scores, bad citations, malformed caches, completed legacy jobs and recorded communication, interview and offer states. Seed valid current results plus null and partial fixtures. Load the directory, dashboards, assessments, profile, CSV and match/prospect views. Assert historical content has zero influence on scores, thresholds, result counts and rankings. Confirm archives remain available to the authorized incident-evidence process by comparing synthetic row digests.
2. Exercise direct, streaming and queued evaluation while injecting GitHub timeouts, incomplete collection, provider failover, malformed individual-agent responses, synthesis failure and invalid cached data. Require unavailable or partial results, zero favorable failure verdicts, zero unsolicited stage changes and successful output only for the validated replacement provider.
3. For outbound paths, verify obsolete jobs remain unknown and blocked connectors receive zero calls. Exercise local interview creation and tentative export, a durable offer token and single response, missing/expired tokens and failed persistence. Verify zero automatic resend, replay, offer-driven transition or Google booking. Exercise T3/T4 fault scenarios only when those capabilities are deliberately restored in isolation.
4. Exercise authentication before assessments, evaluate and export, test Job Description and GitHub preview states, and review two-tenant access once T1/T4 ownership is available. Attempt stale or duplicate requests where permitted and record provider side effects and queue depth. Run the synthetic demo independently with production connectors absent.
5. Require review of browser evidence and failure traces, then sign the I staging acceptance separately. C1 closure, the schema freeze decision, application hardening and explicit promotion approval are separate gates.

## I3 test-count reconciliation

I2 reported 291 backend tests and I3 reported 288, both across 44 files. The email controller replaced two successful enqueue/correlation tests with one dispatch-disabled test covering the forced path and no enqueue. The email service replaced three legacy send/automatic candidate transition scenarios with one test proving a guarded send performs no log or stage write. This explains the decrease of three. The worker kept paired coverage for obsolete success rejection and unrecoverable ambiguous outcomes. Queue integration and candidate workflow checks were revised for the restriction, and email log reads stayed covered. Success and correlation behavior for restored dispatch belong in T4. No assertion for dispatch through the restricted path was reinstated.

## Rollback and status

Keep the read-time gates, connector pauses, production restrictions and schema freeze. An issue with ranking or projection can be mitigated by disabling the affected view and applying a forward fix. Do not downgrade to a reader that exposes historical scores or resumes dispatch. No data rollback is needed for the read gates.

| Stage | Status |
|---|---|
| I1–I3 | Local implementation and verification previously accepted. Rerun with I4 for integrated local evidence. |
| I4 | LOCAL PASS accepted as part of Phase I. |
| Phase I local | LOCAL PASS accepted. |
| Phase I staging | Open. The synthetic staging plan has not been executed. |
| Production promotion | Open. C1 is PARTIAL, with existing containment and schema freeze in force. |
| A1 | Independent and deferred during this milestone. |

## Integrated local results

| Check | Result |
|---|---|
| Root Vitest suite | 201 passed across 31 files. |
| Backend Vitest suite | 289 passed across 44 files. |
| Root and backend standalone TypeScript | Both passed. |
| NestJS build | Passed. |
| Next.js production build | Passed with webpack in an isolated folder. |
| Next.js standalone HTTP smoke test | Passed against a synthetic loopback Data API. Verified validated score filtering, historical projection, session-gated CSV, and unverified calendar status. Observed zero writes. |

The backend suite includes synthetic HTTP, queue and repository integration tests. Relevant failure fixtures cover upstream collection, malformed provider output, partial and unavailable evidence, legacy cache keys, queue completion, unconfirmed external outcomes, candidate transitions and exports. Test dependencies used synthetic data and loopback configuration. No browser workflow or staging provider was exercised.
