# VectorHire V2 — UI/UX Audit

**Scope:** Design tokens, Griffel/Fluent UI v9 usage, layout shell, typography, spacing, tables, forms, dialogs, themes, responsiveness, and accessibility.  
**Browser Verification Note:** Live visual screenshots and computed CSS checks are **NOT VERIFIED** (Chrome remote debugging unavailable). All findings below are verified from source code.

---

## 1. Current Design Implementation Summary

- **Component Library**: `@fluentui/react-components ^9.74.1` + `@fluentui/react-icons ^2.0.329` (`package.json:19-20`). **Zero Tailwind CSS, Radix, or shadcn.**
- **Theme System**: `app/providers.tsx:18-196` defines a custom 16-stop `brand` ramp and `vectorDarkTheme` / `vectorLightTheme`, persisted in `localStorage` (`vectorhire_theme_mode`, defaulting to `'dark'`).
- **Global Shell**: `app/globals.css:1-70` locks `html, body { height: 100%; overflow: hidden; }`, delegating scrolling to `main` inside `components/layout/main-layout.tsx`. Fixed `256px` sidebar (`components/layout/sidebar.tsx`) + `54px` sticky navbar (`components/layout/navbar.tsx`).

---

## 2. UI/UX Findings

| ID | Priority | Severity | Affected Area | Source Reference | Observed Behavior | Recommended Fix | Effort |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- | :---: |
| **VH2-UX-001** | **P1** | **High** | **Score Scale Mismatch** | `lib/styles.ts:120-132` | `getScoreColor` and `getScoreForeground` evaluate `score >= 8`, `>= 7`, `>= 6` (0–10 scale), while `candidates.ai_score` and `job_match_results` use 0–100 (`>= 80`, `>= 60`). | Standardize all score helpers and badges on a single 0–100 scale with clear rubric labels. | 0.5d |
| **VH2-UX-002** | **P1** | **High** | **Hardcoded Non-Token Colors** | `app/offer/[token]/page.tsx:51-62,238-252`, `app/job-descriptions/[id]/page.tsx:414-435`, `app/candidates/[id]/page.tsx:599`, `components/ai/AgentBrainPanel.tsx:84-95` | Raw hex/rgba colors (`#0f172a`, `#38bdf8`, `#f87171`, `#dcfce7`, `#0d1117`) bypass Fluent theme tokens, breaking light/dark theme consistency and contrast guarantees. | Replace all raw hex colors with semantic design tokens (`colorPalette*`, `colorNeutral*`, `colorStatus*`). | 1d |
| **VH2-UX-003** | **P1** | **Medium** | **Native `confirm()` / `alert()` Dialogs** | `app/job-descriptions/page.tsx:193`, `components/candidates/DatasetManagerDialog.tsx:242`, `app/offer/[token]/page.tsx:162` | Destructive delete actions and user alerts use blocking browser `confirm()`/`alert()` dialogs. | Replace with accessible, keyboard-navigable confirmation `Dialog` components. | 1d |
| **VH2-UX-004** | **P1** | **Medium** | **Abuse of `ChartContainer` & Mixed Drawers/Dialogs** | `components/ui/chart-container.tsx:49`, `app/candidates/page.tsx:640`, `app/job-descriptions/page.tsx:265`, `app/assessments/page.tsx:177` | Non-chart list views are wrapped in `ChartContainer` (which forces `minHeight: 260px`). Forms mix `OverlayDrawer` (`candidates/[id]/page.tsx:19`) and `Dialog` (`DatasetManagerDialog.tsx:269`). | Introduce a dedicated `SectionCard` / `DataTableContainer` primitive and standardize side-panels vs. modal dialogs. | 1.5d |
| **VH2-UX-005** | **P2** | **Medium** | **Inconsistent Typography & Spacing** | `components/layout/sidebar.tsx`, `navbar.tsx`, `stat-card.tsx`, `app/dashboard/page.tsx` | Newer components use raw `<div>`/`<span>` with ad-hoc `11px`/`12px`/`fontWeight: 650` and raw pixel padding instead of Fluent typography/spacing tokens. | Enforce a strict typographic scale (`12px`–`24px`) and 4px/8px spacing tokens across all views. | 2d |
| **VH2-UX-006** | **P2** | **Medium** | **No Structured Data Tables** | `app/candidates/page.tsx:700-774`, `components/dashboard/priority-candidates-widget.tsx:51-64` | Candidate directory uses stacked flex cards; dashboard uses raw HTML `<table>`. No sortable columns, sticky headers, or keyboard row navigation. | Implement a dense, keyboard-navigable `DataTable` component for Candidates, Jobs, Interviews, and Offers. | 3d |
| **VH2-UX-007** | **P2** | **Low** | **Dead `processing` Status Chips & Duplicate Toast** | `app/candidates/[id]/page.tsx:360-462,792-811`, `app/job-descriptions/[id]/page.tsx:239,253-256` | `processing` job state chip is unreachable (synchronous state jump `queued` -> `completed`/`failed`). Job detail page reimplements toast state instead of `useAppToast()`. | Wire real async polling/SSE states and unify all notifications on `useAppToast()`. | 1d |
| **VH2-UX-008** | **P2** | **Medium** | **Sidebar & Mobile Responsiveness** | `app/globals.css:1-70`, `components/layout/sidebar.tsx` | 11 top-level navigation items create cognitive overload (`AI Evaluation`, `GitHub Insights`, `Assessments`, `Hiring Campaigns`, `Sourcing` all top-level). | Consolidate IA into 6–7 core items with collapsible mobile drawer and responsive table overflow. | 2d |
