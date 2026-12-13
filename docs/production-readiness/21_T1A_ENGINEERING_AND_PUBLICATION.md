# T1a workspace identity and engineering readiness

## Implementation

The former Next and Nest authorization adapters trusted Supabase user metadata for roles. Development requests could also receive an implicitly privileged identity. Both adapters now use the shared `lib/workspaces` resolver. Supabase verifies the session, the server queries current active memberships, and the selected workspace defines authorization. The workspace header and saved cookie are selection hints. An absent or invalid session is denied. Missing or suspended membership is denied, multiple eligible workspaces require selection, and provider or storage failure is surfaced as unavailable.

The role boundary recognizes owner, admin, recruiter and viewer. The shared operation policy treats deletion, imports and Google configuration as admin operations and other recruiting mutations as write operations. Next and Nest expose the workspace contract at `GET /api/workspace` and `GET /api/v1/workspace`. Settings only presents verified workspace roles. The demo login routes users to the synthetic tour. The hosted legacy API boundary stays restricted while the corresponding data is unscoped.

The additive workspace migration creates only identity and audit objects. It revokes client privileges, grants read access to the service role, and records operator changes in a private audit schema. The runtime has no membership-write API. No historical candidate or workflow data is assigned to a workspace. Identity and audit decisions are recorded in [ADR 0001](../adr/0001-workspace-identity.md).

## Engineering and extraction

[Architecture](../ARCHITECTURE.md) records ownership for identity, candidates, datasets, jobs, assessments, intelligence, documents, interviews, sourcing, communication, offers and workers. The proposed extraction boundary starts with recomputable AI or document workloads if resource contention or queue age warrants it. Connector isolation is a separate possible trigger. A strangler migration preserves the owning interface and a single writer. No service extraction is required for T1a.

[Engineering standards](../ENGINEERING_STANDARDS.md) distinguish requirements that apply immediately from OpenAPI, strict backend types, package reproducibility, linting, accessibility and performance work integrated into later milestones.

## Repository and open-source assessment

- GitHub reported a public repository with `main` as the default branch and merge and squash enabled. The public branch API reported `protected: false` for `main`. Organization-level rules, Actions environment settings, secret scopes, private vulnerability reporting, and Vercel preview/production bindings still need operator verification.
- The local baseline contained 72 reachable commits and two branches. Recent functional commits generally used Conventional Commits. The working tree was already dirty with I1–I4, design and operational documentation changes. The index was empty. Public release preparation requires reviewing those changes independently from this milestone.
- A credential-shape scan found zero matching paths in tracked HEAD and reachable history for the tested common private-key, GitHub, AWS, OpenAI and Supabase secret patterns. The scan excluded local ignored configuration and does not cover unlabeled secrets or private data in arbitrary text. The scan is an initial inventory, not publication clearance.
- Direct installed dependencies reported MIT, MIT-0, Apache-2.0 and BSD-2-Clause. The backend’s `vectorhire` dependency refers to the unlicensed root package. Verify transitive notices, vendored assets, fonts, the synthetic dataset and agent package distribution rights before publication.
- Contributor, security, conduct and governance documents, issue and PR templates, an unreleased changelog and candidate Dependabot configuration are prepared. CODEOWNERS and enforced review depend on the owner assigning responsible maintainers. Full-stack bootstrap, frozen-lock verification, dependency/security scanning and protected required checks remain publication prerequisites. Repository visibility by itself does not confer redistribution rights.
- The checked-in workflow included a main/master Vercel deployment hook. The local draft removes that job, preserves build validation and prepares read-only branch checks. Existing remote workflow behavior and Git integration still apply until the owner approves a separate change.

### License decision for owner review

| Approach | Implication |
|---|---|
| MIT | Broad commercial reuse with attribution. Straightforward for external contributions and independent distribution. [MIT text](https://opensource.org/license/mit) |
| Apache 2.0 | Permissive commercial use with explicit patent terms and notice obligations. Useful when accepting enterprise contributions. [Apache 2.0 text](https://www.apache.org/licenses/LICENSE-2.0) |
| AGPL v3 | Network users of a modified covered program may be entitled to corresponding source. Review how that aligns with hosted commercial distribution and proprietary integrations. [AGPL v3 text](https://www.gnu.org/licenses/agpl-3.0.en.html) |
| Open core | Separate community and commercial code by explicit licensing and repository boundaries. Define contribution terms, ownership and the Agensi package’s independent license before offering it commercially. |

The repository-wide license is pending owner approval.

## Publication workflow and Phase R

1. Start from the approved safe base, isolate relevant commits, and publish only after the owner reviews the exact branch, commit range, file list, generated artifacts, private data scan, incidents and license implications.
2. Verify GitHub rules, workflow permissions, secret scopes, and Vercel project/branch behavior using authorized settings. A feature push may start a preview independently of GitHub Actions. Confirm previews use isolated credentials or disable deployment for the review branch with approval. Use synthetic fixtures and read-only CI for forks.
3. Require review, test checks and controlled merging into the default branch. Keep production promotion separate. Roll back by disabling the affected route or reverting within the restricted environment. Never reopen unscoped access to recover functionality.
4. Keep production runbooks and evidence outside the public branch. If prior history contains sensitive material, preserve private evidence and ask the owner to authorize remediation before changes to history or credentials.

Phase R read-only review covered workflow and infrastructure source, GitHub metadata and the public branch flag. A repository-filtered Vercel metadata check did not establish isolated staging bindings or current branch-trigger configuration. The synthetic Phase I staging plan remains ready to use when the environment owner confirms isolation. No paid infrastructure or live candidate records were used. A1 remains deferred.

## Rollback and remaining scope

Keep T1a identity and legacy route gates in place. If a regression occurs, disable the affected surface and repair it forward. No runtime membership write or historical data migration depends on the new objects. Retain audit evidence. T1b ownership, T1c RLS/relationships/storage, T2 repository integration and T4 workspace-scoped jobs remain required. Session-cookie migration to server-managed HttpOnly cookies and audit actor attribution are further identity-hardening work.

## Acceptance evidence

| Check | Actual result |
|---|---|
| Root Vitest suite | 210 passed across 34 files. |
| Backend Vitest suite | 290 passed across 45 files. |
| TypeScript and production builds | Standalone root TypeScript, NestJS TypeScript/build, and isolated Next.js webpack production build passed. |
| Workspace migration | Embedded PostgreSQL applied the migration twice. Direct reads and privilege changes were denied to client roles, runtime membership writes and audit reads were denied, and role changes, suspension and Auth cascades were exercised. |
| HTTP boundaries | Next.js standalone smoke and NestJS integration verified no-session denial, multiple-workspace selection, server-owned role, foreign-workspace denial or immediate revocation, and hosted legacy endpoint denial. The Next smoke observed zero Data API writes. |
| Architecture and regression | Shared contract dependency checks passed and integrated I1–I4 fixtures passed. Legacy connector restrictions remain in effect. |

The PostgreSQL rehearsal used synthetic platform roles and Auth tables. A hosted Supabase installation, live RLS/tenant scope, Secrets/Actions configuration, browser workspace selection, and Phase I staging remain open. The explicit Nest Reflector injection was verified using the HTTP regression test.

## Review boundary

| Scope | Status |
|---|---|
| Phase I | LOCAL PASS accepted. Staging verification and production promotion remain open. |
| T1a local implementation | PASS, submitted for review. |
| T1a staging | Open, pending isolated environment verification and real identity contract checks. |
| Remote publication | Awaiting an approved publication range and GitHub/Vercel review. |
| Production promotion | Open. C1 remains PARTIAL. Application restrictions and production schema freeze are still in force. |

Local commit `f182262` on `codex/t1a-workspace-foundation` contains the shared workspace resolver and permission contract, membership migration, SQL rehearsal and resolver unit tests. It is based on the existing committed baseline and is for local review. That base excludes the pre-existing uncommitted I1–I4 changes. The broader T1a adapters, frontend and contributor changes remain in the original working tree together with that prior work. The branch is not a complete or approved publication range.
