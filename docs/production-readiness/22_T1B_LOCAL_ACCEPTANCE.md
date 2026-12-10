# T1b · Workspace record ownership

## Local Git reconciliation

The original checkout remained on `main` at `aa2e7cd`. Its index was empty. The separate T1a worktree was clean and held `f182262`, the shared resolver, identity migration and tests. All I1–I4 protections and the rest of T1a existed as working-tree changes. Final files that span milestones were grouped by engineering area. This history records the reconciliation and makes no claim about the sequence in which individual hunks were written.

```text
aa2e7cd  existing published baseline
  f182262  feat(workspaces): add server-owned membership foundation
    7fdeb78  fix(intelligence): preserve collection evaluation and historical result safeguards
      ee3504d  fix(workflows): keep action claims tied to confirmed outcomes
        6f75338  feat(auth): apply verified workspace membership at API boundaries
          0b45df6  feat(ui): retain the existing workspace and portfolio design updates
            4b4cbcb  docs(governance): capture integrity acceptance and publication controls
```

The recovery ref `refs/recovery/vectorhire-pre-t1b` retains the tracked changes. The private recovery snapshot includes the tracked patch, checksums, untracked content, and exact commit-file inventory. The original checkout, contained incident materials, internal audit notes and separately versioned Agensi repository remain preserved. The generated Next.js dev types reference was regenerated for the integrated production configuration. One extra end-of-file blank line was removed from a GitHub collection test. The integrated base has 186 changed paths. A scan of all 186 changed commit-file versions found no common credential patterns or excluded incident files. This scan is limited and does not constitute publication clearance.

Integrated preservation evidence includes GitHub collection and sourcing failure tests (I1), committee/provider validation including streaming and queued jobs (I2), email, offer, interview and workflow outcome tests (I3), historical candidate projection, export, cache and queue tests (I4), and workspace permission and network-boundary tests (T1a). The private acceptance exhibits stay outside the branch. Public milestone evidence remains in the roadmap and local acceptance files.

## Previous behavior and reviewed assignment

The legacy schema has identifiers and relationships but no trusted workspace mapping for existing recruiting data. No real records were queried or classified. An email, organization name, creator string, GitHub username, candidate relationship or current workspace membership cannot establish historical ownership by itself. Retained candidate or job records may be eligible when an authorized operator can reconcile them to independent ownership evidence, such as a controlled tenant import manifest or a prior audited tenant-specific event.

The migration adds a nullable, default-free `workspace_id` to each covered table and leaves every existing row unassigned. A private operator routine accepts one reviewed record, a specific active workspace, an opaque evidence reference and the fingerprint captured during review. It locks the record and validates the fingerprint and relationships before assigning it. The assignment and audit row commit together. Identical replay returns the existing assignment. Stale evidence, conflicts, deleted records, invalid workspaces and missing required parents are rejected. The runtime role cannot set ownership, and established identity and ownership are immutable through this routine. Administrative ownership corrections need a separate reviewed procedure.

| Resources | Evidence required |
|---|---|
| Candidates, datasets and jobs | An independent record of ownership for each root record. Any recorded candidate dataset must already be verified to the same workspace. |
| Assessments and communication | Embedded assessment scores inherit visibility from the candidate. Email and assessment attempts require individually reviewed evidence and a verified candidate. Historical delivery stays unverified. |
| Interviews, offers, candidate timeline and workflow audit | Individual evidence and a same-workspace candidate. Attachments, signed links and calendar providers need their own ownership verification. |
| JD matches and evaluation traces | Match requires both candidate and job in the same workspace. A trace requires a candidate or job and same-workspace ownership for every linked parent. Assignment does not validate old AI output. |
| Sourced prospects | A verified job, plus a verified same-workspace candidate when linked. The reviewer string is legacy metadata and outreach remains restricted. |
| AI and GitHub caches | Retain the existing cache rows unassigned. The operator routine excludes both cache tables. Rebuild a workspace-aware cache under the later evidence and storage design. |
| Queues and jobs | No trustworthy tenant context is established for existing Redis payloads, result IDs or workers. Leave pending and completed history alone and retain the external-effect pauses. T4 establishes tenant-aware job identity, authorization, queue isolation and reconciliation. |

## Data access and rollback

Direct table and column privileges and owned sequence privileges are withheld from ordinary client roles. Restrictive RLS policies provide a second hold against legacy permissive policies if a grant is accidentally restored. Known application match and import RPCs also deny client execution. Parent links are checked by same-workspace foreign keys for new assignments and subsequent link changes. The constraints are left `NOT VALID` for explicit staging review and validation in T1c. The application service role still has legacy recovery access. The hosted route restriction and operational C1 controls remain essential until scoped repository access is deployed and verified.

Operators should compare aggregate assigned, unassigned and total counts per family before and after each reviewed batch. Keep review manifests, hashes and evidence references private. Compute the reviewed hash in a UTC session with `encode(sha256(convert_to((to_jsonb(row_data) - 'workspace_id')::text, 'UTF8')), 'hex')`. Capture it at review time. Do not compute a new hash solely because an old attestation failed. A PostgreSQL transaction failure rolls back the candidate assignment and audit insert together. For operational rollback, stop further assignments, retain evidence and restriction, and resolve ownership disputes before attempting a forward correction.

## Actual validation scope

The local test uses embedded PostgreSQL with pgvector, the repository master schema and ordered migrations. It covers all 13 resource families, automatic quarantine, reviewed assignment, replay, stale evidence, ambiguous relations, orphaned records, wrong-workspace mutations, revoked table/column/sequence/RPC privileges, restrictive RLS after a simulated grant, service-role restrictions and unchanged record payloads. [PGlite extension documentation](https://pglite.dev/extensions/)

Reproduce with external tool dependencies, outside the workspace dependency tree.

```sh
npm install --prefix /path/to/test-tools --save-exact @electric-sql/pglite@0.6.3 @electric-sql/pglite-pgvector@0.1.3
node scripts/check-workspace-record-ownership.cjs /path/to/test-tools
```

The master schema declares a legacy `job_match_results.reasoning` field and the repository match contract expects later fields such as `recommendation`. Rehearsal covered ownership links independently of that mismatch. T1c staging must compare the deployed catalog, baseline schema and application DTOs before enabling those routes.

## Verification and status

| Check | Actual result |
|---|---|
| Integrated root suite | 210 passed across 34 files. The T1b checkout rerun also passed. |
| Integrated backend suite | 290 passed across 45 files. The T1b checkout rerun also passed. |
| Builds and type checks | Root TypeScript, NestJS TypeScript/build, and Next.js production webpack build passed on the integrated baseline. T1b adds SQL, a local SQL test and documentation. |
| Integrated identity checks | T1a migration rehearsal and the Next.js standalone HTTP smoke passed using isolated fixture data. |
| T1b SQL test | Passed. All 20 synthetic records were preserved. The migration alone assigned zero rows. The operator fixture assigned 13 reviewed records and left 7 quarantined. |

T1a local verification is accepted. T1b is locally verified and awaiting review. Phase I remains LOCAL PASS. Staging verification, remote publication and production promotion are separate open gates. C1 remains PARTIAL, with the application restricted and the production schema frozen.

## T1c and staging

Validate composite constraints and add workload-specific indexes in staging. Review default and inherited grants, every exposed schema, remaining routines and views. Replace the temporary client hold only with verified scoped policies and repository authorization. Test two workspaces through the API, direct database roles, storage signing and access, and queued/stale job execution. Establish controlled retention and lifecycle behavior for owned and quarantined records. Test native Postgres contention, recovery procedures and actual platform roles. Keep the Phase I synthetic plan and the C1 database freeze in effect. No existing staging bindings were confirmed.

## Publication plan

Remote main and its workflow files are unchanged. The owner verified no enabled classic protection or rulesets, no open PRs and no committed root license. The local integration branch is for review.

1. Approve a safe commit range rooted at the reviewed main reference. Keep C1 incident evidence, private operating details, candidate data and the recovery ref outside the publication range. Scan commit-by-commit for credentials and sensitive files, review generated assets and verify third-party licenses and notices, including transitive dependencies. Decide the root license separately.
2. Propose a main ruleset that requires pull requests, a designated reviewer, stale-approval handling, and stable required checks. Block force pushes and deletion. Require explicit owner approval for changes to rules or contributor permissions. Verify fork PRs run with read-only tokens, synthetic inputs, and no production credentials or privileged deployment workflow.
3. Consolidate the overlapping workflows into one CI entry point covering root checks, Nest checks, isolated ownership SQL validation and relevant infrastructure validation. Use stable job names and verify them before configuring required checks. Keep credentialed deploys separate from contributor CI.
4. Verify Vercel Git integration, ignored-build settings, preview protection and environment bindings for the exact branch first. A feature push can trigger a preview independently of Actions. Confirm isolation or approve disabling that trigger before any push. No deployment or publication is included in this milestone.
5. Use a narrow feature branch and a reviewable PR with the actual test results, migration impacts, rollback and known blockers. Review by commit or capability. Do not change main directly.

See [GitHub rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets) and [Vercel Git deployment behavior](https://vercel.com/docs/git).
