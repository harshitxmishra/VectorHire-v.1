# VectorHire V2 — Product & Feature Audit

**Scope:** All 17 `app/` routes, 25 `components/`, 16 functional modules, and the end-to-end recruiter workflow.  
**Browser Verification Note:** Live HTTP reachability of `https://vector-hire-v-1.vercel.app/candidates` returned `200 OK` (`138,124` bytes). Interactive browser rendering, modal states, and screenshots are **NOT VERIFIED** because Chrome remote debugging (`DevToolsActivePort`) was unavailable on the host.

---

## 1. Module Disposition Matrix

| Module | Primary Files | Disposition | Rationale & Evidence |
| :--- | :--- | :---: | :--- |
| **Dashboard** | `app/dashboard/page.tsx`, `components/dashboard/*` | **IMPROVE** | Functional KPIs, attention center, and activity feed via `useAppData()`, but dense/noisy layout and no workspace scoping. |
| **Candidates Directory** | `app/candidates/page.tsx`, `components/candidates/DatasetManagerDialog.tsx` | **IMPROVE** | Functional list/Kanban toggle and CSV import; lacks direct single-candidate PDF upload, server-side pagination/filtering, and `ShortlistDialog` wiring. |
| **Candidate Profile** | `app/candidates/[id]/page.tsx` | **IMPROVE** | Rich 5-tab workspace, but `CandidateInsightsDrawer` on `/candidates` reads local state (`page.tsx:843`), `processing` status chips (`lines 792-811`) are dead UI, and no formal Offer Creation form exists. |
| **Jobs** | `app/job-descriptions/page.tsx`, `app/job-descriptions/[id]/page.tsx` | **IMPROVE** | Functional CRUD + matching runner, but lacks `status` (open/closed/draft), department, location, and uses native `confirm()` (`page.tsx:193`). |
| **Hiring Pipeline** | `components/candidates/CandidateKanban.tsx`, `lib/workflow/hiring-state-machine.ts` | **IMPROVE** | Kanban UI enforces `ALLOWED_TRANSITIONS`, but server-side `updateCandidateStatus` (`candidate-service.ts:62-80`) does **not** validate transitions or write `workflow_audit_logs`. |
| **Campaigns** | `app/hiring-campaigns/page.tsx` | **REMOVE** (or **HIDE** until V2.1) | **Confirmed incomplete client-side stub**: `DEFAULT_CAMPAIGNS` (`lines 102-130`) is hardcoded; `handleCreate` (`lines 144-167`) only mutates React state (`Date.now()`) with zero API/DB persistence. No backend routes or DB tables depend on it. |
| **AI Sourcing (HITL)** | `app/sourcing/page.tsx`, `lib/services/sourcer-agent.ts` | **IMPROVE** | Strong HITL approval queue (`PENDING_HUMAN_APPROVAL`), but `sourcer-agent.ts:66-83` silently returns 3 synthetic profiles (`elena-systems`, `marcus-distributed`, `priya-architect`) on GitHub error. |
| **Resume Intelligence** | `components/candidates/ResumeDropzone.tsx`, `lib/services/resume-service.ts` | **MERGE** | Merge ad-hoc `/ai-evaluation` dropzone into Candidate creation/profile flow so parsed resumes attach directly to candidate records. |
| **GitHub Interrogation** | `app/github-insights/page.tsx`, `lib/services/repo-interrogator.ts`, `github-service.ts` | **IMPROVE** | Core differentiator, but poisoned by synthetic repo fallbacks (`github-service.ts:265-290`, `repo-interrogator.ts:144-250`). Must adopt commit-pinned, fail-explicitly architecture. |
| **Candidate Matching** | `app/job-descriptions/[id]/page.tsx`, `app/ai-evaluation/page.tsx` | **IMPROVE** | Consolidate `/api/job-matches/*` and `/api/v1/matching*` (currently `ai-evaluation/page.tsx:283,348` uses raw `fetch` without `fetchWithAuth`) and activate `pgvector` embeddings. |
| **AI Hiring Committee & Agent Brain** | `components/ai/AgentBrainPanel.tsx`, `lib/services/hiring-committee.ts` | **IMPROVE** | Impressive SSE debate trace UI, but LLM failure falls back to hardcoded VectorHire-specific prose (`hiring-committee.ts:225-283`) and outputs a `verdict` (`hire`/`no_hire`) rather than decision-support evidence. |
| **Interviews** | `app/interview-scheduling/page.tsx`, `components/scheduling/*` | **IMPROVE** | Calendar + Meet link scheduling works, but **zero human feedback/scorecard capture** exists in DB (`master_schema.sql:113-122`) or UI. |
| **Email** | `app/assessments/page.tsx`, `lib/services/email-service.ts` | **IMPROVE** | Nodemailer SMTP works when configured, but `POST /api/emails/send` is unauthenticated and `/assessments` polls `/api/v1/...` without `fetchWithAuth`. |
| **Offers** | `app/offer/[token]/page.tsx`, `lib/services/offer-letter-service.ts` | **IMPROVE** | Public candidate portal + HMAC tokens + PDF/HTML exist, but **no recruiter UI calls `POST /api/offers`**; candidate profile only sends a plain email. |
| **Analytics** | `app/analytics/page.tsx`, `components/analytics/*` | **KEEP / IMPROVE** | Functional funnel, score distribution, and college yield charts; needs tenant-scoped server aggregation instead of full client-side candidate fetch. |
| **Settings** | `app/settings/page.tsx` | **IMPROVE** | Only Workspace/Profile tab persists (`localStorage` + user metadata). AI Engine, Email Templates (`lines 115-121`), and Integrations (`lines 249-310`) are mock toasts / hardcoded `"Connected"` badges. |
| **Public Preview** | `app/preview/page.tsx`, `lib/preview/preview-data.ts` | **DEPRECATE / MERGE** | Replace with a clean V2 Landing Page + isolated read-only interactive demo. |

---

## 2. Core Recruiter Workflow Audit & Findings

| ID | Priority | Severity | Stage / Component | Observed Behavior | Expected Behavior | Effort |
| :--- | :---: | :---: | :--- | :--- | :--- | :---: |
| **VH2-FEAT-001** | **P0** | **Critical** | **Issue Offer** (`app/candidates/[id]/page.tsx:551-581`, `app/api/offers/route.ts`) | Candidate profile "Send Offer" drawer only calls `/api/emails/send` (`type: 'offer'`). No UI creates an `offer_letters` record via `POST /api/offers`, leaving `app/offer/[token]` unreachable from normal workflow. | Recruiter fills salary, equity/bonus, start date, expiration -> calls authenticated `POST /api/offers` -> generates HMAC token URL & emails candidate. | 3d |
| **VH2-FEAT-002** | **P0** | **High** | **Human Feedback** (`supabase/master_schema.sql:113-122`, `app/api/interviews/[id]/route.ts:15`) | `interviews` table has no `feedback`, `rating`, or `scorecard` columns; `PATCH /api/interviews/[id]` only updates `status`. No UI exists to record interviewer notes. | Structured interview scorecard (rubric ratings, notes, recommendation, interviewer ID) stored on `interviews` and visible on Candidate Profile. | 3d |
| **VH2-FEAT-003** | **P1** | **High** | **Server State Machine** (`lib/services/candidate-service.ts:62-80`) | `CandidateKanban` checks `ALLOWED_TRANSITIONS`, but `PATCH /api/candidates/[id]` and `bulk-status` bypass `isValidStageTransition` and do not write `workflow_audit_logs`. | Enforce `isValidStageTransition` server-side and record every transition in `workflow_audit_logs`. | 1d |
| **VH2-FEAT-004** | **P1** | **High** | **Campaigns Stub** (`app/hiring-campaigns/page.tsx:102-167`) | Hardcoded `DEFAULT_CAMPAIGNS` and in-memory `handleCreate`; disappears on refresh. | Remove from V2 primary navigation (or replace with real DB-backed Jobs/Requisitions). | 0.5d |
| **VH2-FEAT-005** | **P1** | **Medium** | **Global Search** (`components/layout/navbar.tsx:177, 190-210`) | Top-bar `⌘K` search input only sets local state; no keyboard shortcut, no search API, no navigation. | Implement working `⌘K` command palette searching Candidates and Jobs. | 2d |
| **VH2-FEAT-006** | **P1** | **Medium** | **Settings Mock Tabs** (`app/settings/page.tsx:115-121, 249-310`) | AI Engine & Email Templates tabs fire fake save toasts; Integrations tab shows hardcoded `"Connected"`/`"Active"` badges. | Persist workspace settings in Supabase `workspaces` table and query `/api/v1/health/ready` for real integration status. | 2d |
| **VH2-FEAT-007** | **P2** | **Medium** | **Direct PDF Upload to Candidate** (`app/candidates/[id]/page.tsx:403-431`) | `Parse Resume` requires `resume_url` to already exist; no UI to upload a PDF directly onto a candidate profile. | Add `ResumeDropzone` upload to Candidate creation & profile, storing PDF in S3/Supabase Storage and triggering parsing. | 2d |
| **VH2-FEAT-008** | **P2** | **Low** | **Auth Fetch Mismatch** (`app/ai-evaluation/page.tsx:283,348`, `app/github-insights/page.tsx:118`, `app/assessments/page.tsx:121`) | Several pages call `/api/v1/...` via raw `fetch()` instead of `fetchWithAuth()`, which will 401 against NestJS `SupabaseAuthGuard` in production. | Standardize all API calls on `fetchWithAuth()`. | 0.5d |
