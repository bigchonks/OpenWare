# Roadmap

This roadmap delivers [PLAN.md](PLAN.md) in phases, ordered by dependency: each phase builds only on what earlier phases produce. A phase ends when its exit criteria are met, not on a date. Durations are estimates for an owner team of 2 to 3 engineers.

| Phase | Name | Estimate | Depends on | Outcome |
|---|---|---|---|---|
| 1 | Tool platform | 5 weeks | Nothing | Tools run in the shell through the SDK, inside the enforced structure |
| 2 | Harness | 5 weeks | Phase 1 | A change to a tool is evaluated and scored end to end, without a chain |
| 3 | Subnet loop | 5 weeks | Phase 2 | Full multi-project round loop on a local chain |
| 4 | Testnet and private round | 6 weeks | Phase 3 | External miners merge real code on testnet |
| 5 | User services and public launch | 8 weeks | Phase 4 | Accounts and storage live, subnet on mainnet, free tier public |
| 6 | Paid plan | 12 weeks | Phase 5 | Paying users, first buyback |
| 7 | Media | 16 weeks | Phase 6 | Server services, rendering, GPU validation |
| 8 | Expansion | Ongoing | Phase 7 | User-driven spec, desktop app |

## Phase 1: Tool platform

**Goal:** the contract every tool is built against. A tool can be scaffolded, run in the shell, call the platform through the SDK, and pass the structure gates.

Deliverables:

- [ ] `suite` monorepo skeleton: pnpm, Turborepo, Vite, Solid, Biome, Vitest, a Cargo workspace for WebAssembly crates, Playwright, CI
- [ ] JSON Schemas for `tool.yaml` and `projects.yaml`
- [ ] `tool-sdk` v1: the bridge client for every capability in `PLAN.md` section 10, theme tokens that match the shell, a test double, and an API Extractor report
- [ ] Shell: hosts each tool in a sandboxed cross-origin iframe with the CSP from `PLAN.md` section 10, and enforces each tool's declared capabilities
- [ ] Bridge, real implementations: `files.*`, `storage.scratch`, `ui.*`, `telemetry.event`. User, cloud and entitlement calls answer from the test double until Phase 5
- [ ] `structure.yaml` v1, the structure checker (ts-morph), generated `dependency-cruiser` rules, knip, Clippy and `#![forbid(unsafe_code)]` checks, and `docs/structure.md`
- [ ] Scaffolding commands: `suite new feature`, `suite new logic`, `suite new component`, `suite new crate`
- [ ] Build pipeline: `build:wasm` (Cargo and wasm-bindgen) before `vite build`, ordered by Turborepo
- [ ] Dependency control: approved pnpm catalog, local registry mirror, Cargo workspace dependencies with vendored crates and `cargo-deny`, per-project `allowed_packages` and `bundle_budget_kb`, Renovate configuration
- [ ] Example tool: a minimal template with one TypeScript feature and one Rust crate, used by the scaffolding commands and the checker tests (not a product)
- [ ] The decisions in `PLAN.md` section 17 recorded in `docs/decisions/`

Exit criteria:

- The example tool runs in the shell and uses every bridge capability, against the real bridge or the test double
- A malicious test tool cannot read shell storage, other tools or the network, or call a capability it did not declare (Playwright security tests)
- The structure checker rejects every case in a corpus of at least 30 deliberately misplaced changes (helpers in the wrong file, cross-feature imports, impure logic, single-use `shared/` exports, suppression comments, `unsafe` Rust), and accepts the example tool
- A clean build from the vendored dependencies works with the network disabled

## Phase 2: Harness

**Goal:** given a base commit and a submission, produce a score that any validator would reproduce. No chain is involved yet.

Deliverables:

- [ ] JSON Schemas for the product spec, `scoring.yaml`, contribution manifests, benchmark files and score reports
- [ ] Product spec for the PDF toolkit, the test project for the harness, with ranked features and Given, When, Then criteria
- [ ] Sandbox: Docker isolation with no network, a separate verifier container, and a budgeted proxy for the pinned model
- [ ] Gates: rebase, scope derived from claims, protected files, structure checker, ratchet, dependencies and bundle budget, security scan, full test suite, accessibility, no regressions
- [ ] Claim verification: miner tests that fail on the base and pass on the candidate, and the pinned browser agent checking each criterion
- [ ] Benchmarks: Hyperfine, Criterion and Playwright timing, with the statistics from `PLAN.md` section 7
- [ ] Similarity detection with the score threshold and configurable window
- [ ] Reimplementation check within each project
- [ ] Quality review and the submission score from `scoring.yaml`
- [ ] Error taxonomy (`MINER_*`, `VALIDATOR_*`)
- [ ] `miner check`: runs the whole harness locally

Exit criteria:

- Browser agent verdicts agree with a human on at least 95% of criterion runs, with a median under 60 seconds per criterion
- Independent agent-written solutions to the same criterion score below 0.5 similarity; copied and lightly edited ones score above 0.9
- Two harness runs on different machines give the same verdicts, and scores within 10% of each other, on a corpus of good and bad submissions
- Patch-size, timeout and disk limits hold against oversized and hanging submissions

## Phase 3: Subnet loop

**Goal:** one complete round cycle, from commitment through merge to weights, on a local chain.

Deliverables:

- [ ] Commitment plaintext and AES-GCM blob formats, with test vectors
- [ ] `indexer`: commitments, reveals, registrations, `AlphaBurned` events
- [ ] `coordinator`: shared round clock with automatic `R` extension, btauth-signed upload, blob store, spec state, ledger, per-project merge queues (FastAPI, Postgres, S3-compatible store, alembic)
- [ ] `validator`: runs the harness on revealed submissions, posts score reports, verifies the ledger, keeps per-project moving-average scores, calls `SetWeights`
- [ ] `miner` CLI: `spec`, `submit` (seal every project's submission into one commitment, upload, commit) and `status`
- [ ] Screener mode for the owner
- [ ] Owner dashboard v0 (merges ranked by risk and impact, round results, rollout health) and emergency controls (revert a merge, pause a project, turn off a tool, ban a coldkey)
- [ ] `docs/scoring.md` and `docs/incentives.md`: a plain summary first, then formulas, anti-gaming rules and code links
- [ ] Offline simulator: replays synthetic miners (honest, consistent runner-up, frequent winner, blatant copier, near-copier, same-round duplicator across coldkeys, stale resubmitter, spammer, claim inflater, colluding pair) through the real scoring and moving-average code
- [ ] End-to-end test in CI: docker-compose with local chain, coordinator, 2 validators and 3 scripted miners

Exit criteria:

- A timelock commitment is written, auto-revealed and read back on the local chain
- The e2e test runs 20 consecutive rounds on the PDF toolkit and the example tool, with parallel merges, carry-over, a resubmission and a conflict, and validators set matching weights
- The simulator shows that copiers, duplicators, spammers and claim inflaters together earn under 5% of emission, near-copiers earn less than the miners they copy, stale resubmitters decay once their criteria merge, colluding pairs earn no more than one honest miner of equal skill, and a consistent runner-up keeps a score close to its submission quality

## Phase 4: Testnet and private round

**Goal:** real external miners produce merged code under real conditions.

Deliverables:

- [ ] Subnet registered on testnet, hyperparameters set as in `PLAN.md` section 3
- [ ] Watchtower auto-update with signed digests
- [ ] Public ledger page, per-round results page and spec state page
- [ ] Miner and validator guides, plus `llms.txt` for coding-agent miners
- [ ] The PDF toolkit spec opened to miners
- [ ] Issue tracker with automated severity triage, open to miners and testers
- [ ] 5 to 10 invited miners and 2 external validators
- [ ] Red-team exercise: invite miners to attack scope rules, sandbox and scoring for bounties

Exit criteria:

- 100 or more contributions merged from external miners
- Validator scores for the same submission are within 10% of the median for at least 90% of submissions
- Validators pick the same winner per project in at least 95% of rounds
- No unresolved critical or high findings from the red-team exercise
- Median time from round close to merge under 15 minutes

## Phase 5: User services and public launch

**Goal:** real users on a live product, with the subnet on mainnet.

Deliverables:

- [ ] Accounts with passkeys and 1 GB cloud storage, replacing the test double behind `user.current` and `cloud.*`
- [ ] Hosting that scales to zero, per `PLAN.md` section 13
- [ ] Staged rollouts with feature flags and automatic rollback
- [ ] Privacy-respecting analytics feeding `telemetry.event`
- [ ] Mainnet subnet registration, identity and owner multisig
- [ ] Public free tier
- [ ] Landing pages for search traffic
- [ ] Trademark search done, original names chosen, terms of service and privacy policy published

Exit criteria:

- 10,000 monthly active users
- 1,000 or more contributions merged on mainnet
- Lighthouse performance and accessibility scores of 90 or more on every tool page
- No security incident affecting user data

## Phase 6: Paid plan

**Goal:** a suite worth paying for, and the first buyback.

Deliverables:

- [ ] Payments through a merchant of record, the Suite plan and one-click cancellation, replacing the test double behind `entitlements.check`
- [ ] Cross-tool file handoff in the shell, so a file saved by one tool opens in another
- [ ] Spec projects opened to miners: photo editor, vector illustration, graphic design with templates, whiteboard and diagrams, document editor
- [ ] Project emission shares adjusted by usage and revenue
- [ ] Continuous post-merge security audit filing security bugs automatically
- [ ] Monthly public accounts and the first `add_stake_burn` buyback

Exit criteria:

- 500 paying subscribers
- Monthly revenue covers infrastructure costs
- First buyback executed and published

## Phase 7: Media

**Goal:** platform support for heavy media tools: server services, rendering and GPU validation.

Deliverables:

- [ ] Server tool services written in Rust, running in gVisor or Firecracker containers, with an external security audit of the container sandbox
- [ ] GPU render workers that start per job, with render allowance and top-ups through `render.submit`
- [ ] VMAF and SSIM correctness gates; GPU validator requirement announced a month ahead
- [ ] Spec projects opened to miners: audio editor, screen recorder, video editor, motion graphics

Exit criteria:

- Render cost per paid user stays below 30% of plan revenue
- 1080p export within 2 times real time on the reference worker

## Phase 8: Expansion

Deliverables, in order of user demand:

- [ ] Spec projects opened to miners: spreadsheets, presentations, notes
- [ ] Spec projects opened to miners: invoicing, forms, scheduling, CRM, website builder
- [ ] User feature requests and votes adjusting spec ranks through a published formula
- [ ] Tauri desktop wrapper

## Next two weeks

1. Scaffold the `suite` monorepo with CI.
2. Write the `tool.yaml` and `projects.yaml` schemas with fixtures.
3. Write the `tool-sdk` v1 interface and its test double.
4. Build the shell's sandboxed iframe host with the CSP and capability enforcement.
5. Draft `structure.yaml` v1 and start the structure checker.
