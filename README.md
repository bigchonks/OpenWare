# Browser Software Suite Subnet

A Bittensor subnet where miners build a suite of browser tools and the owner runs the platform that hosts them. [PLAN.md](PLAN.md) is the technical plan. [ROADMAP.md](ROADMAP.md) is the delivery schedule.

## Layout

| Path | Contents | Changed by |
|---|---|---|
| `apps/shell/` | The shell: routing, tool hosting, the bridge, dialogs, toasts | Owner |
| `packages/tool-sdk/` | Bridge client, theme tokens and test double for tools ([guide](packages/tool-sdk/README.md)) | Owner |
| `packages/tool-build/` | Vite configuration, WebAssembly build, bundle budgets, tool response headers | Owner |
| `packages/structure/` | Manifest validation, structure checker and `suite new` scaffolding | Owner |
| `packages/e2e/` | Playwright helpers for tool browser tests | Owner |
| `tools/<tool-id>/` | One directory per tool, with a fixed layout ([docs/structure.md](docs/structure.md)) | Miners |
| `tools/example/` | Template tool that uses every bridge capability. Not a product. | Owner |
| `product/` | `projects.yaml`: projects, capabilities, packages and budgets | Owner |
| `schemas/` | JSON Schemas for `tool.yaml` and `projects.yaml` | Owner |
| `tests/security/` | Sandbox and bridge security tests, with a hostile test tool | Owner |
| `structure.yaml` | Every allowed file role, naming rule, import rule and size limit | Owner |
| `vendor/` | Vendored Rust crates, so builds run offline | Owner |
| `docs/decisions/` | Decision records | Owner |

## Requirements

- Node.js LTS (24 or newer) with pnpm. The exact pnpm version is in `package.json` under `packageManager`.
- Rust stable. `rust-toolchain.toml` adds the `wasm32-unknown-unknown` target, rustfmt and Clippy.
- The wasm-bindgen CLI at the version in `Cargo.lock`: run `scripts/install-wasm-bindgen.sh`.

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
| `pnpm structure new feature <tool> <feature>` | Scaffolds files in the right place. `new logic`, `new component` and `new crate` also exist. |
| `pnpm e2e` | Builds with the security fixtures, then runs browser tests in Chromium, Firefox and WebKit. |
| `pnpm check` | Lint, types, unit tests, structure, import rules, dependency policy and unused code. |
| `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check` | Rust tests and lints. |
| `cargo deny check` | Rust licences, advisories, bans and sources. |
| `scripts/offline-build.sh` | Builds a clean copy with the network disabled. |

## Dependencies

Every npm package version lives in the catalog in `pnpm-workspace.yaml`, and every `package.json` references it with `catalog:`. Every Rust crate version lives in `[workspace.dependencies]` in `Cargo.toml`, and crates are vendored in `vendor/`. Dependency install scripts are blocked. Renovate proposes updates monthly, and security fixes as soon as they are published.

To update Rust crates, change `Cargo.toml`, run `cargo update`, then `cargo vendor --locked vendor`.

## Licence

AGPL-3.0, see [LICENSE](LICENSE). `subnet/`, added in Phase 2, will carry its own MIT licence.
