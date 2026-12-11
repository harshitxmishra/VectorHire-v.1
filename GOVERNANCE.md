# Repository governance

The project owner controls licensing, releases, repository settings and production deployment. Maintainers review architecture, security boundaries and contributor changes. Record who owns the affected domain before assigning review responsibility or adding an entry to CODEOWNERS.

## Changes and releases

Use small feature branches such as `codex/workspace-auth`. Preserve existing commits and uncommitted work. Use Conventional Commits with meaningful scopes, link real issues when relevant, and document the reason and evidence for security-sensitive changes. Require CI and reviewer approval for the default branch. The owner must approve any branch-rule, environment, integration or visibility change.

Before the first remote publication of a local change range, review commits and files for personal data, secrets, generated artifacts, license notices, unpublished incident materials and private operational instructions. Verify which GitHub workflows run, what they can access, and which Vercel environments a branch can trigger. Preview builds and contributor CI use isolated credentials and synthetic data. Production releases use separately approved access and an explicit deployment decision.

## Publication and licensing

Publish foundation changes through a pull request with required hosted checks and maintainer review. Keep unfinished functionality on a clearly named development branch. Verify that Git integration, deployment hooks and external workflows cannot trigger a deployment from the publication branches or merge. Keep private incident artifacts and operational access details outside the repository.

Apache License 2.0 is the preferred project license and requires a separate owner decision. Repository visibility does not grant an open-source license. Before applying a license, confirm rights over first-party code and contributed material, review bundled assets and dependency redistribution, and preserve applicable license and notice files. Ask the maintainer about any material whose provenance is unclear.

Before distributing artifacts, inventory the dependencies for each target platform. The local inventory includes caniuse-lite under CC BY 4.0 and the Windows sharp package under Apache 2.0 and LGPL 3.0 or later. Preserve attribution and notices for the actual bundled dependencies and review LGPL obligations where applicable. Confirm permission for repository artwork and preserve any applicable font and asset notices.

Keep an independent approval record for published branches, merges, releases and production promotion. If a secret or private record enters history, preserve a private incident record, restrict access where possible, and coordinate credential rotation or history repair with the repository owner.
