# VectorHire V2 — Current State Inventory

**Audit Date:** 2026-11-26  
**Repository:** `C:\Users\hp\Desktop\VectorHire-v.1`  
**Branch / Commit:** `main` (`aa2e7cd`, clean working tree relative to tracked files; `.next/` and `backend/dist/` build artifacts present locally)  
**Live Deployment Checked:** `https://vector-hire-v-1.vercel.app/candidates` (HTTP `200 OK`, `<title>VectorHire</title>`, `138,124` bytes HTML)  
**Interactive Browser Audit:** **NOT VERIFIED** (`chrome_devtools` MCP could not connect because Chrome remote debugging / `DevToolsActivePort` is not active on the host).

---

## 1. Architecture & Tech Stack Inventory

| Layer | Technology / Version | Evidence |
| :--- | :--- | :--- |
| **Frontend** | Next.js `^16.2.9`, React `^19.0.0`, TypeScript `^5`, `output: 'standalone'`, `reactStrictMode: false` | [package.json](file:///C:/Users/hp/Desktop/VectorHire-v.1/package.json#L24-L38), [next.config.mjs](file:///C:/Users/hp/Desktop/VectorHire-v.1/next.config.mjs#L8-L10) |
| **UI System** | Microsoft Fluent UI v9 (`@fluentui/react-components ^9.74.1`, `@fluentui/react-icons ^2.0.329`) + Griffel (`makeStyles`). **No Tailwind, Radix, or shadcn.** | [package.json](file:///C:/Users/hp/Desktop/VectorHire-v.1/package.json#L19-L20), [app/providers.tsx](file:///C:/Users/hp/Desktop/VectorHire-v.1/app/providers.tsx#L1-L196) |
| **Backend** | NestJS `^11.0.11` (Express), TypeScript `^5.8.2`, `helmet ^8.3.0`, `@nestjs/throttler ^6.5.0`, `class-validator ^0.14.1`, global prefix `/api/v1` | [backend/package.json](file:///C:/Users/hp/Desktop/VectorHire-v.1/backend/package.json#L16-L36), [backend/src/main.ts](file:///C:/Users/hp/Desktop/VectorHire-v.1/backend/src/main.ts#L29-L53) |
| **Database** | Supabase / PostgreSQL (`@supabase/supabase-js ^2.108.2`), `pgvector` (`vector(768)` in `0010_pgvector_and_caching.sql`), 11 SQL migrations (`master_schema.sql` + `0002`–`0011`) | [supabase/master_schema.sql](file:///C:/Users/hp/Desktop/VectorHire-v.1/supabase/master_schema.sql), [0010_pgvector_and_caching.sql](file:///C:/Users/hp/Desktop/VectorHire-v.1/supabase/migrations/0010_pgvector_and_caching.sql) |
| **Queue / Workers** | Redis (`ioredis ^6.0.0`) + BullMQ (`^6.3.4`), 6 queues/workers (`demonstrator`, `ai-evaluation`, `resume-processing`, `github-processing`, `dataset-processing`, `email-processing`) | [backend/src/queue/queue.constants.ts](file:///C:/Users/hp/Desktop/VectorHire-v.1/backend/src/queue/queue.constants.ts#L1-L8) |
| **AI Providers** | `@google/genai` (`gemini-2.5-flash` default) + OpenAI-compatible fallback (`grok`, `groq`, `openrouter`, `openai`) | [lib/ai/providers/index.ts](file:///C:/Users/hp/Desktop/VectorHire-v.1/lib/ai/providers/index.ts#L5-L72) |
| **Storage & Email** | AWS S3 (`@aws-sdk/client-s3`), Google Drive/Calendar (`googleapis`), Nodemailer Gmail SMTP (`nodemailer`) | [package.json](file:///C:/Users/hp/Desktop/VectorHire-v.1/package.json#L17-L25) |
| **Deployment / IaC** | Vercel (frontend via `VERCEL_DEPLOY_HOOK`), Render (`render.yaml` for backend + Redis), Docker Compose (`docker-compose.yml`), AWS Terraform (`infra/terraform/*.tf`) | [render.yaml](file:///C:/Users/hp/Desktop/VectorHire-v.1/render.yaml), [docker-compose.yml](file:///C:/Users/hp/Desktop/VectorHire-v.1/docker-compose.yml), [ci-cd.yml](file:///C:/Users/hp/Desktop/VectorHire-v.1/.github/workflows/ci-cd.yml) |

---

## 2. Environment Variable Inventory (Names Only)

| Category | Variable Names |
| :--- | :--- |
| **Supabase** | `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| **Redis / BullMQ** | `REDIS_URL`, `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_TLS` |
| **Server / URLs** | `NODE_ENV`, `PORT`, `BACKEND_PORT`, `BACKEND_URL`, `NEXT_PUBLIC_BACKEND_URL`, `FRONTEND_URL`, `CORS_ORIGINS`, `NEXT_PUBLIC_APP_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_URL` |
| **AI Providers** | `AI_PROVIDER`, `GEMINI_API_KEY`, `GROK_API_KEY`, `GROK_MODEL`, `GROQ_API_KEY`, `GROQ_MODEL`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL` |
| **Email** | `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `DEMO_EMAIL_OVERRIDE`, `RESEND_API_KEY` |
| **GitHub & OAuth** | `GITHUB_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_REFRESH_TOKEN` |
| **AWS S3** | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_DEFAULT_REGION`, `AWS_S3_BUCKET_NAME` |
| **Auth / Security** | `DEMO_EMAIL`, `DEMO_PASSWORD`, `OFFER_SIGNING_SECRET`, `JWT_SECRET`, `VITEST` |

---

## 3. Architectural Duplication, Obsolete Artifacts & Discrepancies

| ID | Priority | Severity | Finding | Evidence |
| :--- | :---: | :---: | :--- | :--- |
| **VH2-INV-001** | **P0** | **Critical** | **Dual API Layer (Split-Brain)**: Next.js `app/api/**` has 36 route handlers that bypass NestJS `/api/v1/*` and import `lib/services/*` + `SUPABASE_SERVICE_ROLE_KEY` directly, while `next.config.mjs` also proxies `/api/v1/:path*` to NestJS. Auth, validation, and throttling enforced in NestJS are missing on 31 of 36 Next.js routes. | [next.config.mjs](file:///C:/Users/hp/Desktop/VectorHire-v.1/next.config.mjs#L14-L22), [backend/src/app.module.ts](file:///C:/Users/hp/Desktop/VectorHire-v.1/backend/src/app.module.ts#L54-L71) |
| **VH2-INV-002** | **P1** | **High** | **Unused `pgvector` Schema**: Migration `0010` adds `vector(768)` columns and `match_candidates_to_job()` RPC, but zero application files call them; matching still runs per-candidate LLM prompts. | [0010_pgvector_and_caching.sql](file:///C:/Users/hp/Desktop/VectorHire-v.1/supabase/migrations/0010_pgvector_and_caching.sql#L5-L73) |
| **VH2-INV-003** | **P2** | **Medium** | **Unused Root Dependencies (`openai`)**: Root `package.json` includes `openai ^6.45.0` while `lib/ai/providers/openai-compatible.ts` uses native `fetch`; `RESEND_API_KEY` is declared in `.env.example` but Nodemailer Gmail SMTP is used. | [package.json](file:///C:/Users/hp/Desktop/VectorHire-v.1/package.json#L26), [.env.example](file:///C:/Users/hp/Desktop/VectorHire-v.1/.env.example#L79) |
| **VH2-INV-004** | **P2** | **Medium** | **Unused Frontend Component (`ShortlistDialog`)**: Implemented in `components/candidates/ShortlistDialog.tsx` (`lines 1-102`) but not imported or wired into `app/candidates/page.tsx`. | [ShortlistDialog.tsx](file:///C:/Users/hp/Desktop/VectorHire-v.1/components/candidates/ShortlistDialog.tsx#L1-L102) |
| **VH2-INV-005** | **P2** | **Low** | **Test Count Discrepancy vs. README**: Commit `aa2e7cd` README states `511 tests`, whereas live local execution of `npm test` + `npm --prefix backend run test` ran **461 tests** (`174` root + `287` backend). | `npm test` & `npm --prefix backend run test` output (`2026-11-26`) |

---

## 4. Verified Baseline Build & Test Inventory

- **Root TypeScript (`npx tsc --noEmit`)**: Exit code `0` (clean).
- **Root Vitest (`npm test`)**: **26 test files, 174 tests passed** (`31.98s`).
- **Backend Vitest (`npm --prefix backend run test`)**: **44 test files, 287 tests passed** (`22.18s`).
- **Total Verified Automated Tests**: **461 tests across 70 test files**.
- **Limitation**: Many AI, GitHub, and committee tests exercise deterministic/synthetic fallback paths or mocked Supabase repositories rather than live Supabase/Redis/GitHub integration.
