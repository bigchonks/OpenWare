# Browser Software Suite Subnet

A Bittensor subnet where miners build a suite of browser tools and the owner runs the platform that hosts them. [PLAN.md](PLAN.md) is the technical plan. [ROADMAP.md](ROADMAP.md) is the delivery schedule.

## Layout

| Path | Contents | Changed by |
|---|---|---|
| `apps/shell/` | The shell: routing, tool hosting, the bridge, dialogs, toasts | Owner |
| `apps/dashboard/` | Owner dashboard: merges ranked by risk and impact, round results, emergency controls ([guide](apps/dashboard/README.md)) | Owner |
| `packages/tool-sdk/` | Bridge client, theme tokens and test double for tools ([guide](packages/tool-sdk/README.md)) | Owner |
| `packages/tool-build/` | Vite configuration, WebAssembly build, bundle budgets, tool response headers | Owner |
| `packages/structure/` | Manifest validation, structure checker and `suite new` scaffolding | Owner |
| `packages/e2e/` | Playwright helpers for tool browser tests | Owner |
| `tools/<tool-id>/` | One directory per tool, with a fixed layout ([docs/structure.md](docs/structure.md)) | Miners |
| `tools/example/` | Template tool that uses every bridge capability. Not a product. | Owner |
| `product/` | `projects.yaml` (projects, capabilities, packages, budgets), `spec/` (ranked features and criteria), `scoring.yaml` (scoring settings and limits), `rounds.yaml` (round clock, carry-over, upload price), `rubric.md` (quality review rubric), `fixtures/` (shared input files) | Owner |
| `subnet/` | Incentive infrastructure, Python: the harness ([guide](docs/harness.md)), coordinator, indexer, validator, miner CLI and simulator ([guide](docs/subnet.md)). MIT licence. | Owner |
| `schemas/` | JSON Schemas for every owner and harness file format | Owner |
| `tests/security/` | Sandbox and bridge security tests, with a hostile test tool | Owner |
| `tests/harness/` | Playwright config, accessibility scan and server script the harness runs in its sandbox | Owner |
| `structure.yaml` | Every allowed file role, naming rule, import rule and size limit | Owner |
| `vendor/` | Vendored Rust crates, so builds run offline | Owner |
| `docs/decisions/` | Decision records | Owner |

## Requirements

- Node.js LTS (24 or newer) with pnpm. The exact pnpm version is in `package.json` under `packageManager`.
- Rust stable. `rust-toolchain.toml` adds the `wasm32-unknown-unknown` target, rustfmt and Clippy.
- The wasm-bindgen CLI at the version in `Cargo.lock`: run `scripts/install-wasm-bindgen.sh`.
- For the harness and subnet services: Docker with Compose, and uv. See [docs/harness.md](docs/harness.md) and [docs/subnet.md](docs/subnet.md).

## Set up

```sh
pnpm install --frozen-lockfile
scripts/install-wasm-bindgen.sh
pnpm build
```

## Run locally

Tools run on their own origins, so the shell and the tools are served separately:

```sh
pnpm --filter @suite/shell preview        # shell at http://app.localhost:4173
pnpm --filter @suite/shell serve:tools    # each tool at http://<tool-id>.tools.localhost:4174
```

Open http://app.localhost:4173. Browsers resolve `*.localhost` to your own machine.

To rebuild a tool on every change, run `pnpm --filter @tools/<tool-id> exec vite build --watch` and reload the page.

## Commands

| Command | Does |
|---|---|
| `pnpm build` | Builds WebAssembly crates, then every tool and the shell. |
| `pnpm lint` | Runs Biome on the whole repository. |
| `pnpm typecheck` | Type-checks every package. |
| `pnpm test` | Runs every unit test. |
| `pnpm structure check` | Runs the structure checker on `tools/`. See [docs/structure.md](docs/structure.md). |
| `pnpm structure check:deps`, `check:policy`, `check:knip`, `check:rust` | Import rules, dependency policy, unused code, Rust lints. |
| `pnpm structure check:security` | Static security scan of `tools/`: no code from strings, no network outside the bridge, no injected HTML or hidden code. |
| `pnpm structure metrics` | Architecture metrics per tool for the ratchet. Add `--json` for machine output. |
| `pnpm structure baseline write` | Records current structure findings in `structure-baseline.yaml` after `structure.yaml` is tightened. |
| `pnpm structure new tool <tool> "<Name>"` | Scaffolds the owner files of a new tool. The project entry in `product/projects.yaml` is added by hand. |
| `pnpm structure new feature <tool> <feature>` | Scaffolds files in the right place. `new logic`, `new component` and `new crate` also exist. |
| `pnpm e2e` | Builds with the security fixtures, then runs browser tests in Chromium, Firefox and WebKit. |
| `pnpm check` | Lint, types, unit tests, structure, import rules, dependency policy, unused code and the security scan. |
| `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check` | Rust tests and lints. |
| `cargo deny check` | Rust licences, advisories, bans and sources. |
| `scripts/offline-build.sh` | Builds a clean copy with the network disabled. |
| `cd subnet && uv run miner check --manifest manifest.yaml` | Runs the whole evaluation harness on your working tree. See [docs/harness.md](docs/harness.md). |
| `cd subnet && uv run pytest` | Subnet unit and loop tests. `-m docker` adds sandbox and corpus tests. |
| `cd subnet && uv run pytest -m docker e2e/test_recipes.py -k split` | One simulated miner's change through the full harness, without a chain. A few minutes. See [docs/subnet.md](docs/subnet.md#which-test-to-run) for which test fits a change. |
| `cd subnet && uv run pytest -m e2e e2e/test_round_loop.py` | The 20-round end-to-end test on a local chain in Docker, with scripted evidence. See [docs/subnet.md](docs/subnet.md). |
| `cd subnet && uv run pytest -m full e2e/test_full_loop.py -s` | The round loop with the full harness and real PDF toolkit changes from simulated miners, for phase sign-off. About 40 minutes. See [docs/subnet.md](docs/subnet.md#full-mode). |
| `cd subnet && uv run suite-simulator` | Replays synthetic miners through the scoring code. See [docs/incentives.md](docs/incentives.md). |
| `cd subnet && uv run miner submit --manifest manifest.yaml` | Seals, uploads and commits a submission. `miner spec` and `miner status` show the spec and your results. |

## Dependencies

Every npm package version lives in the catalog in `pnpm-workspace.yaml`, and every `package.json` references it with `catalog:`. Every Rust crate version lives in `[workspace.dependencies]` in `Cargo.toml`, and crates are vendored in `vendor/`. Dependency install scripts are blocked. Renovate proposes updates monthly, and security fixes as soon as they are published.

To update Rust crates, change `Cargo.toml`, run `cargo update`, then `cargo vendor --locked vendor`.

## Licence

AGPL-3.0, see [LICENSE](LICENSE). `subnet/` has its own MIT licence, see [subnet/LICENSE](subnet/LICENSE).
