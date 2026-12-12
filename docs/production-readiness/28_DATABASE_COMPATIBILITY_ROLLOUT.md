# Candidate directory compatibility and rollout gate

On 12 December 2026 the two Vercel production deployments and GitHub main reported `aa2e7cd`. The legacy Next.js `GET /api/candidates` calls the paginated repository with an explicit column projection and a module-level Supabase client. It does not forward the request JWT or resolve a workspace. That client uses the server service key when configured and the public key otherwise. The deployed key and effective request role were not inspected. The hosted catalog reports RLS enabled, no anonymous or authenticated candidate SELECT grants, service role SELECT available, and no candidate workspace column or internal workspace schema. The migration history ends at `0011`.

The development route is `/api/v1/candidate-directory` through Next's rewrite to Nest. Next and Nest resolve the verified Auth identity and active workspace membership. Nest forwards the original access token with the verified workspace header using a public API key. The list calls the scoped RPC and detail selects explicit columns. The scoped API and production enablement are separate gates. Both gateways currently restrict recruiting to local fixtures.

## Owner-approved rollout sequence

1. Keep both deployment protections and the legacy API restrictions active. Reconcile the hosted catalog and migration history against a private schema baseline, including containment changes not recorded in the migration ledger. Rehearse against an isolated baseline with equivalent C1 grants and synthetic data. Resolve any drift before scheduling a migration.
2. Apply the following pending versions in this order, only after separate rollout approval. Confirm each file from the approved release commit and compare the post-apply catalog and history.

   ```text
   20261210063610  workspace identity
   20261210065626  record ownership
   20261210071938  tenant enforcement
   20261210131800  candidate read projection
   20261210135115  domain reads
   20261210143251  sensitive reads
   20261210143252  transactional writes
   20261210143253  async jobs
   20261210163050  evidence
   20261210163051  evaluations
   20261211045622  embedding lifecycle
   20261211110000  embedding preflight
   20261211120000  resume authorization
   ```

3. Resolve memberships explicitly. Apply verified ownership only from approved per-record evidence using the existing ownership procedure. Unassigned and conflicting records remain quarantined.
4. Rehearse the same SHA for Next and Nest behind protected ingress. Verify matching Supabase project settings and Next-to-Nest routing. Review and separately authorize a scoped production enablement design for both guards. The development fixture flags and the older application cannot serve as the production cutover.
5. Run the commands below locally. For staging use real synthetic A/B user JWTs and a staging publishable key. Check `GET /api/v1/candidate-directory?page=1&limit=2&sortBy=full_name&sortOrder=asc` through Next with `Authorization: Bearer <JWT>` and `x-workspace-id: <workspace>`. Check directory/detail, jobs, interviews, timeline, overview and evidence for A and B. Require 401 without a token, 403 for inactive/foreign workspace selection, 404 for foreign IDs under a valid workspace, and 200 with an empty page for genuine no matches. Check sensitive reads and writes by role, plus the direct Data API denial of protected columns and unassigned records. Use the Phase E isolated staging checklist for evidence APIs. Record status codes and counts only.

   ```sh
   node scripts/check-workspace-tenant-enforcement.cjs /path/to/tools --phase-e
   VECTORHIRE_PHASE_E_SQL_TOOLS=/path/to/tools npm --prefix backend test -- evidence-postgres.integration.spec.ts candidate-read-http.integration.spec.ts
   ```

6. Replace both legacy deployments with the reviewed release or keep the unused project restricted. Verify authorization through production ingress with approved synthetic users before restoring recruiter access. On failure close ingress and pause workers. Retain the narrow grants and preserve migration and request evidence. Use a compatible scoped application rollback or leave the application restricted.
