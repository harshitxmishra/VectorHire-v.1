# VectorHire V2 — Proposed Information Architecture & Wireframes

## 1. Consolidated Navigation (6 Core Items + Settings)

Replace the current 11-item sidebar (`AI Evaluation`, `GitHub Insights`, `Assessments`, `Hiring Campaigns`, `Sourcing` fragmented across top-level routes) with a focused recruitment workflow hierarchy:

1. **Dashboard** (`/dashboard`) — Recruiter triage & daily priorities.
2. **Jobs** (`/jobs`, consolidating `/job-descriptions`) — Requisitions, job-specific pipeline Kanban, and candidate matching.
3. **Candidates** (`/candidates`) — Global directory, resume/CSV import, and unified Candidate Profile (`/candidates/[id]` with Overview, Technical Evidence, Interviews & Scorecards, Offer, Timeline).
4. **Sourcing** (`/sourcing`) — HITL GitHub sourcing & approval queue.
5. **Interviews** (`/interviews`, consolidating `/interview-scheduling`) — Calendar, upcoming sessions, and scorecard completion queue.
6. **Analytics** (`/analytics`) — Funnel conversion, time-to-stage, and source yield.
7. **Settings** (`/settings`) — Workspace, Team & Roles, AI & Integrations health, Billing/Privacy.

**Removed / Consolidated**:
- **Remove**: `/hiring-campaigns` (hardcoded mock stub).
- **Merge**: `/ai-evaluation` dropzone -> Candidate Import / Profile; `/github-insights` -> Candidate Technical Evidence tab; `/assessments` -> Job Pipeline stage action + Candidate Profile.

---

## 2. Proposed V2 Wireframes

### 2.1 Landing Page (`/`)
```text
+-----------------------------------------------------------------------+
| VectorHire    Product   Security   Pricing      [Sign In] [Get Started]|
+-----------------------------------------------------------------------+
|  Evidence-Driven Technical Recruiting                                 |
|  Commit-pinned GitHub & resume intelligence with human-in-the-loop    |
|  interview scorecards and verifiable offers.                          |
|  [Start Free Workspace]   [View Interactive Sandbox]                  |
+-----------------------------------------------------------------------+
| [1. Structured Intake] | [2. Commit-Pinned Evidence] | [3. Offers]    |
+-----------------------------------------------------------------------+
```

### 2.2 Login (`/login`) & 2.3 Registration (`/register`)
```text
+-----------------------------------+   +-----------------------------------+
| Sign in to VectorHire             |   | Create your workspace             |
| Email:    [_____________________] |   | Full Name: [____________________] |
| Password: [_____________________] |   | Work Email:[____________________] |
|           [Forgot password?]      |   | Password:  [____________________] |
| [        Sign In                ] |   | [      Create Account           ] |
| --------------------------------- |   | Sends 6-digit email OTP to verify |
| [Try Read-Only Demo Sandbox]      |   | Already have an account? Sign in  |
+-----------------------------------+   +-----------------------------------+
```

### 2.4 Email OTP Verification (`/verify-email`)
```text
+-----------------------------------------------------------------------+
| Check your email                                                      |
| We sent a 6-digit verification code to recruiter@company.com          |
| [ _ ] [ _ ] [ _ ] - [ _ ] [ _ ] [ _ ]     Expires in 09:42            |
| [ Verify & Continue ]                                                 |
| Didn't receive it? [Resend code (58s)]   [Change email]               |
+-----------------------------------------------------------------------+
```

### 2.5 Workspace Onboarding (`/onboarding`)
```text
+-----------------------------------------------------------------------+
| Step 1 of 2: Workspace Setup                                          |
| Company / Workspace Name: [ Acme Engineering                       ]  |
| Primary Role:             [ Recruiter / Hiring Manager v           ]  |
| Optional: Invite teammates [ alice@acme.com, bob@acme.com          ]  |
| [ Create Workspace & Open Dashboard ]                                 |
+-----------------------------------------------------------------------+
```

### 2.6 Dashboard (`/dashboard`)
```text
+--------+--------------------------------------------------------------+
| Nav    | Dashboard                          [⌘K Search] [+ New Job]   |
| ------ | ------------------------------------------------------------ |
| Dash   | [Open Jobs: 4] [Active Candidates: 68] [Interviews Today: 3] |
| Jobs   | ------------------------------------------------------------ |
| Cand.  | Needs Attention (Action Queue)                               |
| Sourc. | • 5 candidates awaiting interview scorecard                   |
| Interv.| • 2 sourcing prospects pending human approval                |
| Analyt.| • 1 offer expiring in 48h                                    |
| ------ | ------------------------------------------------------------ |
| Sett.  | Upcoming Interviews Today     | Recent Workspace Activity     |
+--------+-------------------------------+------------------------------+
```

### 2.7 Candidates Directory (`/candidates`)
```text
+--------+--------------------------------------------------------------+
| Nav    | Candidates (68)         [Import CSV/PDF] [+ Add Candidate]   |
|        | [Search...] [Job: All v] [Stage: All v] [Evidence: All v]    |
|        | ------------------------------------------------------------ |
|        | [ ] Name          | Job        | Stage     | Match | Updated |
|        | [ ] Ada Lovelace  | Staff BE   | Interview | 88%   | 2h ago  |
|        | [ ] Alan Turing   | ML Eng     | Screening | 82%   | 1d ago  |
+--------+--------------------------------------------------------------+
```

### 2.8 Candidate Profile (`/candidates/[id]`)
```text
+--------+--------------------------------------------------------------+
| Nav    | <- Candidates / Ada Lovelace          Stage: [Interview v]   |
|        | [Schedule Interview] [Create Offer] [Reject]                 |
|        | [Overview] [Technical Evidence] [Scorecards] [Offer] [Log]   |
|        | ------------------------------------------------------------ |
|        | Verified GitHub Evidence (Commit f5757f1)                    |
|        | • [src/worker.ts#L12-L48] Explicit retry & backoff handling  |
|        | • Retrieval Status: complete (14/25 requests)                |
|        | Decision Support (Human Sign-Off Required)                   |
|        | • Suggested Interview Questions (3)                          |
+--------+--------------------------------------------------------------+
```

### 2.9 Jobs (`/jobs`) & 2.10 Job-Specific Pipeline (`/jobs/[id]`)
```text
+--------+--------------------------------------------------------------+
| Nav    | Jobs                   [Status: Open v] [+ Create Job]       |
|        | Staff Backend Engineer · Remote · Open · 24 Candidates       |
+--------+--------------------------------------------------------------+
| Nav    | <- Jobs / Staff Backend Engineer   [Run pgvector Match]      |
|        | [Applied (8)] | [Screening (6)] | [Interview (5)] | [Offer]  |
|        | +-----------+ | +-------------+ | +-------------+ | +------+ |
|        | | Candidate | | | Candidate   | | | Ada L. 88%  | | | ...  | |
+--------+--------------------------------------------------------------+
```

### 2.11 Interviews (`/interviews`)
```text
+--------+--------------------------------------------------------------+
| Nav    | Interviews                 [Upcoming] [Needs Scorecard (5)]  |
|        | Today 14:00 · Ada Lovelace · Staff BE · [Join Meet] [Score]  |
|        | Scorecard Drawer: Rating [1-5] | Recommendation | Notes        |
+--------+--------------------------------------------------------------+
```

### 2.12 Offers (`/offer/[token]` & Recruiter Offer Drawer)
```text
+-----------------------------------------------------------------------+
| Recruiter Drawer: Role | Base Salary | Equity | Start Date | Expiry   |
| -> Generates HMAC /offer/[token] + PDF + email dispatch               |
+-----------------------------------------------------------------------+
| Candidate Portal: VectorHire / Acme Engineering Formal Offer          |
| Role, Compensation, Start Date, Expiry, [Download PDF] [Accept/Decline]
+-----------------------------------------------------------------------+
```

### 2.13 Settings (`/settings`)
```text
+--------+--------------------------------------------------------------+
| Nav    | Settings                                                     |
|        | [Workspace] [Team & Roles] [Integrations Health] [Privacy]   |
|        | Live Health: Supabase [OK] · Redis [OK] · GitHub [OK] · SMTP  |
|        | Privacy: Retention TTL [180 days] · [Export Data] [Delete Acct]|
+--------+--------------------------------------------------------------+
```
