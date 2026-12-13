# Product and frontend strategy

## Choose a daily workflow

**Job → Candidate → Evidence → Human decision → Interview or follow-up.** Start on a job inbox with the next action, owner, stale or failed reviews and pending approvals. Retain the candidate directory and analytics as ways into that workflow. Move sourcing, evaluations and assessments into job context where possible. Keep agency-specific repository reports discoverable as a separate product.

| Screen | Current friction | Ship for the pilot |
|---|---|---|
| Landing and onboarding | Root sends visitors into authentication. Preview communicates breadth but promotes autonomous and precise outcomes with sample scores. A shared demo account enlarges the workspace boundary. | Public landing with sample report, synthetic product tour and sign-in. Show setup checklist for invited workspace admins and first-job walkthrough. Demo actions stay synthetic and browser-visible. |
| Dashboard and nav | Dashboard requests multiple resources including the full candidate collection. Separate feature pages add navigation cost. | Scoped, bounded summary endpoint with recent activity. Job inbox has quick filters, review-needed and pending-effects views. Make loading, no work, permission denied, and retryable failure distinct. |
| Candidate dossier | Candidate data, GitHub evidence and evaluation are distributed across different entry points. | One dossier with chronology, requirement/evidence rows, references, uncertainty and reviewer notes. Present provenance and data age. Support pagination, export permission and clear bulk confirmation. |
| Evaluation and matching | Multiple endpoints and a mixture of raw and authenticated fetch. Scores and favorable fallback verdicts overstate the available evidence. | Submit one review job per evidence snapshot. Show queued, running, partial, ready and failed states. Offer read-only review of previous versions and a clear failure retry. Display requirements that still need human review. |
| Interviews, offers and messaging | Side effects require intent visibility and a reliable result. | Show destination, payload, candidate scope and approving person. Trace delivery as pending, delivered, failed or needs reconciliation. Include audit reason for overrides and visible cancellation limits. |
| Themes and responsive | Current Fluent components, custom shell and local redesign use different styling patterns. Browser inspection exposed nested controls. | Keep shared tokens, semantic primitives and consistent focus. Test light/dark contrast and three representative viewport classes. Keep tab order, modal focus, assistive labels and reduced motion explicit. |

Normalize existing fetchWithAuth callers on one typed client, query keys that include workspace, cancellation and cache invalidation, and identical error shape at the gateway. Use server rendering for stable public content and measured client fetching for workspace views. Avoid eager WebGL, repeated session refreshes and full datasets in the dashboard. Defer visual redesign rollout until there is a baseline and verified usability benefit.

Use the [feature preservation matrix](12_FEATURE_PRESERVATION.md) as the UI cutover checklist. Preserve links and supported flows through each slice. Label campaigns and unsupported settings as previews until durable functionality is verified. See [commercial scope](13_COMMERCIAL_RELEASE_SCOPE.md) for initial onboarding and administration.
