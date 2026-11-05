# Subnet site

The subnet's own website, separate from the platform: everything about the development cycle, for miners, validators and the owner. It is a static app that reads the coordinator's public API, so it can run from any static host.

| Page | Shows |
|---|---|
| Overview | The current round, each project's open criteria and bugs, and the coordinator's ledger signer |
| Spec | Every project's features, criteria and bugs, and which are met or fixed |
| Rounds | Recent rounds; each round's consensus results, merges and ledger records |
| Ledger | Every signed ledger record, newest first |
| Scores | Miner scores per project and weight shares, replayed from the ledger |
| Guides | Links to the miner and validator guides and `llms.txt` |
| Owner | Merges ranked by risk and impact, the post-merge security audit, round results, emergency controls (revert a merge, pause a project, ban a coldkey) and release controls (promotion, rollback, the schedule and turned-off tools) |

The owner page asks for the coordinator admin token and the release service token. Tokens are kept in session storage for the tab and are sent only to owner endpoints. Every control asks for confirmation; coordinator controls also ask for a reason, which goes to the ledger. Pages refresh every 10 seconds.

## Run it locally

Start the coordinator (see [docs/subnet.md](../../docs/subnet.md)) and, for the release controls, the local stack (`pnpm stack`), then from the repository root:

```sh
pnpm --filter @suite/subnet-site dev       # http://localhost:5175
```

Or build and serve the production bundle:

```sh
pnpm --filter @suite/subnet-site build
pnpm --filter @suite/subnet-site preview   # http://127.0.0.1:4177
```

## Settings

| Variable | Default | Holds |
|---|---|---|
| `VITE_COORDINATOR_URL` | `http://127.0.0.1:8000` | The coordinator API |
| `VITE_RELEASE_URL` | `http://127.0.0.1:4176` | The release service API, for the owner page's release controls |
| `VITE_REPOSITORY_URL` | None | The public repository, for links to the guides |

Set them at build time, for example in `apps/subnet-site/.env.local` (see `.env.example`). The owner page's connection form overrides both URLs; they are kept in local storage. The release service accepts browser calls only from origins in its `ALLOWED_ORIGINS` setting, which lists both local addresses above.

## Commands

| Command | Does |
|---|---|
| `pnpm --filter @suite/subnet-site dev` | Dev server with reload |
| `pnpm --filter @suite/subnet-site build` | Production build in `dist/` |
| `pnpm --filter @suite/subnet-site typecheck` | Type-checks the app |
| `pnpm --filter @suite/subnet-site test` | Unit tests for the API clients, routing and formatting |
