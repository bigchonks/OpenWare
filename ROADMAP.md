# Roadmap

This roadmap delivers [PLAN.md](PLAN.md) in phases, ordered by dependency: each phase builds only on what earlier phases produce. A phase ends when its exit criteria are met.

| Phase | Name | Depends on | Outcome |
|---|---|---|---|
| 1 | Tool platform | Nothing | Tools run in the shell through the SDK, inside the enforced structure |
| 2 | Harness | Phase 1 | A change to a tool is evaluated and scored end to end, without a chain |
| 3 | Subnet loop | Phase 2 | Full multi-project round loop on a local chain |
| 4 | Full loop | Phase 3 | Real code merged through the full harness on a local chain |
| 5 | Platform | Phase 4 | Merged tools build, publish and update in the shell on their own, with staging and production, proven locally |
| 6 | Operations | Phase 5 | Everything needed to run the subnet in public, proven on a local chain |
| 7 | User services | Phase 6 | Accounts and storage, proven locally |
| 8 | Payments and media | Phase 7 | Paid plan, server services and rendering, proven locally |
| 9 | Testnet | Phase 8 | External miners and validators on testnet |
| 10 | Mainnet and launch | Phase 9 | Subnet on mainnet, product hosted, free and paid plans public |
| 11 | Expansion | Phase 10 | More projects, user-driven spec, desktop app |

Phases 4 to 8 run on a local chain, with simulated miners making real changes to the PDF toolkit. The testnet of Phase 9 is hosted as production will be: the platform on Cloudflare at openware.app, the owner services and a validator on one server, and the image, blobs and backups on Hippius.

## Phase 1: Tool platform

**Goal:** the contract every tool is built against. A tool can be scaffolded, run in the shell, call the platform through the SDK, and pass the structure gates.

Deliverables:

- [x] Monorepo skeleton: pnpm, Turborepo, Vite, Solid, Biome, Vitest, a Cargo workspace for WebAssembly crates, Playwright, CI
- [x] JSON Schemas for `tool.yaml` and `projects.yaml`
- [x] `tool-sdk` v1: the bridge client for every capability in `PLAN.md` section 10, theme tokens that match the shell, a test double, and an API Extractor report
- [x] Shell: hosts each tool in a sandboxed cross-origin iframe with the CSP from `PLAN.md` section 10, and enforces each tool's declared capabilities
- [x] Bridge, real implementations: `files.*`, `storage.scratch`, `ui.*`, `telemetry.event`. User, cloud and entitlement calls answer from the test double until Phases 7 and 8
- [x] `structure.yaml` v1, the structure checker (ts-morph), generated `dependency-cruiser` rules, knip, Clippy and `#![forbid(unsafe_code)]` checks, and `docs/structure.md`
- [x] Scaffolding commands: `openware new feature`, `openware new logic`, `openware new component`, `openware new crate`
- [x] Build pipeline: `build:wasm` (Cargo and wasm-bindgen) before `vite build`, ordered by Turborepo
- [x] Dependency control: approved pnpm catalog, frozen lockfile with install scripts blocked, Cargo workspace dependencies with vendored crates and `cargo-deny`, per-project `allowed_packages`, Renovate configuration
- [x] Example tool: a minimal template with one TypeScript feature and one Rust crate, used by the scaffolding commands and the checker tests (not a product)
- [x] The decisions in `PLAN.md` section 17 recorded in `docs/decisions/`

Exit criteria:

- The example tool runs in the shell and uses every bridge capability, against the real bridge or the test double
- A malicious test tool cannot read shell storage, other tools or the network, or call a capability it did not declare (Playwright security tests)
- The structure checker rejects every case in a corpus of at least 30 deliberately misplaced changes (helpers in the wrong file, cross-feature imports, impure logic, single-use `shared/` exports, suppression comments, `unsafe` Rust), and accepts the example tool
- A clean build from the vendored dependencies works with the network disabled

## Phase 2: Harness

**Goal:** given a base commit and a submission, produce a score that any validator would reproduce. No chain is involved yet.

Deliverables:

- [x] JSON Schemas for the product spec, `scoring.yaml`, submission manifests, benchmark files and score reports
- [x] Product spec for the PDF toolkit, the test project for the harness, with ranked features and Given, When, Then criteria
- [x] Sandbox: Docker isolation with no network and a fresh container per stage, the owner's validation tests in one of their own
- [x] Gates: rebase, scope limited to the project's tool directory, protected files, structure checker, ratchet, dependencies, security scan, the validation tests that pass on main, no regressions
- [x] Verification without claims: one owner-written validation test per criterion and bug, run on main and on the candidate against the tool's headless session ([D50](docs/decisions/0050-validation-runs-code.md), [D58](docs/decisions/0058-public-subnet-validates-with-code.md))
- [x] Benchmarks: Hyperfine, Criterion and Playwright timing, with the statistics from `PLAN.md` section 7
- [x] Similarity detection with the score threshold and configurable window
- [x] Reimplementation check within each project
- [x] The measured quality factor and the submission score from `scoring.yaml`
- [x] Error taxonomy (`MINER_*`, `VALIDATOR_*`)
- [x] `miner check`: runs the whole harness locally

Exit criteria:

- Each criterion is decided by one validation test, which runs code only and gives the same outcome on every run
- Copied and lightly edited solutions score above 0.9 similarity to the original; independently designed solutions to the same criterion score below 0.5
- Two independent harness runs give the same verdicts, and scores within 10% of each other, on a corpus of good and bad submissions
- Patch-size, timeout and disk limits hold against oversized and hanging submissions

## Phase 3: Subnet loop

**Goal:** one complete round cycle, from commitment through merge to weights, on a local chain.

Deliverables:

- [x] Commitment plaintext and AES-GCM blob formats, with test vectors
- [x] `indexer`: commitments, reveals, registrations, `AlphaBurned` events
- [x] `coordinator`: shared round clock with automatic `R` extension, btauth-signed upload, blob store, spec state, ledger, per-project merge queues (FastAPI, Postgres, S3-compatible store, alembic)
- [x] `validator`: runs the harness on revealed submissions, posts score reports, verifies the ledger, keeps per-project moving-average scores, calls `SetWeights`
- [x] `miner` CLI: `spec`, `submit` (seal every project's submission into one commitment, upload, commit) and `status`
- [x] Screener mode for the owner
- [x] Owner dashboard v0 (merges ranked by risk and impact, round results, rollout health) and emergency controls (revert a merge, pause a project, turn off a tool, ban a coldkey)
- [x] `docs/scoring.md` and `docs/incentives.md`: a plain summary first, then formulas, anti-gaming rules and code links
- [x] Offline simulator: replays synthetic miners (honest, consistent runner-up, frequent winner, blatant copier, near-copier, same-round duplicator across coldkeys, stale resubmitter, spammer, colluding pair) through the real scoring and moving-average code
- [x] End-to-end test: docker-compose with local chain, coordinator, 2 validators and 3 scripted miners (runs on this machine, not on CI runners)

Exit criteria:

- A timelock commitment is written, auto-revealed and read back on the local chain
- The e2e test runs 20 consecutive rounds on the PDF toolkit and the example tool, with parallel merges, carry-over, a resubmission and a conflict, and validators set matching weights
- The simulator shows that copiers and spammers together earn under 5% of emission, same-round duplicators across coldkeys earn less than an honest miner of equal skill who wins, near-copiers earn less than the miners they copy, stale resubmitters decay once their criteria merge, colluding pairs earn no more than one honest miner of equal skill, and a consistent runner-up keeps a score close to its submission quality

## Phase 4: Full loop

**Goal:** the round loop with the real harness, not scripted evidence, merging real PDF toolkit code on a local chain.

Deliverables:

- [x] Validators run the full harness from their container, with access to Docker and the sandbox image ([D29](docs/decisions/0029-harness-in-containers.md))
- [x] The coordinator's screener and merge queue run the full harness, the merge queue in `merge` mode with the winner check, as `PLAN.md` section 8 describes
- [x] The model for the owner's post-merge audit: any chat-completions endpoint, with a scripted reply for tests. No evaluation uses a model
- [x] Simulated miners submitting real changes to the PDF toolkit through `miner submit`, from recipes applied to main as it stands
- [x] A larger PDF toolkit spec, so open criteria stay ahead of miners
- [x] An end-to-end run in full mode, alongside the scripted one

Exit criteria:

- Real changes merge through the full harness on the local chain, and the merged tool builds and passes its tests
- Validator scores for the same submission are within 10% of the median for at least 90% of submissions
- Validators pick the same winner per project in at least 95% of rounds

## Phase 5: Platform

**Goal:** the website that hosts the tools, with every merged change built, published and live in staging on its own, and promoted to production on a schedule. Built and proven locally on the stack it will run on in production ([D28](docs/decisions/0028-hosting-and-releases.md)).

Deliverables:

- [x] Release manifest: the shell reads which tools exist, and which build of each, at runtime instead of compiling the list in
- [x] Release builds: after each merge, the changed tool is built from source in the offline sandbox image and published to content-addressed storage (R2)
- [x] Tool origin Worker: one Worker serves every tool origin from storage, with the CSP and headers from `packages/tool-build`
- [x] Environments: a staging manifest updated on every merge, a production manifest promoted from staging on an owner-set schedule, and rollback to any earlier manifest
- [x] Update handling: open tool sessions keep their version, and the next open loads the new one
- [x] Public site in the shell: tool catalog, a page per tool, settings and a file browser
- [x] The full stack running locally under Cloudflare's local runtime, with the local chain

Exit criteria:

- A merge on the local chain reaches local staging with no manual step, and the updated tool loads in the shell
- A scheduled promotion moves staging to production, and a rollback restores the previous production in one step
- A tool's build in staging is byte-identical to a build of the same commit made in the harness sandbox
- The security tests from Phase 1 pass against the Worker-served tool origins

## Phase 6: Operations

**Goal:** everything needed to run the subnet in public, proven on a local chain.

Deliverables:

- [x] Platform and development side kept apart ([D31](docs/decisions/0031-platform-and-development.md)): the platform's Workers only read releases; a separate release service writes them and holds promotion, rollback, the schedule and turned-off tools
- [x] Coordinator and indexer deployment (`subnet/deploy/owner`): Postgres, blobs in an S3-compatible bucket such as Cloudflare R2, main mirrored to the public repository
- [x] Signed image updates for validators ([D33](docs/decisions/0033-signed-image-updates.md)): images pinned by digest and signed with the subnet owner hotkey, and an updater beside each validator (`subnet/deploy/validator`) that installs only newer signed releases
- [x] The subnet site (`apps/subnet-site`): public ledger, per-round results, spec state, scores and guides pages, and the owner page with merges, audits, emergency and release controls
- [x] Bugs as owner-written spec tasks, with a severity and a regression test per fix ([D32](docs/decisions/0032-bugs-in-the-spec.md))
- [x] Miner, validator and operations guides, plus `llms.txt` for coding-agent miners
- [x] Continuous post-merge security audit, reporting findings to the owner page and the merge risk ranking ([D34](docs/decisions/0034-audit-reports-to-the-owner.md))

Exit criteria:

- A validator and a miner set up from the guides alone and complete rounds on the local chain
- A validator image update rolls out through the updater with a signed digest
- A bug listed in the spec is fixed by a submission and closed by its merge

## Phase 7: User services

**Goal:** the services users need, built and proven locally, ready to host.

Deliverables:

- [x] Accounts with passkeys and 1 GB cloud storage, replacing the test double behind `user.current` and `cloud.*`, as Workers with serverless Postgres and R2
- [x] Privacy-respecting analytics feeding `telemetry.event`
- [x] Cross-tool file handoff in the shell, so a file saved by one tool opens in another

Exit criteria:

- The shell, accounts and storage run locally against the real services, with no test double
- Lighthouse performance and accessibility scores of 90 or more on every tool page

## Phase 8: Payments and media

**Goal:** the paid plan and heavy media support, built and proven locally.

Deliverables:

- [ ] Payments through a merchant of record in test mode, the Openware plan and one-click cancellation, replacing the shell's fixed "not included" answer to `entitlements.check`
- [ ] Server tool services written in Rust, running in gVisor or Firecracker containers, with an external security audit of the container sandbox
- [ ] GPU render workers that start per job, with render allowance and top-ups through `render.submit`
- [ ] VMAF and SSIM correctness gates

Exit criteria:

- A test-mode subscription unlocks paid features through `entitlements.check`, and cancelling removes them
- 1080p export within 2 times real time on the reference worker

## Phase 9: Testnet

**Goal:** real external miners and validators under real conditions.

Deliverables:

- [x] Subnet registered on testnet, hyperparameters set as in `PLAN.md` section 3
- [x] Hosted as production: the shell, the tool origins, accounts, staging and production on Cloudflare, the subnet services on one server, the subnet image and blobs on Hippius, daily backups ([platform.md](docs/platform.md#hosting), [operations guide](docs/guides/operations.md))
- [ ] The PDF toolkit spec opened to miners
- [ ] 5 to 10 invited miners and 2 external validators
- [ ] Red-team exercise: invite miners to attack scope rules, sandbox and scoring for bounties

Exit criteria:

- 100 or more contributions merged from external miners
- Validator agreement holds at the Phase 4 levels
- No unresolved critical or high findings from the red-team exercise

## Phase 10: Mainnet and launch

**Goal:** the subnet on mainnet, building a hosted product with real users.

Deliverables:

- [ ] Mainnet subnet registration, identity and owner multisig
- [x] Hosting live on Cloudflare: the shell, the tool origins, staging and production (since the testnet)
- [ ] Public free tier and the Openware plan
- [ ] Landing pages for search traffic
- [ ] Trademark search done, original names chosen, terms of service and privacy policy published
- [ ] Project emission shares adjusted by usage and revenue
- [ ] Monthly public accounts and the first `add_stake_burn` buyback

Exit criteria:

- 10,000 monthly active users and 500 paying subscribers
- 1,000 or more contributions merged on mainnet
- Monthly revenue covers infrastructure costs, and the first buyback is executed and published
- Render cost per paid user stays below 30% of plan revenue
- No security incident affecting user data

## Phase 11: Expansion

Deliverables, in order of user demand:

- [ ] Spec projects opened to miners: photo editor, vector illustration, graphic design with templates, whiteboard and diagrams, document editor
- [ ] Spec projects opened to miners: audio editor, screen recorder, video editor, motion graphics; GPU validator requirement announced before it applies
- [ ] Spec projects opened to miners: spreadsheets, presentations, notes, invoicing, forms, scheduling, CRM, website builder
- [ ] User feature requests and votes adjusting spec ranks through a published formula
- [x] Desktop version of browser apps: each app's own download, the desktop window (`apps/window`) with the app inside it, which runs without a connection ([D62](docs/decisions/0062-desktop-windows-for-browser-apps.md))

## Next steps

Phase 6 is complete. On the local chain, `subnet/e2e/test_operations.py` follows the guides as written: the owner builds and pushes the subnet image, signs it with the subnet owner hotkey and starts `subnet/deploy/owner` with its blobs in an S3-compatible store; a validator sets up `subnet/deploy/validator`; a miner clones the public repository and fixes a bug listed in the spec. The fix merges and closes the bug, the validator reports and sets weights, and a second signed image rolls out through the updater, after which the updated validator keeps setting weights. The platform's Workers now only read releases; the release service and the subnet site hold every operating control. See [docs/architecture.md](docs/architecture.md) and [docs/subnet.md](docs/subnet.md#operations).

Phase 7 is complete. The local stack runs the shell with the accounts Worker against real Postgres through Hyperdrive's local mode, local R2 for user files and Analytics Engine for telemetry, with no test double behind `user.current` or `cloud.*`. Passkey accounts, recovery codes, cloud files and cross-tool file handoff are covered by the Playwright openware, which passes in Chromium, Firefox and WebKit, and `pnpm lighthouse` scores the landing page, the catalog and every tool page 90 or more for performance and accessibility. The shell has a landing page, an app catalog and a full-height workspace, and tools follow the styling guidelines in [docs/styling.md](docs/styling.md). The harness sandbox serves the same accounts from Postgres in its image, so miners' tests can sign in ([D41](docs/decisions/0041-accounts-in-the-harness.md)).

Phase 8, payments and media, replaces the shell's placeholder answers to `entitlements.check`, which says no plan includes any feature, and `render.submit`, which returns a job id without keeping or running the job.
