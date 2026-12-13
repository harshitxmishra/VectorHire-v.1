# VectorHire V2 — Authentication & Security Audit

**Scope:** Complete auth lifecycle, route/API protection, Supabase RLS, multi-tenancy, RBAC, demo account isolation, and data privacy/export.

---

## 1. Critical Security Findings

| ID | Priority | Severity | Area / File | Observed Behavior | Expected Behavior & Recommended Fix | Effort |
| :--- | :---: | :---: | :--- | :--- | :--- | :---: |
| **VH2-SEC-001** | **P0** | **Critical** | **Unauthenticated Next.js API Routes** (`app/api/**`) | **31 of 36** Next.js API routes lack `verifyServerAuth`, including `GET /api/candidates`, `GET /api/candidates/export` (full PII CSV), `POST /api/emails/send`, `POST /api/offers`, `POST /api/ai/evaluate`, `GET /api/candidates/[id]/evaluate/stream`, `GET/POST /api/sourcing`, and `GET /api/auth/google`. | Enforce `verifyServerAuth` (or route all API calls through NestJS `SupabaseAuthGuard`) on **every** non-public endpoint. Add `middleware.ts` for SSR/edge session enforcement. | 3d |
| **VH2-SEC-002** | **P0** | **Critical** | **Zero Multi-Tenancy & Permissive RLS** (`supabase/migrations/0008_*.sql`, `0010_*.sql`, `0011_*.sql`, `lib/supabase/client.ts:8-16`) | No table has `org_id`/`workspace_id`. RLS policies use `USING (true) WITH CHECK (true)` for `anon` and `authenticated`; cache tables in `0010` have no RLS. Server-side client uses `SUPABASE_SERVICE_ROLE_KEY`, bypassing RLS. | Add `workspaces` + `workspace_members` tables, `workspace_id` FK on all tenant tables, strict `auth.uid()`-scoped RLS policies, and per-request user-scoped Supabase clients. | 5d |
| **VH2-SEC-003** | **P0** | **Critical** | **Unrestricted Shared Demo Account** (`app/api/auth/demo/route.ts:4-80`) | `POST /api/auth/demo` signs into a single shared Supabase user and returns live `access_token`/`refresh_token` with no rate limit, no tenant isolation, and full write/email/AI/delete capabilities. | Isolate demo users into a read-only or ephemeral sandbox `workspace_id`, block external emails (`DEMO_EMAIL_OVERRIDE` enforced), cap AI calls per IP/session, and block `DELETE /api/candidates`. | 2d |
| **VH2-SEC-004** | **P0** | **High** | **Hardcoded Offer Signing Secret & Offer HTML XSS** (`lib/services/offer-letter-service.ts:10-16, 85-143`) | Falls back to `SUPABASE_SERVICE_ROLE_KEY` or literal `'vectorhire-production-offer-signing-secret-2026'` if `OFFER_SIGNING_SECRET` is unset. `renderOfferDocumentHtml` interpolates `candidateName`, `roleTitle`, and `currency` without HTML escaping. | Fail startup/signing if `OFFER_SIGNING_SECRET` is missing in production; HTML-escape all interpolated fields before rendering. | 0.5d |
| **VH2-SEC-005** | **P0** | **High** | **XSS-Exposed Auth Cookie & Missing `middleware.ts`** (`lib/context/auth-context.tsx:78-86`, `components/auth/auth-guard.tsx`) | `sb-access-token` is written via `document.cookie` (non-`HttpOnly`, non-`Secure`). Route protection is client-side only (`AuthGuard`). | Use `@supabase/ssr` `HttpOnly`, `Secure`, `SameSite=Lax` cookies with Next.js `middleware.ts` server-side session verification. | 2d |
| **VH2-SEC-006** | **P1** | **High** | **No RBAC Enforcement** (`lib/auth/server-auth.ts:91`, `backend/src/auth/auth.guard.ts:59`) | `role` is read from `user_metadata` (`'Talent Acquisition'`), but zero endpoints check roles. Any authenticated user can trigger `DELETE /api/candidates`. | Enforce workspace roles (`owner`, `admin`, `recruiter`, `interviewer`, `viewer`) via NestJS `@Roles()` guard and RLS. | 2d |
| **VH2-SEC-007** | **P1** | **High** | **Missing Password Reset & Weak Email Verification Enforcement** (`lib/context/auth-context.tsx:174-215`, `app/login/page.tsx:203-208`) | No `resetPasswordForEmail` / forgot-password flow exists. Email verification relies on Supabase project-level toggle (`requiresEmailConfirmation`); unverified sessions are not explicitly blocked if Supabase "Confirm email" is disabled. | Implement forgot/reset password flow and enforce `email_confirmed_at != null` on all protected routes and API guards. | 1.5d |
| **VH2-SEC-008** | **P1** | **Medium** | **No Account Deletion or User Data Export (GDPR)** (`app/settings/page.tsx`) | Settings has no account deletion (`supabase.auth.admin.deleteUser`) or user/candidate PII erasure/export workflow. | Add self-serve workspace/account deletion and structured GDPR data export/anonymization endpoints. | 2d |

---

## 2. Proposed Supabase-Native Email OTP Verification Workflow

1. **Distinction — Email Verification vs. MFA**:
   - **Email Verification** proves ownership of the registration email address *once* (or on email change) before granting workspace access (`email_confirmed_at` / `verified_at`).
   - **MFA (TOTP / WebAuthn)** is a *second authentication factor* enforced at login for privileged workspace roles (`admin`, `owner`) after email verification is complete.
2. **Supabase-Native 6-Digit Email OTP Flow**:
   - **Registration**: Call `supabase.auth.signUp({ email, password, options: { data: { full_name } } })` with Supabase **Confirm Email** enabled and custom SMTP (Resend/Postmark) configured in Supabase Auth (delivering a 6-digit `{{ .Token }}` OTP template instead of a magic link that can be pre-fetched by email scanners).
   - **OTP Verification Screen (`/verify-email`)**: User submits 6-digit code -> `supabase.auth.verifyOtp({ email, token, type: 'signup' })`.
   - **Expiration, Resend Cooldown & Rate Limits**:
     - OTP expiry: **10 minutes** (configured in Supabase Auth `OTP Expiry`).
     - Resend cooldown: **60 seconds** client countdown + server-side Redis rate limit (`max 5 resends / hour / email` and `max 10 attempts / 15 min / IP`).
     - Brute-force protection: Lock/invalidate OTP after **5 failed attempts** and require resend.
   - **Verified-Session Enforcement**: `middleware.ts`, `verifyServerAuth`, and NestJS `SupabaseAuthGuard` reject any JWT where `user.email_confirmed_at` is null/empty (redirecting UI to `/verify-email` and returning `403 EMAIL_NOT_VERIFIED` on APIs).
   - **Email Delivery Infrastructure**: Use dedicated transactional SMTP (Resend or AWS SES with SPF/DKIM/DMARC) rather than personal `GMAIL_USER` / `GMAIL_APP_PASSWORD` (`500/day` limit, high spam/suspension risk).
