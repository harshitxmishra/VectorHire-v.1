# VectorHire

VectorHire is a recruiting workspace for organizing candidate records, job requirements, interviews and hiring activity. It gives recruiters bounded views of their own workspace and keeps imports, approvals and candidate changes traceable. The synthetic preview lets contributors explore the product without access to recruitment records.

## What works today

| Status | Capabilities |
| --- | --- |
| Synthetic preview | Browse the fixture-backed interface at `/preview`. |
| Locally verified foundation | Server-verified workspace membership, candidate directory and detail, jobs and interviews, dashboard aggregates, audited CSV export, scoped record changes and durable dataset imports. Offer responses require a matching durable record. |
| Restricted | Live recruitment, outbound connectors, document ingestion and unverified historical records. Hosted staging and production promotion remain open. |
| Locally verified intelligence | Versioned evidence, hybrid retrieval, evaluation/review, candidate comparison, durable ingestion and attachment cleanup. Hosted verification remains open. |

Hybrid staging runs Next/Nest, workers, MiniLM and PDF extraction locally against a separately approved synthetic Supabase project. Runtime configuration and frontend integration contracts are in [the active handoff](AGENTS.md#active-integration-handoff). Both existing Supabase projects are denied by this gate. This does not establish fully hosted deployment readiness.

## Architecture

```mermaid
flowchart LR
    Browser["Recruiter browser"] --> Web["Next.js UI and same-origin API gateway"]
    Browser --> Preview["Synthetic preview"]
    Web --> API["NestJS versioned API"]
    API --> Identity["Workspace membership and permissions"]
    API --> Domains["Candidates, jobs, interviews, offers and datasets"]
    Identity --> DB[("Supabase Auth and PostgreSQL")]
    Domains --> DB
    Worker["Dataset worker"] --> DB
    Domains --> Storage["Private attachment signing"]
```

The modular monolith uses Next.js and React for the frontend, NestJS for the versioned API, TypeScript and Zod for contracts, and PostgreSQL with Supabase Auth and RLS for identity and data. The dataset worker uses PostgreSQL. Redis and BullMQ remain available for isolated legacy regression fixtures. Vitest covers the root and backend suites. PGlite and native PostgreSQL support synthetic migration rehearsals.

The server verifies active workspace membership, workspace keys keep related records consistent, and historical records with unknown ownership remain quarantined. Scoped mutations use bearer authentication and record receipts and audit events transactionally. A worker retains ambiguous external outcomes for reconciliation. See the [architecture and domain boundaries](docs/ARCHITECTURE.md) and the [workspace identity decision](docs/adr/0001-workspace-identity.md).

## Engineering evidence

| Verification | Recorded local result |
| --- | --- |
| Candidate listing | **677,587 → 4,660 JSON bytes** on native PostgreSQL (99.3% smaller). The comparison is a legacy-shaped full transfer of 1,200 assigned rows versus a filtered, 20-row page. Fixtures also included 4,000 quarantined candidates and 1,200 evaluations across eligible and historical versions. [T2a benchmark](docs/production-readiness/24_T2A_LOCAL_ACCEPTANCE.md) |
| Dashboard and Analytics | **Four initial requests → one per view** (75% fewer). The native benchmark used 1,201 candidates, 1,201 jobs and 1,100 interviews. Local query-shape payloads were **1,741,919 → 1,032 JSON bytes**. [T2b benchmark](docs/production-readiness/25_T2B_LOCAL_ACCEPTANCE.md) |
| Tenant constraints | **12 validated constraints** in the synthetic database rehearsal. [T1c acceptance](docs/production-readiness/23_T1C_CONSOLIDATED_T1_ACCEPTANCE.md) |
| Foundation regression | **217 root tests** across 37 files and **299 backend tests** across 50 files passed in the recorded run, along with root type checking and both production builds. [Foundation acceptance](docs/production-readiness/26_FOUNDATIONS_LOCAL_ACCEPTANCE.md) |

Measurements use synthetic fixtures. The payload comparisons measure different query shapes without HTTP or browser timing. Hosted performance and service-level targets remain unmeasured.

## Local development

Use Node.js 22, pnpm 11.25.0 and npm. From the repository root:

```sh
pnpm install --frozen-lockfile
npm --prefix backend ci
pnpm dev --hostname 127.0.0.1
```

Open [the local synthetic preview](http://127.0.0.1:3000/preview). This path uses bundled fixtures. For workspace development, copy [the root environment example](.env.example) to `.env.local` and [the backend example](backend/.env.example) to `backend/.env`. Supply only credentials for a dedicated local Supabase instance and start Nest with `pnpm run dev:backend`. Leave connector and legacy flags off unless you are testing the isolated fixture they enable. Use [the contributor setup](CONTRIBUTING.md) for the migration baseline and optional worker.

```sh
pnpm test
pnpm run test:backend
pnpm run test:integration
pnpm exec next typegen
pnpm exec tsc --noEmit
pnpm run build:backend
pnpm run build
```

The [validation workflow](.github/workflows/ci.yml) runs local-style checks and synthetic database rehearsals on GitHub. The [reusable infrastructure workflow](.github/workflows/ci-cd.yml) validates Terraform and builds a local container image. Both workflow definitions use read-only repository permissions.

## Repository map

| Path | Purpose |
| --- | --- |
| `app/`, `components/` | Next.js routes, gateway, views and preview |
| `backend/src/` | NestJS domain modules and worker entry points |
| `lib/` | Shared contracts, validation and compatibility code |
| `supabase/migrations/`, `scripts/` | SQL migrations and synthetic database verification |
| `test/`, `backend/test/` | Root, backend and integration tests |
| `docs/`, `infra/` | Architecture, acceptance evidence and infrastructure definitions |

## Roadmap and contributions

The [master roadmap](docs/production-readiness/00_MASTER_ROADMAP.md) tracks staging verification, evidence and retrieval work, and recruiter-facing capabilities. Use [AGENTS.md](AGENTS.md) for the current engineering handoff, [CONTRIBUTING.md](CONTRIBUTING.md) for contributor setup, and [SECURITY.md](SECURITY.md) for private vulnerability reporting.

Licensing is pending owner approval. This checkout currently includes no project license grant.
