# Openware Subnet

A Bittensor subnet where miners build a suite of browser tools and the owner runs the platform that hosts them. [PLAN.md](PLAN.md) is the technical plan. [ROADMAP.md](ROADMAP.md) is the delivery schedule. [docs/architecture.md](docs/architecture.md) shows how the systems fit together and who runs each one.

## Layout

| Path | Contents | Changed by |
|---|---|---|
| `apps/shell/` | The shell: Home with the assistant, app catalog and details pages, the app workspace that hosts tools, files on the device and in the cloud, settings, account, the bridge, dialogs, toasts | Owner |
| `apps/desktop/` | The Openware app: a launcher that installs, opens, updates and removes apps, with the assistant ([guide](apps/desktop/README.md)) | Owner |
| `apps/window/` | The desktop window: the program every browser app's desktop version is made from. A download is this program with the app inside it, and runs without a connection ([guide](apps/window/README.md)) | Owner |
| `apps/subnet-site/` | The subnet site: ledger, rounds, spec state, scores, guides, and the owner page with emergency and release controls ([guide](apps/subnet-site/README.md)) | Owner |
| `services/platform/` | The platform's site and tools Workers: they read releases and serve the shell and every tool origin ([guide](docs/platform.md)) | Owner |
| `services/accounts/` | The accounts Worker: sign-in with Google or email and password, sessions, monthly credits, cloud files and usage events. The site Worker forwards `/api/` to it ([guide](docs/platform.md#accounts)) | Owner |
| `services/releases/` | The release service: the only writer of releases; staging, scheduled promotion, rollback, turned-off tools ([guide](docs/platform.md)) | Owner |
| `packages/tool-sdk/` | Bridge client, theme tokens and test double for tools ([guide](packages/tool-sdk/README.md)) | Owner |
| `packages/typesetting/` | Fonts, spelling and hyphenation for apps that work on documents ([guide](packages/typesetting/README.md)) | Owner |
| `packages/tool-build/` | Vite configuration, WebAssembly build, tool response headers | Owner |
| `packages/structure/` | Manifest validation, structure checker and `openware new` scaffolding | Owner |
| `packages/e2e/` | Playwright helpers for tool browser tests, including `signIn`, which signs up a new account | Owner |
| `packages/native-sdk/` | The `openware-native` Rust crate every native tool uses: its version and in-app updates ([guide](packages/native-sdk/README.md)) | Owner |
| `tools/<tool-id>/` | One directory per tool, with a fixed layout ([docs/structure.md](docs/structure.md)) | Miners |
| `tools/example/` | Template tool that uses every bridge capability. Not a product. | Owner |
| `product/` | `projects.yaml` (projects, capabilities, packages), `spec/` (ranked features and criteria), `scoring.yaml` (scoring settings and limits), `rounds.yaml` (round clock, carry-over, upload limits), `chain.yaml` (subnet hyperparameters), `audit-rubric.md` (the AI security review's rubric), `fixtures/` (shared input files), `devsim.yaml` (the development sim's projects, round length and quality weights), `drafts/` (the sim's owner drafts of spec entries and validation tests, before they are pushed live) | Owner |
| `subnet/` | Incentive infrastructure, Python: the harness ([guide](docs/harness.md)), coordinator, indexer, validator, updater, releaser, miner CLI, simulator ([guide](docs/subnet.md)), the development sim ([guide](docs/devsim.md)) and the Docker Compose deployments in `subnet/deploy/`. MIT licence. | Owner |
| `schemas/` | JSON Schemas for every owner and harness file format | Owner |
| `tests/security/` | Sandbox and bridge security tests, with a hostile test tool | Owner |
| `tests/platform/` | Browser tests for releases and update handling | Owner |
| `tests/shell/`, `tests/accounts/`, `tests/accessibility/` | Browser tests for the shell's pages, files and handoffs between apps, for accounts and every way to sign in, and an accessibility scan of the shell | Owner |
| `tests/harness/` | What the harness runs in its sandbox: the Vitest config and support of the validation tests, the Playwright config, the interface check and accessibility scan of the winner check, and the server script | Owner |
| `tests/validation/` | Validation tests: one Vitest test per spec criterion and bug, run against a tool's headless session. They decide which criteria a change meets, on the subnet and in the development sim ([guide](docs/validation.md)) | Owner |
| `tests/speed/` | Speed tests, one file per project: the tool's commands on large files, to compare how long they take with main |
| `tests/damaged/` | Damaged-file tests, one file per project: the tool gets broken copies of its fixtures and has to keep working. The winner check and the full test run them ([guide](docs/validation.md#damaged-file-tests)) | Owner |
| `tests/mutation/` | Measures the validation tests: puts one small bug at a time into a working tool and reports those no test notices. The owner runs it on demand ([guide](docs/validation.md#how-good-the-tests-are)) | Owner |
| `tests/acceptance/` | The interface tests, one per criterion, that [D50](docs/decisions/0050-validation-runs-code.md) replaced with `tests/validation/`. No check runs them. | Owner |
| `tests/subnet-site/`, `tests/lighthouse/` | Browser tests of the built subnet site against fixed service answers, and the Lighthouse audit that `pnpm lighthouse` runs | Owner |
| `structure.yaml` | Every allowed file role, naming rule, import rule and function limit | Owner |
| `vendor/` | Vendored Rust crates, so builds run offline | Owner |
| `docs/guides/` | [Miner](docs/guides/miner.md), [development sim miner](docs/guides/devsim-miner.md), [validator](docs/guides/validator.md) and [operations](docs/guides/operations.md) guides | Owner |
| `llms.txt` | The repository explained for coding agents working for miners | Owner |
| `docs/decisions/` | Decision records | Owner |

## Requirements

- Node.js LTS (24 or newer) with pnpm. The exact pnpm version is in `package.json` under `packageManager`.
- Rust stable. `rust-toolchain.toml` adds the `wasm32-unknown-unknown` and `wasm32-wasip1` targets, rustfmt and Clippy.
- The wasm-bindgen CLI at the version in `Cargo.lock`: run `scripts/install-wasm-bindgen.sh`.
- Docker, for the local stack, the browser tests and the accounts tests. They run the accounts service's Postgres in a container.
- For the harness and subnet services: Docker with Compose, and uv. See [docs/harness.md](docs/harness.md) and [docs/subnet.md](docs/subnet.md).

## Set up

```sh
pnpm install --frozen-lockfile
scripts/install-wasm-bindgen.sh
pnpm build
```

## Run locally

The shell and the tools are served by the platform's Workers under Cloudflare's local runtime, each tool on its own origin, beside the accounts service and the release service that publishes to them:

```sh
pnpm stack    # publishes the working tree's builds, then serves them
```

Open http://app.localhost:4173 for production or http://staging.app.localhost:4173 for staging. Browsers resolve `*.localhost` to your own machine. See [docs/platform.md](docs/platform.md#run-locally).

The stack starts a Postgres container for accounts, `openware-accounts-db` on port 5433, and applies the migrations. Docker must be running. Pass `--database <url>` to use another Postgres, `--accounts-port` to move the accounts service from port 4178, or `--without-accounts` to run without Docker and without accounts, for example `pnpm stack --without-accounts`.

After rebuilding a tool, run `pnpm --filter @openware/releases publish:local --promote` and reload the page. For the subnet site, run `pnpm --filter @openware/subnet-site dev` and open http://localhost:5175.

## Commands

| Command | Does |
|---|---|
| `pnpm build` | Builds WebAssembly crates, then every tool and the shell. |
| `pnpm lint` | Runs Biome on the whole repository. |
| `pnpm typecheck` | Type-checks every package. |
| `pnpm test` | Runs every unit test. The accounts tests start a throwaway Postgres container, so Docker must be running. |
| `pnpm structure check` | Runs the structure checker on `tools/`. See [docs/structure.md](docs/structure.md). |
| `pnpm structure check:deps`, `check:policy`, `check:knip`, `check:rust` | Import rules, dependency policy, unused code, Rust lints. |
| `pnpm structure check:security` | Static security scan of `tools/`: no code from strings, no network outside the bridge, no injected HTML or hidden code. |
| `pnpm structure metrics` | Architecture metrics per tool for the ratchet. Add `--json` for machine output. |
| `pnpm structure baseline write` | Records current structure findings in `structure-baseline.yaml` after `structure.yaml` is tightened. |
| `pnpm structure new tool <tool> "<Name>"` | Scaffolds the owner files of a new tool. The project entry in `product/projects.yaml` is added by hand. |
| `pnpm structure new feature <tool> <feature>` | Scaffolds files in the right place. `new logic` and `new component` also exist, and `new crate` for the owner, as `Cargo.toml` is an owner file. |
| `pnpm stack` | Runs the platform's Workers, the accounts service with its Postgres container, and the release service locally, with the working tree's builds published. |
| `pnpm e2e` | Builds everything, starts the Worker stack with the security fixtures published and an empty accounts database of its own, then runs browser tests in Chromium, Firefox and WebKit. Needs Docker. |
| `pnpm lighthouse` | Audits Home, the catalog and every app's workspace with Lighthouse, with the mobile and desktop presets, against a running stack. Fails when performance or accessibility is below 90 on any page. Saves the reports in `lighthouse-report/`. |
| `pnpm check` | Lint, types, unit tests, structure, import rules, dependency policy, unused code and the security scan. |
| `cd subnet && uv run openware-devsim <command>` | The development sim: rounds, git submissions, deterministic checks and one site of merged work on one server. See [docs/devsim.md](docs/devsim.md). |
| `cd subnet && uv run --package openware-agent-miner agent-miner <command>` | The default miner, for the public subnet and the development sim: a coding agent (an API model or a command-line agent such as Claude Code) writes changes, the validators' checks run on them, and what passes is submitted. On Linux or macOS, or in Docker, which Windows needs for the subnet. See the [miner guide](docs/guides/miner.md#the-default-miner) and [mining in the sim](docs/guides/devsim-miner.md). |
| `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check` | Rust tests and lints. |
| `cargo deny check` | Rust licences, advisories, bans and sources of the workspace's crates. For those of `packages/native-sdk`, `apps/desktop` and `apps/window`, see their guides ([crate](packages/native-sdk/README.md#build-and-test), [Openware app](apps/desktop/README.md#build-and-test), [desktop window](apps/window/README.md#build-and-test)). |
| `scripts/openware-package.sh --environments <file> --public-key <key>` | Packages the Openware app for Windows and Linux into `apps/desktop/dist`. `pnpm --filter @openware/releases publish:local --only openware` then adds it to staging. See [the guide](apps/desktop/README.md#package-and-publish). |
| `scripts/window-runtime.sh --out <dir>`, then `scripts/window-package.sh <tool>` | Builds the desktop window for Windows and Linux, then packages a built browser tool in it: the downloads of the tool's desktop version go into `tools/<tool>/dist`. See [the guide](apps/window/README.md#package). |
| `scripts/offline-build.sh` | Builds a clean copy with the network disabled. |
| `cd subnet && uv run miner check --project <project>` | Runs the whole evaluation harness on your working tree. See [docs/harness.md](docs/harness.md). |
| `cd subnet && uv run pytest` | Subnet unit and loop tests. `-m docker` adds sandbox and corpus tests. |
| `cd subnet && uv run pytest -m docker e2e/test_recipes.py -k split` | One simulated miner's change through the full harness, without a chain. A few minutes. See [docs/subnet.md](docs/subnet.md#which-test-to-run) for which test fits a change. |
| `cd subnet && uv run pytest -m e2e e2e/test_round_loop.py` | The 20-round end-to-end test on a local chain in Docker, with scripted evidence. See [docs/subnet.md](docs/subnet.md). |
| `cd subnet && uv run pytest -m full e2e/test_full_loop.py -s` | The round loop with the full harness and real PDF toolkit changes from simulated miners, for phase sign-off. About 40 minutes. See [docs/subnet.md](docs/subnet.md#full-mode). |
| `cd subnet && uv run pytest -m e2e e2e/test_operations.py -s` | The deployments and guides on a local chain: owner stack, a validator, a miner's bug fix and a signed image update. See [docs/subnet.md](docs/subnet.md#operations). |
| `cd subnet && uv run openware-simulator` | Replays synthetic miners through the scoring code. See [docs/incentives.md](docs/incentives.md). |
| `cd subnet && uv run openware-subnet status --network test --wallet-name <wallet>` | Shows the owner's balance, the subnet registration price and any hyperparameter that differs from `product/chain.yaml`. `setup` registers and configures the subnet. See [docs/guides/operations.md](docs/guides/operations.md#1-subnet). |
| `cd subnet && uv run miner submit --project <project>` | Seals, uploads and commits a submission. `miner spec` and `miner status` show the spec and your results. |

## Dependencies

Every npm package version lives in the catalog in `pnpm-workspace.yaml`, and every `package.json` references it with `catalog:`. Every Rust crate version lives in `[workspace.dependencies]` in `Cargo.toml`, and crates are vendored in `vendor/`. Dependency install scripts are blocked. Renovate proposes updates monthly, and security fixes as soon as they are published.

To update Rust crates, change the versions in `Cargo.toml`, then run `scripts/update-crates.sh`. It resolves `Cargo.lock` and refills `vendor/` from outside the repository, because the repository's Cargo configuration is offline and only allows the crates already in `vendor/`. After a wasm-bindgen change, run `scripts/install-wasm-bindgen.sh` again.

## Licence

AGPL-3.0, see [LICENSE](LICENSE). `subnet/` has its own MIT licence, see [subnet/LICENSE](subnet/LICENSE).
