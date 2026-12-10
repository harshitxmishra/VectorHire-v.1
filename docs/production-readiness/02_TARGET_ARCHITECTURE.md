# Target architecture

## Current paths

```mermaid
flowchart LR
 B[Browser] --> V[Vercel Next.js]
 B --> S[Supabase Auth]
 V --> L[Legacy Next route handlers]
 V -->|api v1 rewrite| N[NestJS API and workers]
 L --> D[(Supabase database)]
 N --> D
 N --> Q[(BullMQ Redis)]
 L --> P[AI and external providers]
 N --> P
 B -. anonymous database grants .-> D
 A[Local skill] --> G[GitHub API]
```

The actual active NestJS and Redis hosting remains unverified. The route diagram describes source and observed entry points.

## Proposed boundaries

```mermaid
flowchart LR
 subgraph Public
 M[Marketing and synthetic demo]
 H[Agensi buyer agent] --> A[Isolated read-only skill] --> G[Public GitHub API]
 end
 subgraph Application
 W[Recruiter UI on Vercel] --> B[Same-origin gateway]
 B --> N[Versioned NestJS application API]
 S[Supabase Auth] --> N
 N --> D[(Tenant-scoped Postgres)]
 N --> J[(Scoped jobs and durable delivery intents)]
 J --> Q[(Persistent BullMQ Redis)]
 Q --> R[Worker runtime from same image]
 R --> D
 R --> O[Private object storage]
 R --> X[Policy-gated provider adapters]
 N --> T[Redacted metrics and traces]
 R --> T
 end
```

- **Request and authorization.** Vercel hosts the UI and forwards same-origin requests. Nest verifies token issuer, audience and expiry via the chosen Supabase auth integration, then resolves workspace membership and permissions for each operation. Resolve resource ownership inside scoped reads. Use user-scoped RLS for interactive data paths and limited worker identities for background actions. A browser workspace selector is an input to validate.
- **Data and transactions.** Add durable workspace ownership, tenant-qualified relationships and uniqueness, private object keys, audit events and job ownership. Enforce composite references across tenants. Record domain changes, audit, and any delivery intent in one Postgres transaction. Short-lived signed download URLs are issued after an entitlement check. Cache namespaces include tenant and source version for sensitive data.
- **AI.** Ingest bounded, isolated inputs and preserve provenance. Normalize resumes and commit-pinned repository snippets. Retrieve requirement-specific evidence, then generate structured findings with explicit gaps. Validate schema and citation bindings, retain provider/model/rubric and input digests, then show results to a reviewer. A failed collection returns partial or unavailable. Scoring and inference never cause a hiring transition. Keep synthetic evidence in the demo.
- **Async effects.** Record tenant ownership for jobs and use durable delivery intents for external effects. A transactional outbox is justified when committing a database transition and enqueueing its required effect must survive either write failing. Read-only recomputable jobs can use scoped BullMQ status plus bounded retries. Workers recheck scope, and delivery workers reconcile ambiguous provider outcomes before retrying. Initially run API and worker in one always-on service if restart and resource tests pass. Split deployment once measurements or isolation needs justify it.
- **Operations and recovery.** Trace request to DB to worker to adapter without raw candidate material in telemetry. Probe externally through Vercel and internally from the API to dependencies. Restore into an isolated environment, validate tenant constraints and reconcile incomplete delivery intents before resuming. Keep demo, staging, preview and production credentials and datasets separate.
- **Pilot and later scale.** Use a modular monolith and one regional managed stack for the pilot. Defer separate services, dedicated tenant stacks, additional regions and advanced orchestration until contractual needs or measured load justify them.
