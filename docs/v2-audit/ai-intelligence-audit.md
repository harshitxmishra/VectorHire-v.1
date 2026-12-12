# VectorHire V2 — AI Intelligence Audit

**Scope:** Resume parsing, semantic matching, GitHub interrogation (`repo-interrogator.ts`, `github-service.ts`), 3-agent hiring committee (`hiring-committee.ts`), sourcer agent (`sourcer-agent.ts`), caching, and comparison with RC3 commercial skill principles (`C:\Users\hp\Desktop\vectorhire-agent-skills` — **read-only reference, unmodified**).

---

## 1. Critical AI Findings

| ID | Priority | Severity | Component / File | Observed Behavior | Expected Behavior & Recommended Fix | Effort |
| :--- | :---: | :---: | :--- | :--- | :--- | :---: |
| **VH2-AI-001** | **P0** | **Critical** | **Synthetic Fallbacks Masking Failures** (`lib/services/repo-interrogator.ts:144-250`, `github-service.ts:265-290`, `hiring-committee.ts:224-283,356-395`, `sourcer-agent.ts:66-83`) | On GitHub API errors/rate limits or LLM failures, services **silently return fabricated synthetic data** (e.g., fake `vectorhire-core` / `agentic-crawler` repos, fake BullMQ/JWT code, hardcoded Advocate/Skeptic prose, and 3 fake sourced profiles `elena-systems`, `marcus-distributed`, `priya-architect`). | **Remove all synthetic fallbacks.** Return explicit truthful states (`rate_limited`, `unavailable`, `invalid_repository`, `llm_error`) with `null` scores when retrieval fails. | 2d |
| **VH2-AI-002** | **P0** | **Critical** | **Prompt Injection Exposure** (`lib/services/hiring-committee.ts:204-334`, `app/api/ai/match/route.ts:79-97`) | Untrusted `resume_text`, `best_ai_project`, `research_work`, and external GitHub file contents are interpolated directly into LLM prompts without delimiter isolation or untrusted-data framing. | Wrap all candidate/repo text in explicit XML/nonce delimiters (`<untrusted_data>...</untrusted_data>`) with system-level instruction hierarchy and strip control/injection patterns. | 1.5d |
| **VH2-AI-003** | **P0** | **High** | **Automated Hiring Verdict Language** (`lib/services/hiring-committee.ts:340-410`) | Committee outputs `verdict` (`strong_hire`/`hire`/`no_hire`) and `calibrated_score`, framing AI as making the hiring decision. | Reframe outputs as **Human Decision Support** (`evidence_summary`, `strengths`, `risks`, `verification_questions`, `rubric_alignment`), requiring explicit human sign-off. | 1d |
| **VH2-AI-004** | **P1** | **High** | **No Token Budgets, No `AbortController`, Unvalidated JSON** (`lib/ai/client.ts:4-62`, `gemini.ts:50-58`, `openai-compatible.ts:74-81`) | `Promise.race` 30s timeout does not abort underlying HTTP/SDK requests; `maxOutputTokens`/`max_tokens` is unset; `JSON.parse` on OpenAI-compatible providers has no Zod schema validation. | Pass `AbortSignal.timeout(30_000)` to all provider calls, enforce per-task `maxOutputTokens`, and validate every LLM JSON response with Zod before persistence. | 2d |
| **VH2-AI-005** | **P1** | **High** | **Unused `pgvector` & Cache Key Mismatch** (`0010_pgvector_and_caching.sql`, `app/api/candidates/[id]/evaluate/stream/route.ts:52-59`) | `pgvector` embeddings and `match_candidates_to_job()` are unused; streaming evaluation omits `job_requirements` and `resume_slice` from `contentHash`, causing stale cache hits vs. `hiring-committee.ts`. | Unify cache-key derivation in `cache-service.ts` and implement batch `pgvector` pre-filtering before LLM rubric scoring. | 2.5d |

---

## 2. Comparison: Original `VectorHire-v.1` vs. Hardened RC3 Principles

| Principle | `VectorHire-v.1` Current State | Target V2 Standard (Informed by RC3 Principles) |
| :--- | :--- | :--- |
| **Commit Pinning** | Inspects mutable default branch without pinning commit SHA in every citation permalink. | Resolve and pin exact 40-char commit SHA (`target.commitSha`) for every tree/chunk fetch and permalink. |
| **Request & Size Budgets** | `repo-interrogator.ts` caps chunks at 150 lines & 5 ReAct turns, but lacks total HTTP request budget, byte budget, and global deadline. | Enforce deterministic per-depth `maxRequests`, `maxBytesPerFile`, `maxTotalEvidenceBytes`, and global `AbortController` deadline. |
| **Failure Semantics** | Silent synthetic repos/code/prose on 403/404/429/timeout. | Explicit status enum (`complete`, `partial`, `rate_limited`, `invalid_repository`, `authentication_required`); never fabricate evidence. |
| **Evidence Registry & Citations** | `claim_verification_matrix` is LLM-generated without deterministic line-range bounds checking. | Build deterministic `evidenceRegistry` first; validate every report `evidenceId`, `filePath`, `lineRange`, and `#L...` permalink against collected evidence. |
| **Safe Rendering** | `renderOfferDocumentHtml` has raw HTML interpolation; committee markdown/JSON is rendered directly. | Escape all untrusted plain text and validate URL schemes (`https://github.com/...` only) before rendering. |
