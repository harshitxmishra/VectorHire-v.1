# Engineering standards

## Apply immediately

| Area | Standard |
|---|---|
| TypeScript and naming | Use strict types for new modules and validate untrusted payloads at runtime. Prefer descriptive names, typed return values and scoped imports. Keep existing compiler settings until their migration slice has tests for changed behavior. |
| Modules and APIs | Follow [domain ownership](ARCHITECTURE.md). Keep transport handlers thin, use the Nest API version prefix, document DTOs and error/status behavior, and version breaking job and event changes. |
| State and errors | Confirm writes at the owning boundary. Use stable errors and server diagnostics with correlation IDs. Keep provider rejection, acceptance, ambiguity and confirmed delivery distinct. |
| Configuration and security | Validate configuration at startup or at the optional integration boundary, keep secrets server-side, and default production access to denied. Scope authority to workspace, role and resource. Use synthetic test credentials and data. |
| SQL migrations | Create ordered migrations, review grants and RLS, rehearse with realistic roles and state, and preserve historical rows. Include rollback or forward recovery and separate promotion approval. |
| Testing | Cover domain logic with unit tests, API and repository contracts with synthetic integration tests, and critical flows with isolated browser and staging verification. Execute relevant suites, type checks and builds, then report exact evidence. |
| Dependencies and formatting | Review package origin, release changes and license before adding it. Maintain lockfiles, prefer pinned CI actions after provenance review, and use existing file conventions. Keep mechanical changes in separate review units. |
| Performance and accessibility | Measure p95 and failure rates at realistic sizes before adding complexity. Preserve keyboard access, labels, focus and explicit pending or error feedback. |
| CI and ADRs | CI for contributor branches uses synthetic config and read-only permissions. Record significant architecture and security decisions as short ADRs. Retain production approval outside contributor CI. |

## Sequence into existing milestones

Root TypeScript is strict. NestJS currently has nullable checks but permits implicit any, and both projects skip dependency declaration checking. Enforce stronger settings in migrated modules before tightening the entire backend. The current workspace tests enforce framework-free contract imports and keep the authorization service independent of recruiting persistence.

The existing Nest controller/DTO structure provides a starting point for OpenAPI. Add documented request/response and error contracts with T2/T3, then generate or check the spec through CI. Operations, metrics and queue ownership belong to T4 and Phase R. The repository lacks a unified formatter or lint setup. Establish a check for changed files before any bulk cleanup. Adopt reproducible frozen installs and collapse overlapping CI jobs after lockfile and required-check verification. Add accessibility and performance gates with Phase U and staging evidence.
