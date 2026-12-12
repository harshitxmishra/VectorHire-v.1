# VectorHire V2 — Prioritized Implementation Roadmap

## 1. Current Product Maturity Assessment

- **Maturity Level**: **Pre-Commercial Alpha / Functional Prototype**.
- **Strengths**: Solid Next.js 16 + NestJS 11 + BullMQ + Supabase foundation, 461 passing unit/integration tests, working SSE Agent Brain UI, HMAC offer portal, and SSRF protection.
- **Why Not Ready for Paying Customers**: Unauthenticated Next.js API routes exposing candidate PII, zero multi-tenancy/workspace isolation, unrestricted shared demo account, silent synthetic fallbacks in AI/GitHub services, missing interviewer feedback scorecards, and no recruiter UI to create formal offer letters.

---

## 2. Top 10 Commercial Launch Blockers (P0)

1. **VH2-SEC-001**: 31/36 Next.js API routes are unauthenticated (including PII CSV export, email dispatch, offer creation, and AI execution).
2. **VH2-SEC-002**: Zero multi-tenancy (`workspace_id` missing on all tables) and permissive `USING (true)` RLS policies.
3. **VH2-SEC-003**: Shared demo account (`POST /api/auth/demo`) has full write, email, AI, and delete access with no sandbox isolation.
4. **VH2-AI-001**: Synthetic fallbacks in `repo-interrogator.ts`, `github-service.ts`, `hiring-committee.ts`, and `sourcer-agent.ts` fabricate data on errors.
5. **VH2-AI-002**: Direct prompt interpolation of untrusted resume/GitHub content without delimiter isolation.
6. **VH2-SEC-004**: Hardcoded `OFFER_SIGNING_SECRET` fallback + unescaped HTML interpolation in `renderOfferDocumentHtml`.
7. **VH2-SEC-005**: Non-`HttpOnly` `sb-access-token` cookie and missing Next.js `middleware.ts`.
8. **VH2-FEAT-001**: No recruiter UI calls `POST /api/offers` (cannot issue formal token-backed offers from the app).
9. **VH2-FEAT-002**: No interview scorecard / human feedback persistence (`interviews` table & UI).
10. **VH2-PROD-001 / PROD-002**: Non-persistent Redis in `docker-compose.yml` and local-disk CSV staging in `DatasetWorker`.

---

## 3. Features to Remove or Consolidate

- **Remove**: `app/hiring-campaigns/page.tsx` (hardcoded mock stub with no persistence).
- **Consolidate**:
  - Merge `app/ai-evaluation/page.tsx` dropzone into Candidate Import & Profile.
  - Merge `app/github-insights/page.tsx` into Candidate Profile -> Technical Evidence tab.
  - Merge `app/assessments/page.tsx` into Job Pipeline stage actions.
  - Eliminate duplicate Next.js `app/api/*` business logic in favor of authenticated NestJS `/api/v1/*` endpoints (keeping Next.js API routes only for SSR/BFF auth cookies if needed).

---

## 4. Proposed V2 Architecture & Recommended Sequence

| Phase | Focus | Key Deliverables | Est. Effort |
| :--- | :--- | :--- | :---: |
| **Phase 1: Security, Multi-Tenancy & Auth (P0)** | Commercial safety & isolation | Workspace schema + strict RLS, `@supabase/ssr` `HttpOnly` cookies + `middleware.ts`, 6-digit Email OTP verification, password reset, lock down all 36 Next.js routes / consolidate on NestJS `SupabaseAuthGuard`, RBAC guards, sandboxed demo workspace, `OFFER_SIGNING_SECRET` + HTML-escaping fix. | **14–16 days** |
| **Phase 2: AI Integrity & Core Workflow Completion (P0/P1)** | Truthful AI & full E2E hiring loop | Remove all synthetic fallbacks, add commit-pinned evidence & bounded budgets, prompt-injection delimiters, Zod output validation, `AbortController` timeouts, decision-support framing, Interview Scorecards (`interviews` migration + UI), Recruiter Offer Creation drawer (`POST /api/offers`), server-side state-machine + `workflow_audit_logs`. | **12–14 days** |
| **Phase 3: V2 Design System, IA & UX Modernization (P1/P2)** | Linear/Attio/Ashby-grade UI | Remove `hiring-campaigns`, consolidate 6-item sidebar, `lib/design-tokens.ts` (fix 0–100 score scale & raw hexes), `DataTable`, `SectionCard`, `ConfirmDialog`, `⌘K` Command Palette, Settings persistence + live health checks, Landing/OTP/Onboarding screens. | **12–15 days** |
| **Phase 4: Production Hardening & Scale (P1/P2)** | Reliability & observability | Persistent Redis + S3-backed `DatasetWorker`, `pgvector` HNSW indexes + batch matching, idempotency keys, DLQ monitoring, Resend/SES email migration, GDPR retention/erasure, strict `--frozen-lockfile` CI + live browser E2E suite. | **8–10 days** |

**Total Estimated Effort (1–2 Senior Full-Stack Engineers):** ~**46–55 engineering days** (~9–11 weeks, or ~5–6 weeks with two engineers in parallel).

---

## 5. Open Questions Requiring Product-Owner Approval

1. **API Consolidation**: Should we deprecate all 36 `app/api/*` handlers and route 100% of data/AI calls through NestJS `/api/v1/*` (recommended), or retain Next.js BFF routes?
2. **Demo Experience**: Should the public demo be a **read-only pre-seeded sandbox workspace** (zero email/AI mutation cost) or an **ephemeral per-session sandbox** with strict AI rate limits?
3. **Email Provider**: Confirm **Resend** vs. **AWS SES** for Supabase Auth OTPs and candidate transactional emails (replacing Gmail SMTP).
4. **Campaigns Disposition**: Confirm removing `/hiring-campaigns` completely from V2 navigation until a real multi-job campaign model is scoped for V2.1.
5. **Commercial Licensing & Data Retention**: Confirm default candidate PII retention period (e.g., 180 or 365 days) and workspace data export requirements.
