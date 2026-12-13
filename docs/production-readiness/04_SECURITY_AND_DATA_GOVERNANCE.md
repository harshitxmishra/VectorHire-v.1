# Security and data governance

## Immediate containment and approval

Prior direct observation confirmed a public candidate API response with contact fields. Prior authorized catalog inspection confirmed permissive candidate, trace and prospect policies. The planning pass used static inspection and public health routes. Exposure duration, record provenance, third-party access and modification are unknown.

| Order | Action | Approval and verification |
|---|---|---|
| 1 | Restrict recruitment routes and approved public origins, including legacy routes and previews with any production bindings. If selective containment cannot be guaranteed, gate the hiring application completely. | Explicit production Vercel/backend change approval. Verify access policy with unauthenticated synthetic or metadata-only checks. |
| 2 | Remove dangerous anonymous Supabase grants and policies, inventory exposed functions, tables and storage. Protect database access independently of frontend restrictions. | Explicit production SQL/grants approval. Stage a transactional catalog change and review impact on supported UI flows. Verify permission metadata and run access tests on staging fixtures. |
| 3 | Preserve access, deployment, auth, and database logs with controlled reviewer access. Identify first exposure and whether records are real. | Authorized metadata and runbook preparation can proceed. Request approval for production log export, new retention/storage settings or access expansion. Restrict copied evidence to incident responders. |
| 4 | If credential exposure is established, rotate affected secrets and reconcile dependent systems. Escalate notification decisions to the data owner and legal/privacy lead. | Explicit operational approval for rotation or notification. Record timing and impact. |

Close steps 1 and 2 as a single containment objective. Restoring a permissive path is outside normal rollback. Restrict the surface if an access change disrupts the workflow. See the [Supabase RLS guide](https://supabase.com/docs/guides/database/postgres/row-level-security).

**Parallel integrity restriction.** Until I passes, keep production evaluation, GitHub intelligence and sourcing unavailable for real hiring. Where production configuration cannot reliably disable all consumers, apply route/worker restrictions under explicit approval. Gate offer issuance, outreach and calendar success states where persistence or provider confirmation cannot be proved. Use approved, access-controlled metadata to identify potentially affected results. Local test and preview fixtures can retain synthetic outputs through an isolated entry point.

## Boundary inventory

| Surface | Control and synthetic verification |
|---|---|
| Legacy API, Next gateway, Nest API | Enumerate every method and producer. Requests without a session fail. Users in a different workspace cannot read, change, export or enqueue by guessed identifier. Explicitly allow only health, login and narrow signed-link contracts. Test expired sessions, CSRF where cookie-authenticated writes apply, and explicit roles per operation. |
| Supabase, functions, storage, caches | Audit grants, RLS predicates, definer function execution, views, Realtime, storage and cache key scope. Test as anon, two tenants, restricted recruiter and worker. Give service-role access to narrowly defined maintenance functions with no browser import path. |
| Files and SSRF | Keep provider allowlists and per-hop validation. Apply DNS/address controls and deny internal egress at the worker network layer. Set streaming byte, content type and deadline limits and quarantine uploads before extraction. Test redirects, oversized files, invalid MIME and expired signed URLs with local fixtures. |
| Jobs and effects | Tenant-scope enqueue, status, cancellation and retry. Snapshot actor and approval at request time, recheck authority for effects. Make approval single-use and idempotent. Protect failed job inspection and replay behind operator roles. |
| OAuth, webhooks and offer links | Bind OAuth state to user, workspace and redirect. Encrypt secrets and scope permissions. Validate signatures and replay windows. Scope offer tokens to an action and expiry, support revocation and audit redemption. Avoid bearer tokens in logs. |
| Logs and AI providers | Allowlist structured fields. Strip names, resumes, tokens and raw prompts from logs. Keep provider routing to approved destinations per workspace and enforce budgets. Test malicious embedded instructions using synthetic evidence and verify no action tool invocation. |
| Lifecycle and oversight | Identify data owner and purpose. Define encrypted storage, retention, candidate access/export, deletion across embeddings and replicas, and backup expiry. Record action, actor, workspace, evidence version and outcome. Apply deletion policies to queue artifacts and providers. |

Pilot threat model owners must sign the route and data inventory. Legal/privacy review determines applicable employment and privacy obligations, notice requirements, and data processor terms for the chosen customer and jurisdiction.
