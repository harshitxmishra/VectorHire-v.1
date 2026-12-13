# VectorHire V2 — Design System Proposal

## 1. Design Philosophy

Inspired by the precision, information density, and calm ergonomics of **Linear**, **Attio**, **Ashby**, and **Vercel**—without copying their interfaces:
- **Restrained Visual Language**: Neutral slate/stone surfaces with one crisp indigo/blue accent (`#3B82F6` / `#2563EB`); zero decorative gradients or glowing shadows.
- **Dense, Scannable Data Tables**: `36px–40px` row heights, tabular numerals (`font-variant-numeric: tabular-nums`), sticky headers, and keyboard row navigation (`j`/`k`, `Enter`, `⌘K`).
- **Light & Dark Theme Parity**: Every color, border, badge, and status pill uses semantic tokens—zero hardcoded hex values in feature pages.
- **Honest AI Presentation**: Never display synthetic scores or opaque "AI verdicts." Every AI-assisted signal shows its retrieval status (`complete`, `partial`, `unavailable`), commit SHA, and source citation count.

---

## 2. Foundation Tokens

Keep `@fluentui/react-components` v9 as the accessible primitive engine (dialogs, drawers, popovers, focus traps) and replace ad-hoc Griffel styles with a strict shared token layer (`lib/design-tokens.ts`):

| Token Group | Light Theme | Dark Theme | Usage |
| :--- | :--- | :--- | :--- |
| `bg.canvas` | `#F8FAFC` | `#090D16` | App background |
| `bg.surface` | `#FFFFFF` | `#0F1623` | Cards, tables, panels |
| `bg.subtle` | `#F1F5F9` | `#161F30` | Hover rows, secondary pills |
| `border.default` | `#E2E8F0` | `#1E293B` | 1px hairline borders |
| `text.primary` | `#0F172A` | `#F8FAFC` | Headings, table primary cells |
| `text.secondary` | `#475569` | `#94A3B8` | Metadata, labels |
| `accent.primary` | `#2563EB` | `#3B82F6` | Primary CTAs, active nav, focus rings |
| `status.success` | `#15803D` / `#DCFCE7` | `#4ADE80` / `#14532D` | Verified, Complete, Accepted |
| `status.warning` | `#B45309` / `#FEF3C7` | `#FBBF24` / `#451A03` | Partial, Pending Approval |
| `status.danger` | `#B91C1C` / `#FEE2E2` | `#F87171` / `#450A0A` | Failed, Rate Limited, Declined |

---

## 3. Typography, Spacing & Component Standards

- **Typography**: `Inter` / system sans for UI; `JetBrains Mono` / monospace for commit SHAs, file paths, and line ranges. Scale: `11px` (overline/badge), `12px` (caption/meta), `13px` (table cell), `14px` (body), `18px` (section title), `22px` (page title).
- **Spacing**: Strict 4px grid (`4`, `8`, `12`, `16`, `24`, `32`).
- **Standardized Primitives**:
  - `DataTable`: Replaces raw `<table>` and stacked flex cards; supports sorting, bulk selection, empty states, and skeleton rows.
  - `SectionCard`: Replaces misused `ChartContainer` for non-chart panels (no forced `minHeight: 260px`).
  - `ConfirmDialog`: Replaces all native browser `confirm()` and `alert()` calls.
  - `CommandPalette` (`⌘K`): Global keyboard navigation across Candidates, Jobs, and quick actions.
- **Accessibility & Contrast**: Enforce WCAG 2.1 AA (`>= 4.5:1` text contrast), visible `:focus-visible` outlines on all interactive controls, and `aria-label` on icon-only buttons.
