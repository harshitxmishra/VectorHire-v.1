# Implementation milestones

Complexity is relative to this repo and excludes authorization and vendor lead times. All milestones are planned.

## C · Contain and scope · Small change, urgent operational risk

**Depends on** · Explicit production approval. **Scope** · Both independently confirmed exposure paths, then incident scoping.

1. **C1 · Restrict and verify.** Assign an owner, preserve available metadata without delaying restrictions, then close both access paths and verify API denial plus grant closure.
2. Gate the hiring deployment and any connected previews as needed. Close anonymous grants and permissive policies in a reviewed transaction. Preserve the synthetic preview only if it is isolated.
3. **C2 · Scope and hand off.** Establish provenance and exposure window with authorized metadata and name the incident decision owner.

**Migration and rollback** · Record pre-change infrastructure and catalog state. Maintain quarantine if the fix breaks a supported flow. Temporary downtime and interrupted legacy clients are acceptable interim risks. **Gate** · Documented closure of both access paths, owner and incident evidence. [Operational approval details](04_SECURITY_AND_DATA_GOVERNANCE.md#immediate-containment-and-approval)

## R · Restore and prove delivery · Medium

**Depends on** · Start inventory in parallel. Production promotion follows containment. **Scope** · Next rewrite, backend Dockerfile, readiness, queue runtime, chosen infrastructure and GitHub workflows.

1. Trace live Vercel request to backend, Redis and database using approved logs and probes. Identify actual host and artifacts.
2. Verify paid regional topology, explicit backend URL and reproducible image. Keep the API and workers co-located if restart and load tests pass. Move staged files to private object storage before splitting.
3. Consolidate CI, freeze installs, validate migration upgrades and capture immutable artifact provenance. Test app failback and worker drain.
4. Add alerts and simulate a synthetic job while restarting a worker and interrupting Redis. Capture health and resource baselines.

**Migration and rollback** · Keep old/new APIs and schema compatible. Drain or reconcile work before changing Redis. Revert the image and config only to a secured configuration. Risk includes job loss, repeated delivery and stale connections. **Gate** · Both health endpoints return 200, one same-origin queued job completes, artifact matches CI and rollback is demonstrated. Outcome is end-to-end operability.

## I · Immediate integrity stop · Medium

Fixture work is independent. Production changes require separate approval and can ride the containment window.

| Milestone | Scope and proof | Rollback |
|---|---|---|
| I1 · Stop invented collection data | Cover GitHub profile, repo and sourcing on Next and Nest paths. Failed or absent upstream evidence produces unavailable/partial and no synthetic writes. | Disable affected routes and workers. |
| I2 · Stop favorable failure verdicts | Inject advocate, skeptic and synthesis failures. Prove no favorable verdict, score, active cache write or automatic state transition. | Manual review only. |
| I3 · Stop unsupported success | Test offer persistence failure, sourcing memory fallback, email timeout and failed calendar booking. Return explicit outcome. | Pause the specific action and retain reconciliation data. |
| I4 · Gate unknown historical results | Exclude old versions without verifiable provenance from active review. Preserve incident evidence and keep fixtures in demo/tests. | Keep uncertain outputs gated. |

The integrity gate requires every affected route, worker and cache consumer to pass failure fixtures. Authorized provider failover may continue with validated output and bounded retries.

## T1–T4 · Workspace-authorized application · Large in aggregate

Design locally alongside R. Production changes follow C and explicit approval. Add, verify and promote one resource family at a time. Each table or connector named within a milestone can have its own review.

| Milestone | Independent scope and acceptance | Dependency and rollback |
|---|---|---|
| T1a · Identity | Server-owned membership and audit through both transports. Verify missing/expired session, suspension, workspace selection and changed roles. [T1a evidence](21_T1A_ENGINEERING_AND_PUBLICATION.md). | C for production. Keep nonconforming surfaces blocked. |
| T1b · Ownership | Local migration adds nullable workspace keys and a reviewed assignment path. Require independent evidence and the reviewed row fingerprint, record aggregate counts, and quarantine ambiguity. [T1b evidence](22_T1B_LOCAL_ACCEPTANCE.md). | T1a. Additive migration, stop or resume backfill without reassigning ambiguous data. |
| T1c · Enforce relationships | Locally verified constraints, scoped reads, grants, RPCs, storage holds and query plans. Verify actual hosted roles and platform behavior before promotion. [T1c evidence](23_T1C_CONSOLIDATED_T1_ACCEPTANCE.md). | T1b per family. Prefer forward fix and retain containment. |
| T2a · Candidate reads | [Local verification](24_T2A_LOCAL_ACCEPTANCE.md) covers scoped Nest list/detail, exact count, bounded score ranking and two-tenant denial. Hosted Auth, PostgREST and UI checks remain open. | Candidate T1c. Keep hosted routes restricted and the legacy UI available with isolated development fixtures. |
| T2b · Domain reads | [Local verification](25_T2B_LOCAL_ACCEPTANCE.md) covers scoped job, interview and timeline reads and database aggregates. Historical match rankings remain held for versioned evidence and job ownership. Hosted checks remain open. | Related T1c and T2a. Keep hosted reads restricted and deny the affected endpoint on rollback. |
| T2c · Sensitive reads | Independently migrate export, documents, datasets and signed offer reads. Verify minimum fields, authorization, expiry and audit. | Related T1c. Disable failing surface without exposing records. |
| T3a · Core edits | Candidate and job CRUD/status per domain with transaction and concurrent update tests. | Related T2. Prefer forward fix after writes. |
| T3b · Imports and destructive actions | Separate dataset, CSV/test-results, bulk changes and deletions. Test atomicity, duplicates and failed rows. | Relevant T3a and T4a for async paths. Stop writes and reconcile. |
| T3c · Approval records | Record and test action-specific approvals for assessments, outreach, calendar and offers. Reject stale, altered or reused approval. | Related T2 and T3a. Keep outbound effects off until T4c. |
| T4a · Job ownership | Migrate enqueue/status/retry or cancel per queue. Prove two-tenant status denial and compatible authorized history. | Related T1–T3 slice. Drain and retain secured queries. |
| T4b · Recomputable work | Add scoped staging, bounded retries and safe idempotency per import or AI worker. Inject restart and queue failures. | T4a. Pause and recompute or recover from verified inputs. |
| T4c · External effects | Per connector, persist durable intent and use outbox only where atomic dispatch matters. Reconcile timeout and test duplicate approval/retry. | T3c/T4a. Pause connector and reconcile pending intents. |
| T4d · Lifecycle | Verify retention, export and deletion across DB, object storage, caches and queue on synthetic data. | Ownership coverage and approved retention policy. No production deletion without approval. |

Gate each cutover on a positive parity fixture, tenant/permission denial, an identified safe rollback and captured environment. Remove compatibility routes only when callers migrate and usage is clear. Final T gates require zero orphan active records, unauthorized fixture successes or duplicate external effects. Review index and pool limits against representative staging volume.



### Foundations for future evidence work

Use these boundaries when reviewing the existing T1–T4 slices. Apply them to the resources and workflows that each slice already migrates.

| Phase | Foundation within the approved scope | Future work |
|---|---|---|
| T1 · Ownership and isolation | Verify workspace ownership for current candidate, job and source-bearing records, including existing attachment and storage references. Keep ambiguous legacy records quarantined. Verify cross-workspace denial through joins, signed access and scoped repositories as T1c and its read slices land. | Phase E owns the evidence, citation and retrieval data model. T1b retains its reviewed-assignment scope. |
| T2 · Scoped reads | Keep bounded candidate and job read contracts with resolved workspace context and stable identifiers. Carry existing source and version references where verified and available. Apply authorization before retrieving or aggregating records, including counts and previews. | Phase E defines a retrieval interface once authorized source inputs and citation outputs are concrete. Phase U consumes those endpoints for recruiter search and comparison. |
| T3 · Scoped writes | Preserve actor, job or candidate scope, and existing source revision or digest when a migrated write has one. Keep approval and reviewer records distinct from evolving candidate data so future evaluation versions can reference the original decision. | Phase E owns immutable evidence and evaluation versions, including versioned job rubrics. Plan for retention and approved deletion of candidate data and its derived copies. |
| T4 · Reliable async work | For migrated jobs, retain workspace, operation identity and authorized input references. Recheck access at execution and result read. Verify bounded retries, deduplication, partial and failed outcomes, and invalidation or cleanup for current artifacts. | Phase E adds multi-source ingestion and embedding, lexical and semantic index lifecycle. It defines safe rebuild, invalidation and deletion across derived artifacts using the T4 execution contract. |

Keep ownership in the existing modules. Expose scoped contracts at actual call sites so retrieval or ingestion can later be extracted behind those contracts if measured load, reliability or credential isolation justifies it. Use the existing modular-monolith, engineering and controlled publication practices throughout.

## E · Evidence-grounded intelligence · Large

**Depends on** · Fixtures can start immediately. Production wiring requires I, T1 and scoped evaluation jobs from T4a/b. **Scope** · AI client, repo interrogator, committee, resume extraction, matching, worker and cache migrations.

1. Turn I restrictions into stable availability contracts and establish versioned provenance checks.
2. Use bounded collectors and schema-checked structured responses. Bind claims to resume sections or immutable GitHub citations. Track input, prompt, rubric, model and provider versions. Emit missing evidence and partial status explicitly.
3. Bound retry, runtime and inference spend. Version tenant-aware cache keys and compare latency/cost against a seeded baseline. Add representative trace replay and reviewer checks for sparse evidence.
4. Retain reviewer and approval records independently of the AI output. Keep adverse or consequential actions human-approved.

**Migration and rollback** · Add versioned results alongside legacy output. Roll back to manual review on failure and preserve prior reviewer history. Test invalid schemas, wrong SHA, missing inputs, unavailable providers, stale cache and malicious source instructions. **Gate** · Zero fabricated provenance or automated decisions on the evaluation corpus, reviewer-approved evidence quality and measured budget. Outcome is reviewable AI assistance.

## U · Recruiter workflow and public experience · Medium to large

**Depends on** · Public/demo work independent. Workspace integration follows its T2–T4 slice and E for evidence views. **Scope** · Landing, preview, app shell, dashboard/data hooks, candidate and job views, scheduling and approvals.

1. Build an isolated synthetic walkthrough with verifiable positioning. Evaluate the existing local redesign separately from authenticated performance.
2. Consolidate authenticated fetching and state patterns. Deliver scoped dashboard/inbox, bounded listings and a job-scoped dossier with citations and actionable gaps.
3. Add approval preview and human-centered handoffs from evidence to interviews and communication. Preserve candidate links and import/export affordances.
4. Run representative synthetic recruiter scenarios on mobile and desktop, light and dark. Verify keyboard and screen-reader ergonomics, reduced motion and bounded data loads.

**Migration and rollback** · Roll out the workspace shell while protecting old routes, redirect links only after parity, preserve filters and drafts. Roll back to the secured UI if needed. Focus, pagination, duplicate submission and workflow discoverability are regression risks. **Gate** · Scripted journeys, accessibility and performance evidence meet their release thresholds. Outcome is a coherent daily recruiter flow.

## P · Controlled enterprise pilot · Medium

**Depends on** · C, I, R, T1–T4, E and U. **Scope** · Data-owner sign-off, identity, production runbook, observability and incident response.

1. Approve pilot geography, provider data handling, support ownership, regional costs, customer roles and permitted integrations.
2. Rehearse restore, alerts, loss of dependencies and an incident pause using isolated tenant data. Document recovery times and reconcile pending actions.
3. Run an observed dry run as two workspaces. Review representative AI decisions and handover procedures, then seek separate sign-off before importing real records.

**Migration and rollback** · An invited cohort limits migration. Pause external effects and new writes if necessary, preserve audit and authorized export. Watch quiet operational failures and capacity spikes. **Gate** · Pilot requirements in [release acceptance](10_RELEASE_ACCEPTANCE_CRITERIA.md), including named owners, verified recovery and human oversight. Outcome is customer-verifiable reliability. Additional regions and dedicated tenant deployments remain optional.

## A · Repository Intelligence Pro · Medium

**Depends on** · Independent of the recruiting product, with explicit submission and publishing approval. **Scope** · Skill script entry points, release packager, tests, examples and marketplace copy.

1. **A1 · Local isolation.** Timebox a self-contained script with the documented Agensi I/O and runtime. If target hosts cannot support it, budget a separate read-only collector API.
2. Preserve local modules and make delivery deterministic. Validate archive contents and amend host support claims, usage and limitations.
3. Exercise the delivered package against public fixtures in each supported host. Test private denial, host/network limits, hostile repository text and missing evidence. Recheck buyer flow after marketplace approval.

**Migration and rollback** · Preserve the CLI and version the listing separately. Withdraw or replace an incompatible package with approval. Monitor runtime and packaging rule drift. **Gate** · Exact artifact, tested host matrix, independent data boundary and marketplace acceptance. Outcome is a standalone evidence product.

I4's integrated staging plan and the measurable T3/T4 restoration conditions are tracked alongside the local acceptance record. [I4 and integrated local review](20_I4_PHASE_I_LOCAL_ACCEPTANCE.md) · [Restoration obligations](12_FEATURE_PRESERVATION.md#temporarily-restricted-capabilities)
