# Owner dashboard

A small web app for the subnet owner. It reads the coordinator API and shows:

- merges ranked by risk and impact, with risk signals and changed files
- round results
- releases: each environment's current release and history, promotion now, rollback and the promotion schedule
- miner scores per project and weight shares
- emergency controls: revert a merge, pause a project, turn off a tool, ban a coldkey

Every emergency control asks for a reason and a confirmation before it is sent. The page refreshes every 10 seconds.

## Run it against a local coordinator

Start the coordinator (see `subnet/`), then from the repository root:

```sh
pnpm --filter @suite/dashboard dev       # http://localhost:5175
```

Or build and serve the production bundle:

```sh
pnpm --filter @suite/dashboard build
pnpm --filter @suite/dashboard preview   # http://127.0.0.1:4175
```

Paste the coordinator admin token into the Admin token field and press Save and connect. The token is kept in session storage and is sent only to admin endpoints.

## Coordinator URL

The default is `http://127.0.0.1:8000`. Set `VITE_COORDINATOR_URL` to change it at build time, for example in `apps/dashboard/.env.local` (see `.env.example`). The Coordinator URL field in the page overrides it and is kept in local storage. Leave the field empty to use the default.

## Commands

| Command | Does |
|---|---|
| `pnpm --filter @suite/dashboard dev` | Dev server with reload |
| `pnpm --filter @suite/dashboard build` | Production build in `dist/` |
| `pnpm --filter @suite/dashboard typecheck` | Type-checks the app |
| `pnpm --filter @suite/dashboard test` | Unit tests for the API client and formatting helpers |
