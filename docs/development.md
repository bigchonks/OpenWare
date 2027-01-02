# Working on this repository

What each folder holds, how to build and run everything on your own machine, and every command. To mine, start with the [miner guide](guides/miner.md); it needs nothing from this page.

## Layout

| Path | Contents | Changed by |
|---|---|---|
| `apps/shell/` | The shell: Home with the assistant, app catalog and details pages, the app workspace that hosts tools, files on the device and in the cloud, settings, account, the bridge, dialogs, toasts | Owner |
| `apps/desktop/` | The Openware app: a launcher that installs, opens, updates and removes apps, with the assistant ([guide](../apps/desktop/README.md)) | Owner |
| `apps/window/` | The desktop window: the program every browser app's desktop version is made from. A download is this program with the app inside it, and runs without a connection ([guide](../apps/window/README.md)) | Owner |
| `apps/subnet-site/` | The subnet site: ledger, rounds, spec state, scores, guides, and the owner page with emergency and release controls ([guide](../apps/subnet-site/README.md)) | Owner |
| `services/platform/` | The platform's site and tools Workers: they read releases and serve the shell and every tool origin ([guide](platform.md)) | Owner |
| `services/accounts/` | The accounts Worker: sign-in with Google or email and password, sessions, monthly credits, cloud files and usage events. The site Worker forwards `/api/` to it ([guide](platform.md#accounts)) | Owner |
| `services/releases/` | The release service: the only writer of releases; staging, scheduled promotion, rollback, turned-off tools ([guide](platform.md)) | Owner |
| `packages/tool-sdk/` | Bridge client, theme tokens and test double for tools ([guide](../packages/tool-sdk/README.md)) | Owner |
| `packages/typesetting/` | Fonts, spelling and hyphenation for apps that work on documents ([guide](../packages/typesetting/README.md)) | Owner |
| `packages/tool-build/` | Vite configuration, WebAssembly build, tool response headers | Owner |
| `packages/structure/` | Manifest validation, structure checker and `openware new` scaffolding | Owner |
| `packages/e2e/` | Playwright helpers for tool browser tests, including `signIn`, which signs up a new account | Owner |
| `packages/native-sdk/` | The `openware-native` Rust crate every native tool uses: its version and in-app updates ([guide](../packages/native-sdk/README.md)) | Owner |
| `tools/<tool-id>/` | One directory per tool, with a fixed layout ([docs/structure.md](structure.md)) | Miners |
| `tests/example/`, `tests/pdf-toolkit/`, `tests/practice/` | The practice apps of the tests: the Example, which uses every bridge capability, and a small PDF toolkit, with its spec, fixtures and tests. Not products ([D88](decisions/0088-only-real-products.md)) | Owner |
| `product/` | `projects.yaml` (projects, capabilities, packages), `spec/` (ranked features and criteria), `scoring.yaml` (scoring settings and limits), `rounds.yaml` (round clock, upload limits), `chain.yaml` (subnet hyperparameters), `audit-rubric.md` (the AI security review's rubric), `fixtures/` (shared input files), `devsim.yaml` (the development sim's projects, round length and quality weights), `drafts/` (the sim's owner drafts of spec entries and validation tests, before they are pushed live) | Owner |
| `subnet/` | Incentive infrastructure, Python: the harness ([guide](harness.md)), coordinator, indexer, validator, updater, releaser, miner CLI, simulator ([guide](subnet.md)), the development sim ([guide](devsim.md)) and the Docker Compose deployments in `subnet/deploy/`. MIT licence. | Owner |
| `schemas/` | JSON Schemas for every owner and harness file format | Owner |
| `tests/security/` | Sandbox and bridge security tests, with a hostile test tool | Owner |
| `tests/platform/` | Browser tests for releases and update handling | Owner |
| `tests/shell/`, `tests/accounts/`, `tests/accessibility/` | Browser tests for the shell's pages, files and handoffs between apps, for accounts and every way to sign in, and an accessibility scan of the shell | Owner |
| `tests/harness/` | What the harness runs in its sandbox: the Vitest config and support of the validation tests, the Playwright config, the interface check and accessibility scan of the winner check, and the server script | Owner |
| `tests/validation/` | Validation tests: one Vitest test per spec criterion and bug, run against a tool's headless session. They decide which criteria a change meets, on the subnet and in the development sim ([guide](validation.md)) | Owner |
| `tests/speed/` | Speed tests, one file per project: the tool's commands on large files, to compare how long they take with main | Owner |
| `tests/damaged/` | Damaged-file tests, one file per project: the tool gets broken copies of its fixtures and has to keep working. The winner check and the full test run them ([guide](validation.md#damaged-file-tests)) | Owner |
| `tests/mutation/` | Measures the validation tests: puts one small bug at a time into a working tool and reports those no test notices. The owner runs it on demand ([guide](validation.md#how-good-the-tests-are)) | Owner |
| `tests/acceptance/` | The interface tests, one per criterion, that [D50](decisions/0050-validation-runs-code.md) replaced with `tests/validation/`. No check runs them. | Owner |
| `tests/subnet-site/`, `tests/lighthouse/` | Browser tests of the built subnet site against fixed service answers, and the Lighthouse audit that `pnpm lighthouse` runs | Owner |
| `structure.yaml` | Every allowed file role, naming rule, import rule and function limit | Owner |
| `vendor/` | Vendored Rust crates, so builds run offline | Owner |
| `docs/guides/` | [Miner](guides/miner.md), [default miner](guides/default-miner.md), [rewards](guides/rewards.md), [development sim miner](guides/devsim-miner.md), [validator](guides/validator.md), [operations](guides/operations.md) and [new app](guides/new-app.md) guides | Owner |
| `llms.txt` | The repository explained for coding agents working for miners | Owner |
| `docs/decisions/` | Decision records | Owner |

## Requirements

- Node.js LTS (24 or newer) with pnpm. The exact pnpm version is in `package.json` under `packageManager`.
- Rust stable. `rust-toolchain.toml` adds the `wasm32-unknown-unknown` and `wasm32-wasip1` targets, rustfmt and Clippy.
- The wasm-bindgen CLI at the version in `Cargo.lock`: run `scripts/install-wasm-bindgen.sh`.
- Docker, for the local stack, the browser tests and the accounts tests. They run the accounts service's Postgres in a container.
- For the harness and subnet services: Docker with Compose, and uv. See [docs/harness.md](harness.md) and [docs/subnet.md](subnet.md).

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

Open http://app.localhost:4173 for production or http://staging.app.localhost:4173 for staging. Browsers resolve `*.localhost` to your own machine. See [docs/platform.md](platform.md#run-locally).

The stack starts a Postgres container for accounts, `openware-accounts-db` on port 5433, and applies the migrations. Docker must be running. Pass `--database <url>` to use another Postgres, `--accounts-port` to move the accounts service from port 4178, or `--without-accounts` to run without Docker and without accounts, for example `pnpm stack --without-accounts`.

After rebuilding a tool, run `pnpm --filter @openware/releases publish:local --promote` and reload the page. For the subnet site, run `pnpm --filter @openware/subnet-site dev` and open http://localhost:5175.

## Commands

| Command | Does |
|---|---|
| `pnpm build` | Builds WebAssembly crates, then every tool and the shell. |
| `pnpm lint` | Runs Biome on the whole repository. |
| `pnpm typecheck` | Type-checks every package. |
| `pnpm test` | Runs every unit test. The accounts tests start a throwaway Postgres container, so Docker must be running. |
| `pnpm structure check` | Runs the structure checker on `tools/`. See [docs/structure.md](structure.md). |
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
| `cd subnet && uv run openware-devsim <command>` | The development sim: rounds, git submissions, deterministic checks and one site of merged work on one server. See [docs/devsim.md](devsim.md). |
| `cd subnet && uv run --package openware-agent-miner agent-miner <command>` | The default miner, for the public subnet and the development sim: a coding agent (an API model or a command-line agent such as Claude Code) writes changes, the validators' checks run on them, and what passes is submitted. On Linux or macOS, or in Docker, which Windows needs for the subnet. See [the default miner](guides/default-miner.md) and [mining in the sim](guides/devsim-miner.md). |
| `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check` | Rust tests and lints. |
| `cargo deny check` | Rust licences, advisories, bans and sources of the workspace's crates. For those of `packages/native-sdk`, `apps/desktop` and `apps/window`, see their guides ([crate](../packages/native-sdk/README.md#build-and-test), [Openware app](../apps/desktop/README.md#build-and-test), [desktop window](../apps/window/README.md#build-and-test)). |
| `scripts/openware-package.sh --environments <file> --public-key <key>` | Packages the Openware app for Windows and Linux into `apps/desktop/dist`. `pnpm --filter @openware/releases publish:local --only openware` then adds it to staging. See [the guide](../apps/desktop/README.md#package-and-publish). |
| `scripts/window-runtime.sh --out <dir>`, then `scripts/window-package.sh <tool>` | Builds the desktop window for Windows and Linux, then packages a built browser tool in it: the downloads of the tool's desktop version go into `tools/<tool>/dist`. See [the guide](../apps/window/README.md#package). |
| `scripts/offline-build.sh` | Builds a clean copy with the network disabled. |
| `cd subnet && uv run miner check --project <project>` | Runs the whole evaluation harness on your working tree. See [docs/harness.md](harness.md). |
| `cd subnet && uv run pytest` | Subnet unit and loop tests. `-m docker` adds sandbox and corpus tests. |
| `cd subnet && uv run pytest -m docker e2e/test_recipes.py -k split` | One simulated miner's change through the full harness, without a chain. A few minutes. See [docs/subnet.md](subnet.md#which-test-to-run) for which test fits a change. |
| `cd subnet && uv run pytest -m e2e e2e/test_round_loop.py` | The 20-round end-to-end test on a local chain in Docker, with scripted evidence. See [docs/subnet.md](subnet.md). |
| `cd subnet && uv run pytest -m full e2e/test_full_loop.py -s` | The round loop with the full harness and real PDF toolkit changes from simulated miners, for phase sign-off. About 40 minutes. See [docs/subnet.md](subnet.md#full-mode). |
| `cd subnet && uv run pytest -m e2e e2e/test_operations.py -s` | The deployments and guides on a local chain: owner stack, a validator, a miner's bug fix and a signed image update. See [docs/subnet.md](subnet.md#operations). |
| `cd subnet && uv run openware-simulator` | Replays synthetic miners through the scoring code. See [docs/incentives.md](incentives.md). |
| `cd subnet && uv run openware-subnet status --network test --wallet-name <wallet>` | Shows the owner's balance, the subnet registration price and any hyperparameter that differs from `product/chain.yaml`. `setup` registers and configures the subnet. See [docs/guides/operations.md](guides/operations.md#1-subnet). |
| `cd subnet && uv run miner submit --project <project>` | Seals, uploads and commits a submission. `miner spec` and `miner status` show the spec and your results. |

## Trying the assistant

`tests/assistant` has 36 everyday requests to Press and Slides, such as "Centre the title". Each runs as on the site, with the assistant's own instructions and the app's own session, and the document it leaves tells whether it was done. It needs a model's key and costs a few cents.

1. Copy `tests/assistant/.env.example` to `tests/assistant/.env.local` and fill in the address, the key and one or more models.
2. Run `pnpm exec vitest run -c tests/assistant/vitest.config.ts --disable-console-intercept`. Add `-t "Centre"` for some of the requests. They run one after another in each app, and `ASSISTANT_PART=1/3` to `3/3` in three terminals shares them out.

It prints each request with the answers and the seconds it took and the calls that failed, and then the averages for each model. Run it after a change to the assistant, to what an app tells it, or before choosing another model.

## Dependencies

Every npm package version lives in the catalog in `pnpm-workspace.yaml`, and every `package.json` references it with `catalog:`. Every Rust crate version lives in `[workspace.dependencies]` in `Cargo.toml`, and crates are vendored in `vendor/`. Dependency install scripts are blocked. Renovate proposes updates monthly, and security fixes as soon as they are published.

To update Rust crates, change the versions in `Cargo.toml`, then run `scripts/update-crates.sh`. It resolves `Cargo.lock` and refills `vendor/` from outside the repository, because the repository's Cargo configuration is offline and only allows the crates already in `vendor/`. After a wasm-bindgen change, run `scripts/install-wasm-bindgen.sh` again.
