# VectorHire production transformation

Current release proposal: [one-phase staging and release execution plan](29_RELEASE_EXECUTION_PLAN.md). This is pending owner review and preserves the existing production and publication approval boundaries.

**Decision requested** · Approve the roadmap for implementation. Approve production containment independently and immediately. See [the approval boundary](04_SECURITY_AND_DATA_GOVERNANCE.md#immediate-containment-and-approval).

**Baseline, 9 December 2026** · GitHub main and recorded Vercel production at aa2e7cd. Public preview returned 200 and both backend probes returned 500 during this planning pass. The prior candidate exposure and database metadata findings remain release blockers. The local redesign and skill are uncommitted work. All milestones below are planned, with containment awaiting approval.

| Phase | Owner function | Depends on | Completion evidence | State |
|---|---|---|---|---|
| C · Contain and scope | Security + operator | Production authorization per action | Vercel All Deployments and database revocations verified. Bypass, direct origin, workers/schedulers and external storage checks remain open. Production schema freeze pending default privilege review. | C1 PARTIAL. Evidence retained in the private containment record. |
| R · Restore and prove delivery | Release + platform | Inventory can start immediately, production promotion follows C | Artifact provenance, synthetic job, rollback drill | Planned |
| I · Stop unsupported AI and delivery claims | AI + backend | Local work independent, production promotion requires C and explicit approval | Failure fixtures, affected historical output blocked from active review | [I1](17_I1_LOCAL_ACCEPTANCE.md), [I2](18_I2_LOCAL_ACCEPTANCE.md) and [I3](19_I3_LOCAL_ACCEPTANCE.md) local changes. LOCAL PASS accepted. [Integrated local verification](20_I4_PHASE_I_LOCAL_ACCEPTANCE.md). Staging verification and production promotion remain open. |
| T1 · Establish workspace identity | Backend + security | Begin locally alongside R, production after C | Membership, roles and verified ownership backfill | T1a, T1b, T1c and consolidated T1 accepted as LOCAL PASS. [Consolidated T1 evidence](23_T1C_CONSOLIDATED_T1_ACCEPTANCE.md). Staging and production remain open. |
| T2 · Migrate read surfaces | Backend + frontend | T1 | Per-resource read parity, tenant denial and bounded projections | [T2a](24_T2A_LOCAL_ACCEPTANCE.md) accepted as LOCAL PASS. [T2b](25_T2B_LOCAL_ACCEPTANCE.md) accepted as LOCAL PASS. [T2c scoped sensitive reads](26_FOUNDATIONS_LOCAL_ACCEPTANCE.md) verified locally. Document ingestion and hosted verification remain open. |
| T3 · Migrate workflow writes | Backend + product | T1 and corresponding T2 slice | Transactional state and audit, per-operation permissions | [Scoped writes and approvals verified locally](26_FOUNDATIONS_LOCAL_ACCEPTANCE.md). Replace imports, physical deletion and hosted verification remain gated. |
| T4 · Secure async jobs and external effects | Backend + platform | T1 and corresponding T3 slice | Owned jobs, retries and delivery reconciliation | [Dataset worker and effect protocol verified locally](26_FOUNDATIONS_LOCAL_ACCEPTANCE.md). Live connector adapters and hosted verification remain open. |
| E · Rebuild evaluation around evidence | AI + hiring domain | I, T1 and scoped evaluation job contract from T4 | Evidence replay, failure matrix, zero fabricated findings in release corpus | Local retrieval, pinned repository ingestion, evaluation and fixture embedding lifecycle verified. [Phase E checkpoint](27_PHASE_E_LOCAL_ACCEPTANCE.md). Hosted staging, production-source ingestion and the full release corpus remain open. |
| U · Deliver the recruiter journey | Product + frontend | Corresponding T2–T4 capability and E for evidence view. Synthetic demo can start earlier | Browser recordings, regression matrix disposition and readable decision history | Planned |
| P · Prove the controlled pilot | Platform + customer owner | C, I, R, T1–T4, E, U | Signed pilot gate, observability and restore records | Planned |
| A · Release Repository Intelligence Pro | Skill release owner | Independent public-data build and runtime validation | Reproducible package, tested agent host, marketplace approval | Planned |

The implementation sequence follows access and irreversible effects. Backend recovery precedes real workflow verification. Tenant identity precedes reuse of cached AI evidence and worker execution. Recruiting UX can be prototyped with fixtures while contracts settle. The skill has its own release path and credentials. A marketplace listing must avoid presenting the hiring service as available before its own gate passes.

[Assessment](01_CURRENT_STATE_ASSESSMENT.md) · [Target architecture](02_TARGET_ARCHITECTURE.md) · [Decisions](03_ARCHITECTURAL_DECISIONS.md) · [Security](04_SECURITY_AND_DATA_GOVERNANCE.md) · [Product](05_PRODUCT_AND_FRONTEND_STRATEGY.md) · [Infrastructure](06_INFRASTRUCTURE_STRATEGY.md) · [Agensi](07_AGENSI_RELEASE_STRATEGY.md) · [Dependencies](08_DEPENDENCY_GRAPH.md) · [Risks](09_RISK_REGISTER.md) · [Release gates](10_RELEASE_ACCEPTANCE_CRITERIA.md) · [Phase execution plans](11_IMPLEMENTATION_MILESTONES.md)

## Second-pass additions

[Feature preservation matrix](12_FEATURE_PRESERVATION.md) · [Commercial scope](13_COMMERCIAL_RELEASE_SCOPE.md) · [Adversarial review and change log](14_SECOND_PASS_REVIEW.md)

Recommended first milestone is C1, an approved operational change to restrict both access paths and verify containment without querying real candidate rows. If access is impaired, keep the application restricted while fixing its auth paths. I1 and A1 are independently reviewable follow-up tasks. No implementation or provisioning was authorized by the provisional roadmap approval.

Complexity · C1 is small in code and urgent in operations. I is medium, R is medium, T1–T4 are large in aggregate, E is large, U is medium to large, P is medium, and A1 is small with marketplace dependency. Resolve host and Redis ownership, recoverable backup window, spend ceiling and region, candidate record ownership, supported pilot actions, and Agensi runtime permissions before their respective release gates.

## Future product opportunities

Apply the [evidence-related checkpoint boundaries](11_IMPLEMENTATION_MILESTONES.md#foundations-for-future-evidence-work) within the existing T1–T4 slices. Phase E owns multi-source candidate retrieval, hybrid search, provenance, versioned rubrics and repository-grounded evaluation. Phase U owns the recruiter experience for natural-language search, evidence comparison and interview preparation once the relevant APIs and evidence pass their gates. Candidate-facing workflows, technical assessments and ATS integrations are prioritized against design-partner demand, commercial scope and verified authorization and delivery controls.

The [product backlog](05_PRODUCT_AND_FRONTEND_STRATEGY.md#product-backlog) records the Scrini-inspired opportunities and their prerequisites. T1b remains locally verified, pending review. Future capabilities add no T1b acceptance requirements.

## Tracking protocol

Use the phase IDs above in work items and PRs. Update this table at each gate with an owner, state, blocker, and evidence tied to commit, deployment, migration, or package digest. Evidence must specify environment, test fixtures, date, and result. Review regressions and rollback evidence before promoting. Retain failed gate results and record the remediation that closed them. A phase may complete while a distinct release remains blocked. Release approvals are per surface and require explicit authorization.

No implementation or production changes were made during planning. Estimates are relative to the current baseline and require re-estimation after the active backend and data ownership are confirmed.

Apply the [architecture](../ARCHITECTURE.md), [engineering standards](../ENGINEERING_STANDARDS.md) and [repository governance](../../GOVERNANCE.md) throughout remaining milestones. [T1a and publication readiness](21_T1A_ENGINEERING_AND_PUBLICATION.md) tracks implementation, verification and remaining publication gates.
