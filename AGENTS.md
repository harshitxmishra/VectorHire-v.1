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
- The stable foundation is based on `a53779b`. Phase E work is on `codex/phase-e-evidence`. Its initial source normalization and prompt-context guards are committed. Its separate checkpoint preserves unwired evidence retrieval and evaluation modules, contracts and draft SQL migrations. Keep these drafts disabled pending review and isolated verification.
- Retrieval citations preserve collection status, and automatic evaluation preparation uses only complete collections. The NestJS modules remain unwired. The migration rehearsal and the policy for direct evaluation submissions that cite partial collections remain open.
- Continue verifying tenant-scoped provenance and immutable versioning, retrieval and embedding lifecycle, evidence-backed rubric evaluations, and failure-path coverage. Validate migration order, role grants and tenant boundaries before wiring the drafts into NestJS. Follow the existing roadmap for later recruiter workflows and ingestion milestones.
