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
| Owner | Merges ranked by risk and impact, owner merges with their outcome, the post-merge security audit, round results, the models of the security reviews and of the assistant on openware.app, the monthly credits of each plan, emergency controls (revert a merge, pause a project, ban a coldkey) and release controls (promotion, rollback, the schedule and turned-off tools) |

The owner page asks for the coordinator admin token and the release service token. Tokens are kept in session storage for the tab and are sent only to owner endpoints; an owner endpoint is not called at all until its token is entered. Every control asks for confirmation; coordinator controls also ask for a reason, which goes to the ledger. The project to pause is chosen from the spec's projects and the tool to turn off from the tools the environments serve, so a mistyped ID cannot be sent; while that list cannot be read the ID is typed instead. A rollback restores the release shown for confirmation, and is refused if that release is no longer on offer by then.

Pages refresh every 10 seconds while their tab is visible; a hidden tab loads nothing and catches up when it is shown again. A finalized round is loaded once: it gains a record only when the owner pauses, bans or reverts before the next round opens, and **Refresh now** shows that. A request that gets no answer is given up after 30 seconds, or 60 for a change, which may still have been made: the page says so and reloads the state.

Colours, sizes and spacing are Openware theme's tokens. `src/tokens.css` carries the values of `packages/tool-sdk/styles/theme.json` for the tokens the site uses, light by default and dark where the system asks for it, and `src/theme.test.ts` keeps the two equal.

## Run it locally

Start the coordinator (see [docs/subnet.md](../../docs/subnet.md)) and, for the release controls, the local stack (`pnpm stack`), then from the repository root:

```sh
pnpm --filter @openware/subnet-site dev       # http://localhost:5175
```

Or build and serve the production bundle:

```sh
pnpm --filter @openware/subnet-site build
pnpm --filter @openware/subnet-site preview   # http://127.0.0.1:4177
```

## Settings

| Variable | Default | Holds |
|---|---|---|
| `VITE_COORDINATOR_URL` | `http://127.0.0.1:8000` | The coordinator API |
| `VITE_RELEASE_URL` | `http://127.0.0.1:4176` | The release service API, for the owner page's release controls |
| `VITE_REPOSITORY_URL` | None | The public repository, for links to the guides |

Set them at build time in an env file, which Vite reads: `apps/subnet-site/.env.local` for work on this machine (see `.env.example`), and `apps/subnet-site/.env.production.local`, which only a production build reads, for the public URLs of the published site ([operations guide](../../docs/guides/operations.md#7-subnet-site)). The owner page's connection form overrides both URLs; they are kept in local storage. The release service accepts browser calls only from origins in its `ALLOWED_ORIGINS` setting, which lists both local addresses above.

Hosted, the Cloudflare deploy ([platform.md](../../docs/platform.md#hosting)) builds the site with the addresses its hosting file names, which win over any env file, and serves `dist/` from a Worker that holds only static files (`wrangler.jsonc`). The live site is https://subnet.openware.app.

## Commands

| Command | Does |
|---|---|
| `pnpm --filter @openware/subnet-site dev` | Dev server with reload |
| `pnpm --filter @openware/subnet-site build` | Production build in `dist/` |
| `pnpm --filter @openware/subnet-site typecheck` | Type-checks the app |
| `pnpm --filter @openware/subnet-site test` | Unit tests for the API clients, polling, routing, formatting, the owner's forms and the theme tokens |
