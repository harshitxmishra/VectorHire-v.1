# VectorHire architecture

VectorHire is a modular monolith. Next.js owns web presentation and the current compatibility API. NestJS owns the versioned API and the application modules being migrated. PostgreSQL and Redis serve the application and its workers. Shared source is currently used by both transports. The identity module shows the intended dependency direction and serves both frameworks through the same policy.

## Domain ownership

| Domain | Owns | Public boundary and dependencies |
|---|---|---|
| Identity and workspaces | Auth subject mapping, membership, permissions and audit | Server authorization returns an immutable per-request context. Other domains receive the context and do not infer roles from session metadata. |
| Candidates and datasets | Candidate records and ingestion lifecycle | Ingestion calls a candidate write interface. It owns import batches and errors, while candidate ownership and transitions stay in the candidate module. |
| Jobs and assessments | Job requirements, assessment results and eligibility evidence | Publish stable requirement and assessment references. Candidate stage changes use an explicit candidate command. |
| AI intelligence and document processing | Collection, parse and assessment results, evidence and validation | Receive minimal versioned inputs or read interfaces. Job and candidate services consume result status and validated evidence. |
| Interviews, communications and offers | Appointment records, delivery attempts and offer decisions | Each owns its durable state. Calls to external systems follow an authorized command and produce a reconciled outcome. |
| Sourcing | Prospect evidence, review and approval | Request candidate creation or communication via the owning domain interface. |
| Asynchronous processing | Queue transport, run status and retry mechanics | Worker payloads carry workspace, actor or service identity, operation ID and correlation ID. Workers re-resolve authorization and use domain command interfaces. |

Current Next.js handlers and shared repositories still contain cross-domain and unscoped reads and writes. The isolation rules apply when migrating each slice. T1b–T1c establish verified data ownership and constraints before enabling tenant-scoped application access.

## Dependency rules

- Keep transport DTOs and status mapping at the edges. Export application methods and domain contracts from a small public interface. Depend on owned ports when another domain or provider is involved.
- Only the owning module writes its tables. Use a reviewed read interface or a purpose-built read model for cross-domain queries. Use directed dependencies and test against cycles when shared modules are split.
- Version the HTTP, job and event contracts. Preserve compatibility where practical. Give every asynchronous operation an explicit idempotency key, bounded retry behavior and durable state. Distinguish delivery, acceptance and unknown outcomes.
- Propagate workspace authorization from server-resolved membership. Keep worker identity distinct from the original requester and include correlation data in structured logs without logging tokens, documents or candidate payloads.
- Share TypeScript code and the deployment unit while loads, operability and team ownership remain compatible. Keep workers separable from web ingress so they can scale or pause independently.

## Extraction strategy

Consider document and AI processing first if worker resource usage causes measurable request latency, or job age and process failures remain outside the agreed budget after independent worker scaling. Communications may justify extraction if connector credential isolation or provider outage blast radius becomes a measurable release or security constraint. Keep transactional candidate, job and offer state together until a separable consistency model is proven.

Extract incrementally behind the existing domain interface. Measure the bottleneck and agree a success threshold. Stabilize the versioned contract and ownership first, then compare shadow or synthetic results. Move the workload and data by bounded tenant or operation cohorts, with a single write owner and a paused/reconcile rollback. Introduce independent infrastructure only after the evidence supports it.

See [ADR 0001](adr/0001-workspace-identity.md) and the [engineering standards](ENGINEERING_STANDARDS.md).
