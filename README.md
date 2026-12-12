<p align="center">
  <img src="docs/assets/vectorhire-hero-banner.jpg" alt="VectorHire OS — All-in-One AI Technical Recruiting OS" width="100%" />
</p>

<h1 align="center">VectorHire OS</h1>

<p align="center">
  <strong>All-in-One Evidence-Driven AI Technical Recruiting Operating System</strong>
</p>

<p align="center">
  <a href="https://agensi.io">
    <img src="https://img.shields.io/badge/Claude%20Agent%20%C2%B7%20agensi.io-Coming%20Soon-22D3EE?style=for-the-badge&logo=anthropic&logoColor=0B0E14" alt="Claude Agent on agensi.io (Coming Soon)" />
  </a>
  <a href="https://vector-hire-v-1.vercel.app">
    <img src="https://img.shields.io/badge/Live%20OS-vector--hire--v--1.vercel.app-3B5BDB?style=for-the-badge&logo=vercel&logoColor=white" alt="Live Deployment" />
  </a>
  <a href="https://vector-hire-v-1.vercel.app/preview">
    <img src="https://img.shields.io/badge/Interactive%20Tour-%2Fpreview-0891B2?style=for-the-badge" alt="Interactive Preview Tour" />
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16%20Turbopack-0B0E14?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/NestJS-Workers%20%2B%20BullMQ-E0234E?style=flat-square&logo=nestjs&logoColor=white" alt="NestJS" />
  <img src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20pgvector-3FCF8E?style=flat-square&logo=supabase&logoColor=0B0E14" alt="Supabase" />
  <img src="https://img.shields.io/badge/Verified%20Suite-503%20Tests%20Passing-059669?style=flat-square&logo=vitest&logoColor=white" alt="503 Tests Passing" />
</p>

> [!NOTE]
> **Deploying as a Claude Agent on [`agensi.io`](https://agensi.io) Soon**
> Alongside the full web platform, VectorHire is being deployed as a standalone **Claude Agent skill (`SKILL.md`)** for **[agensi.io](https://agensi.io)** — the MCP marketplace for AI agent skills — so Claude Code and compatible agents can load VectorHire's commit-pinned repository interrogation and technical evaluation workflows directly via MCP.
>
> Try the live web OS at **[vector-hire-v-1.vercel.app](https://vector-hire-v-1.vercel.app)** or explore the zero-login **[Interactive Preview Tour](https://vector-hire-v-1.vercel.app/preview)**.

---

## Product Visual Tour

### VectorHire OS Landing & Inline Recruiter ID Builder
Unify candidate pipelines, commit-pinned GitHub interrogation, 3-agent hiring committee debates, outbound HITL sourcing, interviews, and HMAC offer workflows under one dark-first Electric Indigo & Technical Cyan workspace with instant Dark/Light mode switching.

<p align="center">
  <img src="docs/assets/screen-landing.png" alt="VectorHire OS Landing and Recruiter ID Builder" width="100%" />
</p>

---

### Interactive 12-App OS Suite & Live Workflow Player
Switch seamlessly across every recruiting module through the squircle app launcher, global `⌘K` command search, or interactive workflow player.

<p align="center">
  <img src="docs/assets/screen-apps.png" alt="VectorHire OS 12-App Launcher and Workflow Preview Player" width="100%" />
</p>

---

### AI Match Intelligence Engine & 8-Stage Funnel
Transparent, evidence-grounded breakdowns across Deep Learning/LLMs, Distributed Systems, Production Engineering, and Architecture — paired with multi-stage hiring funnel telemetry and interview coordination.

<p align="center">
  <img src="docs/assets/screen-preview-committee.png" alt="AI Match Intelligence Engine and Hiring Funnel" width="100%" />
</p>

---

### Command Center & Multi-Tenant Workspace Portal

<table>
  <tr>
    <td width="50%" align="center">
      <strong>Recruiter Command Center (<code>/preview</code>)</strong><br/><br/>
      <img src="docs/assets/screen-preview.png" alt="Recruiter Command Center Dashboard" width="100%" />
    </td>
    <td width="50%" align="center">
      <strong>Workspace Identity Portal (<code>/login</code>)</strong><br/><br/>
      <img src="docs/assets/screen-login.png" alt="VectorHire Workspace Authentication Portal" width="100%" />
    </td>
  </tr>
</table>

---

## Core Capabilities & Integrated Modules

| Module | What It Does | Route |
|---|---|---|
| **Command Center** | Live workspace KPIs, priority queue, and pipeline activity timeline | [`/dashboard`](https://vector-hire-v-1.vercel.app/dashboard) |
| **Candidate Directory & Kanban** | Searchable talent directory, CSV ingestion, bulk actions, and 8-stage pipeline board | [`/candidates`](https://vector-hire-v-1.vercel.app/candidates) |
| **Job Descriptions & Matching** | Role rubrics and pgvector semantic similarity matching via `match_candidates_to_job` | [`/job-descriptions`](https://vector-hire-v-1.vercel.app/job-descriptions) |
| **3-Agent Hiring Committee** | Advocate, Skeptic, and Synthesizer debate with claim verification matrix & SSE traces | [`/ai-evaluation`](https://vector-hire-v-1.vercel.app/ai-evaluation) |
| **GitHub Repository Intelligence** | Commit-pinned source code interrogation and structural engineering depth signals | [`/github-insights`](https://vector-hire-v-1.vercel.app/github-insights) |
| **HITL Outbound Sourcing** | AI developer discovery with mandatory Human-in-the-Loop approval before outreach | [`/sourcing`](https://vector-hire-v-1.vercel.app/sourcing) |
| **Assessments Queue** | Track coding & technical assessment dispatches across workspace cohorts | [`/assessments`](https://vector-hire-v-1.vercel.app/assessments) |
| **Interview Scheduling & `.ics`** | Interview coordination, Google Calendar sync, and downloadable `.ics` invites | [`/interview-scheduling`](https://vector-hire-v-1.vercel.app/interview-scheduling) |
| **Hiring Campaigns & Offers** | Stage campaigns, analytics, and HMAC-signed offer letter links (`/offer/[token]`) | [`/analytics`](https://vector-hire-v-1.vercel.app/analytics) |
| **Interactive Demo Tour** | Public zero-login synthetic walkthrough of KPIs, AI scorecards, and pipeline views | [`/preview`](https://vector-hire-v-1.vercel.app/preview) |

---

## Multi-Tenant Workspace Architecture

Every visitor can browse `/` and `/preview` publicly, create their own **Recruiter ID** (`/login` or inline on `/`), and receive an isolated **`owner` workspace** automatically provisioned on first session.

```mermaid
flowchart LR
  U[Recruiter Browser] -->|HTTPS + Supabase JWT| P[Next.js proxy.ts]
  P -->|Verify Identity + Auto-Provision Workspace| W[(workspaces & workspace_memberships)]
  P -->|Inject Verified x-vh-verified-workspace| API[App Router API Routes & Services]
  API -->|Strict workspace_id Filtering| DB[(Supabase Postgres + pgvector)]
  API -->|Background Jobs| Q[NestJS + Redis BullMQ Workers]
  API -->|LLM + Repo Evidence| AI[Gemini / Groq + GitHub API]
```

### Tenant Security Highlights
- **Automatic Workspace Provisioning:** New signups without an active membership automatically receive an isolated workspace (`owner` role) inside `public.workspaces` and `public.workspace_memberships`.
- **Anti-Spoofing Transport Boundary:** [proxy.ts](proxy.ts) strips client-supplied `x-vh-verified-workspace` headers, validates Supabase auth + workspace role permissions, and injects verified context down to every Next.js route handler.
- **Database-Level Workspace Isolation:** Ordered SQL migrations (`20261212133711_workspace_data_scoping.sql` and `20261212142149_enforce_workspace_boundary.sql`) scope all 14 recruiting, tracing, and caching tables plus `import_dataset_atomic` and `match_candidates_to_job` RPCs per `workspace_id`.

---

## Run Locally

Requires **Node.js 22+**, **pnpm 11**, and **npm**.

```sh
# 1. Install root & backend dependencies
pnpm install
npm --prefix backend ci

# 2. Configure environment variables
cp .env.example .env.local

# 3. Run typecheck, unit/integration tests, and production builds
pnpm exec tsc --noEmit
pnpm test                 # 35 test files (213 tests)
pnpm run build:backend
pnpm --prefix backend run test   # 45 test files (290 tests)
pnpm run build

# 4. Launch VectorHire OS locally
pnpm dev
```

Open `http://localhost:3000` for the full VectorHire OS experience or `http://localhost:3000/preview` for the no-login product tour. The unit and integration suites use fixtures and local fakes; the workspace SQL rehearsal runs against embedded PostgreSQL without Docker. See [CONTRIBUTING.md](CONTRIBUTING.md) for optional service setup.

---

## Repository Structure

| Path | Responsibility |
|---|---|
| `app/`, `components/` | Next.js App Router pages, API routes, Fluent + Option 2 OS components (`components/os/`) |
| `backend/src/` | NestJS API server, domain modules, and BullMQ AI/GitHub/Resume/Email/Dataset workers |
| `lib/workspaces/` | Shared workspace roles/permissions (`access.ts`), auto-provisioning (`server-access.ts`), and request context |
| `lib/repositories/`, `lib/services/` | Workspace-scoped Supabase repositories, AI hiring committee, GitHub interrogator, and offer engine |
| `supabase/migrations/` | Bootstrap schema and ordered workspace identity / data scoping / boundary migrations |
| `test/`, `backend/test/` | Root (35 files / 213 tests) and backend (45 files / 290 tests) regression suites |
| `docs/` | Architecture diagrams, ADRs, engineering standards, release audits, and visual README assets |

---

## Documentation & Governance

- [Architecture Overview](docs/ARCHITECTURE.md) · [Engineering Standards](docs/ENGINEERING_STANDARDS.md) · [Workspace Identity ADR](docs/adr/0001-workspace-identity.md)
- [Contribution Guide](CONTRIBUTING.md) · [Security Reporting](SECURITY.md) · [Governance](GOVERNANCE.md) · [Changelog](CHANGELOG.md)

---

<p align="center">
  <strong>VectorHire OS</strong> · Web OS &amp; Upcoming Claude Agent on <a href="https://agensi.io">agensi.io</a> · Repository-wide licensing pending maintainer finalization.
</p>
