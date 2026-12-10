# Repository governance

The project owner controls licensing, releases, repository settings and production deployment. Maintainers review architecture, security boundaries and contributor changes. Record who owns the affected domain before assigning review responsibility or adding an entry to CODEOWNERS.

## Changes and releases

Use small feature branches such as `codex/workspace-auth`. Preserve existing commits and uncommitted work. Use Conventional Commits with meaningful scopes, link real issues when relevant, and document the reason and evidence for security-sensitive changes. Require CI and reviewer approval for the default branch. The owner must approve any branch-rule, environment, integration or visibility change.

Before the first remote publication of a local change range, review commits and files for personal data, secrets, generated artifacts, license notices, unpublished incident materials and private operational instructions. Verify which GitHub workflows run, what they can access, and which Vercel environments a branch can trigger. Preview builds and contributor CI use isolated credentials and synthetic data. Production releases use separately approved access and an explicit deployment decision.

Keep an independent approval record for published branches, merges, releases and production promotion. If a secret or private record enters history, preserve a private incident record, restrict access where possible, and coordinate credential rotation or history repair with the repository owner.
