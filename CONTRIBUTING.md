# Contributing to VectorHire

Use Node.js 22, pnpm 11.25.0 and npm. Run `pnpm install --frozen-lockfile` and `npm --prefix backend ci`, then start `pnpm dev --hostname 127.0.0.1` and open `/preview` using its bundled fixtures. Application and backend tests run from the root with `pnpm test` and `pnpm run test:backend`. Use `pnpm run test:integration` for the Nest integration group. Keep real resumes, access tokens, provider logs and customer data out of fixtures.

The repository owner is reviewing the project license. See [repository governance](GOVERNANCE.md) for the current licensing and publication boundary.

## Isolated workspace development

Use an isolated Supabase instance for identity integration and an isolated Redis instance if testing queues. Copy the environment examples into ignored local files, populate the Supabase URL and keys for that instance, and leave outbound provider variables empty. Production keys are never needed. For T1a alone, apply the workspace identity migration after the Auth schema exists, then create a synthetic Auth user, workspace and membership with the local database owner. Sign in and use Settings to select a workspace.

Numbered recruiting migrations depend on the legacy schema baseline. Verify the baseline against `supabase/master_schema.sql` and reconcile that baseline before attempting a full-stack setup. For synthetic workspace development, enable `VECTORHIRE_LOCAL_FIXTURES=true` in development with a loopback Supabase URL. The workspace membership check still applies. Use VECTORHIRE_LOCAL_LEGACY_HTTP=true only for regression against isolated legacy fixtures. Bind local services to loopback and keep external connectors disabled. The demo, tests and workspace SQL verification can run without a full database or queue stack. Legacy queue workers additionally require VECTORHIRE_LOCAL_LEGACY_QUEUES=true and a loopback Redis IP. They use a separate fixture Redis namespace. Use fake providers or disable external connectors when exercising legacy workflows.

Run the workspace migration in embedded PostgreSQL without Docker. Install the test tool outside this checkout and pass its install directory to the script.

```sh
npm install --prefix /path/to/local-test-tools --save-exact @electric-sql/pglite@0.6.3
node scripts/check-workspace-migration.cjs /path/to/local-test-tools
```

## Prepare a change

1. Open or reference an issue that explains the behavior, its impact and how to verify it.
2. Branch from the approved base and keep each commit reviewable. Use messages such as `fix(workspaces): deny suspended membership`.
3. Follow the [engineering standards](docs/ENGINEERING_STANDARDS.md). Add a failure case where the change introduces a new boundary or side effect.
4. Run the affected suites and record actual results in the pull request. Include migration, permissions and rollback effects.
5. Review the exact commit range for sensitive details before offering it for publication. The [repository governance](GOVERNANCE.md) describes maintainer review.

Share vulnerability details privately under the [security reporting process](SECURITY.md).
### Workspace import worker

Use the versioned dataset import in the workspace UI for scoped synthetic CSV runs. The API records a job before it can run. Start the separate worker with Node after the backend build, using the same isolated loopback environment and VECTORHIRE_ASYNC_DATASET_WORKER=true. For example, run `node --env-file=backend/.env backend/dist/async-jobs/main.js` from the repo root with NODE_ENV=development. The dataset worker does not require Redis.
