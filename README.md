# VectorHire

VectorHire is a technical recruiting workspace built with Next.js, NestJS and Supabase Postgres. The repository also contains BullMQ workers and an independent public-repository analysis package under `vectorhire-agent-skills/`.

The synthetic tour at `/preview` uses bundled fixtures. Workspace identity is available through the Next.js and NestJS APIs. Hosted recruiting APIs remain restricted while data ownership and workflow authorization are being verified. Email and assessment dispatch, new offer issuance, Google Calendar writes, sourcing outreach/import and durable batch matching remain paused.

## Run locally

Use Node.js 22, pnpm 11 and npm. Install dependencies and run isolated checks from the repository root.

```sh
pnpm install
npm --prefix backend ci
pnpm test
pnpm run test:backend
pnpm exec tsc --noEmit
pnpm run build:backend
pnpm run build
```

Start Next.js with `pnpm dev` and open `http://localhost:3000/preview` for the synthetic tour. The unit and integration suites use fixtures and local fakes. The workspace SQL rehearsal uses embedded PostgreSQL and runs without Docker. See [contributor setup](CONTRIBUTING.md) for the optional identity and worker services.

## Project structure

| Directory | Responsibility |
|---|---|
| `app/`, `components/` | Next.js pages, synthetic tour and compatibility API routes |
| `backend/src/` | NestJS API, domain modules, workers and integration adapters |
| `lib/workspaces/` | Shared workspace authorization contract and server membership resolver |
| `lib/repositories/`, `lib/services/` | Shared storage adapters and application services pending gradual migration |
| `supabase/` | SQL bootstrap and ordered migrations |
| `test/`, `backend/test/` | Local regression and integration tests |

[Architecture](docs/ARCHITECTURE.md) · [Engineering standards](docs/ENGINEERING_STANDARDS.md) · [Contribution guide](CONTRIBUTING.md) · [Security reporting](SECURITY.md) · [Governance](GOVERNANCE.md) · [Changelog](CHANGELOG.md)

Repository-wide licensing is pending the maintainer’s decision. The separately licensed agent package carries its own notices.
