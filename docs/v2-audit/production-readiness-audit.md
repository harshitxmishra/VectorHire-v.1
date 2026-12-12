# VectorHire V2 — Production Readiness Audit

**Scope:** API security, tenant isolation, DB indexes, queue reliability, idempotency, race conditions, logging, secrets, performance, accessibility, privacy/retention, CI/CD, test limitations, and API costs.

---

## 1. Verified Findings

| ID | Priority | Severity | Category | Source Reference | Observed Behavior | Recommended Fix | Effort |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- | :---: |
| **VH2-PROD-001** | **P0** | **Critical** | **Non-Persistent Redis in Compose** | `docker-compose.yml:11` | Redis runs with `redis-server --save "" --appendonly no`. Any container restart wipes all BullMQ queued/delayed/failed jobs. | Enable AOF persistence (`--appendonly yes --appendfsync everysec`) with a persistent volume; use managed Redis with persistence in production. | 0.5d |
| **VH2-PROD-002** | **P0** | **High** | **Shared Local Filesystem Assumption in `DatasetWorker`** | `backend/src/queue/dataset/dataset.worker.ts:16-19,78` | Worker reads staged CSVs from local disk (`dataset-staging.util.ts`), failing in multi-container or split Vercel + Render deployments. | Stage uploaded CSVs in S3/Supabase Storage and pass object keys in BullMQ job payloads. | 1.5d |
| **VH2-PROD-003** | **P1** | **High** | **Missing Vector Indexes on `pgvector` Columns** | `supabase/migrations/0010_pgvector_and_caching.sql:5-14` | `resume_embedding`, `github_embedding`, and `requirements_embedding` (`vector(768)`) have no HNSW or IVFFlat indexes. | Add HNSW (`vector_cosine_ops`) indexes when activating `match_candidates_to_job()`. | 0.5d |
| **VH2-PROD-004** | **P1** | **High** | **Non-Atomic / Non-Idempotent Mutations & Race Conditions** | `lib/services/candidate-service.ts:62-80`, `app/api/candidates/bulk-status/route.ts` | Status updates lack optimistic locking (`updated_at` / version check) and idempotency keys; concurrent Kanban moves or double-clicks can overwrite state out of order. | Add `Idempotency-Key` support on mutating endpoints and optimistic concurrency checks on stage transitions. | 1.5d |
| **VH2-PROD-005** | **P1** | **Medium** | **No Dead-Letter Queue (DLQ) Reprocessor** | `backend/src/queue/queue.constants.ts:19-33` | Failed jobs remain in BullMQ `removeOnFail` (24h / 5000) with no alerting, DLQ inspection UI, or retry endpoint. | Add admin DLQ monitoring endpoint and structured failure alerts. | 1.5d |
| **VH2-PROD-006** | **P1** | **Medium** | **Loose CI Lockfile Policy** | `.github/workflows/ci.yml:52`, `ci-cd.yml:52` | CI runs `pnpm install --no-frozen-lockfile`, allowing unpinned dependency drift during builds. | Switch CI to `pnpm install --frozen-lockfile`. | 0.25d |
| **VH2-PROD-007** | **P1** | **Medium** | **Candidate Privacy, Retention & PII Controls** | `supabase/master_schema.sql`, `app/api/candidates/export/route.ts` | No retention TTL, no consent/source tracking, and no candidate erasure workflow; unauthenticated `/api/candidates/export` leaks full PII. | Lock down export behind auth + RBAC, add `retention_expires_at`, and implement candidate anonymization/deletion. | 2d |
| **VH2-PROD-008** | **P2** | **Medium** | **Test Coverage Limitations** | `test/*.spec.ts`, `backend/test/*.spec.ts` | 461 tests pass locally, but AI/GitHub tests pass against synthetic fallbacks and mocked Supabase repositories, masking real API failure modes. | Add contract tests with real failure assertions (no synthetic fallback) and CI ephemeral Postgres/Redis E2E tests. | 3d |
| **VH2-PROD-009** | **P2** | **Medium** | **Unbounded Third-Party AI / Email Costs** | `lib/ai/client.ts`, `lib/services/email-service.ts` | No per-workspace AI token/request quota; Gmail SMTP (`GMAIL_USER`) is unsuitable for commercial SaaS deliverability. | Implement per-workspace daily AI evaluation quotas and migrate transactional email to Resend/SES. | 2d |

---

## 2. Verified vs. Untested Risks

- **Verified**: `npx tsc --noEmit` (`0` errors), `174` root tests + `287` backend tests passing, `StructuredLogger` allowlist sanitization (`backend/src/common/logging/structured-logger.service.ts:23-37`), Helmet + 1MB body limit + `ValidationPipe` in NestJS (`backend/src/main.ts:29-53`), and HTTP `200 OK` on `https://vector-hire-v-1.vercel.app/candidates`.
- **Untested / NOT VERIFIED**: Live browser rendering, mobile viewport behavior, screen-reader accessibility, live Render/AWS Terraform deployment health, and production Redis/Supabase latency under concurrent load.
