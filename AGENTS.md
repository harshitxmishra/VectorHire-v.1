# VectorHire development handoff

Start with [README.md](README.md) for setup, [architecture](docs/ARCHITECTURE.md) for domain contracts, and the [master roadmap](docs/production-readiness/00_MASTER_ROADMAP.md) for milestone status. [Foundation acceptance](docs/production-readiness/26_FOUNDATIONS_LOCAL_ACCEPTANCE.md) records reproducible evidence and outstanding hosted checks.

## Architecture and working rules

- Next.js owns UI and the same-origin gateway. NestJS owns versioned APIs and application use cases. Domain modules own their records. Shared contracts and compatibility code live under `lib/`.
- PostgreSQL carries tenant ownership, audit and durable job state. Authenticated calls require server-verified membership. Keep workers separate from web ingress and bind operations to the original workspace and authorized actor.
- Use narrow DTOs, explicit result states and existing domain contracts. Keep changes reviewable and scoped. Follow [engineering standards](docs/ENGINEERING_STANDARDS.md) and use Conventional Commits.
- Keep fixture data isolated and use synthetic records and provider fakes. Keep credentials, real records and incident artifacts outside Git. Production is restricted and its schema is frozen. Staging checks require separate isolated infrastructure. Leave connectors, migrations against hosted databases and deploys off unless separately authorized.

## Commands

Use Node.js 22, pnpm 11.25.0 and npm. Run `pnpm install --frozen-lockfile`, `npm --prefix backend ci`, and `pnpm dev --hostname 127.0.0.1`. Open `/preview` for the fixture tour. For isolated workspace work use the two tracked environment examples and [CONTRIBUTING.md](CONTRIBUTING.md). The local dataset worker can run without Redis.

Run affected suites first. Full verification uses `pnpm test`, `pnpm run test:backend`, `pnpm run test:integration`, `pnpm exec next typegen`, `pnpm exec tsc --noEmit`, `pnpm run build:backend` and `pnpm run build`. Use the synthetic SQL rehearsals documented in the acceptance reports for changes to migrations, privileges or ownership.

## Development state

- Phase I and consolidated T1 passed locally. Scoped T2 reads, transactional writes and dataset worker slices have local verification. The consolidated T2c–T4 foundation remains partial. Staging and production promotion are open. C1 remains partial.
- Phase E runs locally on `codex/phase-e-evidence`. NestJS serves evidence retrieval and evaluation under the versioned workspace gateway. The existing loopback fixture hold applies, and evaluation writes and fixture intake require bearer authentication. Intake further requires `VECTORHIRE_LOCAL_EVIDENCE_INGESTION=true` and a database-owner-enabled synthetic workspace.
- Search and dossiers label partial results. Automated preparation and direct evaluation submissions require complete stored context. The database resolves current candidate, job, rubric and evidence versions and verifies exact quotes before persisting an evaluation. Missing evidence remains explicit and review does not change candidate status.
- The [Phase E checkpoint](docs/production-readiness/27_PHASE_E_LOCAL_ACCEPTANCE.md) gives the local database-backed Nest test and the isolated-staging checklist. Local Git source ingestion and the fixture embedding lifecycle are verified. Hosted Auth/PostgREST, production-source ingestion and provider verification remain open. Follow the existing roadmap for later recruiter workflows.
- Phase U is in progress on `codex/phase-e-evidence`. Job detail exposes versioned competency rubric editing with explicit user-authored criteria; no criteria are inferred. The Evidence Workbench dossier reads current workspace-scoped evidence and displays source citations, revisions, freshness and partial-collection labels. Comparison uses the existing approved/current endpoint, with findings hidden for all other review states. Interview prompts use the existing commit-pinned source-code endpoint and surface partial collection; unmatched evidence yields no generated prompt. Candidate evidence search sends natural-language text through the existing lexical endpoint and clearly labels that semantic query interpretation is not configured. Consolidated accessibility checks remain queued.
