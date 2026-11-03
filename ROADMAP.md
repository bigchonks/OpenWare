# Roadmap

This roadmap delivers [PLAN.md](PLAN.md) in phases. A phase ends when its exit criteria are met, not on a date. Durations are estimates for an owner team of 2 to 3 engineers.

| Phase | Name | Estimate | Outcome |
|---|---|---|---|
| 0 | Specification and simulation | 4 weeks | Formats frozen, scoring simulated offline |
| 1 | Local loop | 6 weeks | Full multi-project round loop on a local chain |
| 2 | Testnet and private round | 6 weeks | External miners merge real code on testnet |
| 3 | Mainnet and free launch | 8 weeks | Subnet live, free utilities public |
| 4 | Creative core and paid plan | 12 weeks | Paying users, first buyback |
| 5 | Media | 16 weeks | Server rendering, GPU validators |
| 6 | Business tools and expansion | Ongoing | User-driven spec, desktop app |

## Phase 0: Specification and simulation

**Goal:** lock every interface miners and validators depend on before writing services.

Deliverables:

- [ ] The decisions in `PLAN.md` section 17 recorded in `docs/decisions/` as short decision records
- [ ] JSON Schemas for `projects.yaml`, the product spec, `scoring.yaml`, contribution manifests, `tool.yaml`, benchmark files, score reports and ledger entries, in `shared/schemas/`
- [ ] Product spec v1: every planned project for Phases 2 to 4, with emission shares, ranked features and Given, When, Then criteria
- [ ] Commitment plaintext format and the AES-GCM blob format, with test vectors
- [ ] Scoring rubric v0, published as `docs/scoring.md`
- [ ] Incentive mechanism document `docs/incentives.md`: a plain summary first, then formulas, anti-gaming rules and code links
- [ ] Offline simulator: replays synthetic miners (honest, consistent runner-up, frequent winner, blatant copier, near-copier, same-round duplicator across coldkeys, stale resubmitter, spammer, claim inflater, colluding pair) through the scoring and moving-average code and reports the weight distribution
- [ ] `suite` monorepo skeleton: pnpm, Turborepo, Vite, Solid, Biome, Vitest, a Cargo workspace for WebAssembly crates, Playwright, `dependency-cruiser` rules, CI
- [ ] Theme tokens in `packages/tool-sdk` that match the shell
- [ ] `structure.yaml` v1, the structure checker (ts-morph), generated `dependency-cruiser` rules, knip, and `docs/structure.md`
- [ ] Scaffolding commands: `suite new feature`, `suite new logic`, `suite new component`
- [ ] `tool-sdk` v1 interface spec (files, cloud storage, user, entitlements, UI, telemetry) with a test double
- [ ] Approved package catalog, local registry mirror, Cargo workspace dependencies with vendored crates and `cargo-deny`, per-project `allowed_packages` and `bundle_budget_kb`, Renovate configuration
- [ ] Spike: drand timelock commitment round trip on a local subtensor (`docker-compose.localnet.yml`)
- [ ] Spike: similarity detection. Tune normalisation and winnowing on pairs of independent agent-written solutions against copied and lightly edited ones, and confirm that independent solutions to the same criterion score below 0.5
- [ ] Spike: browser agent reproducibility. Run the pinned agent 20 times on 30 criteria against good and deliberately broken builds, and measure verdict agreement and time per criterion

Exit criteria:

- Simulator shows that copiers, duplicators, spammers and claim inflaters together earn under 5% of emission, near-copiers earn less than the miners they copy, stale resubmitters decay once their criteria merge, colluding pairs earn no more than one honest miner of equal skill, and a consistent runner-up keeps a score close to its submission quality
- Browser agent verdicts agree with a human on at least 95% of criterion runs, with a median under 60 seconds per criterion
- Timelock commitment written, auto-revealed and read back on the local chain
- All schemas pass validation tests with valid and invalid fixtures
- The structure checker rejects every case in a corpus of at least 30 deliberately misplaced changes (helpers in the wrong file, cross-feature imports, impure logic, single-use `shared/` exports, suppression comments), and accepts the example tool

## Phase 1: Local loop

**Goal:** one complete round cycle, from submission through merge to weights, on a local chain.

Deliverables:

- [ ] `coordinator`: shared round clock with automatic `R` extension, per-project merge queues, btauth-signed upload, blob store, spec state, ledger, merge queue (FastAPI, Postgres, S3-compatible store, alembic)
- [ ] `indexer`: commitments, reveals, registrations, `AlphaBurned` events
- [ ] `harness`: gates, Docker isolation with no network, Playwright, Hyperfine, statistics, the pinned browser agent behind a budgeted model proxy
- [ ] `validator`: full evaluation of screened submissions, claim verification, score reports, ledger verification, per-project moving-average scores, `SetWeights`
- [ ] `miner` CLI: `spec` (open criteria and their value per project), `check` (runs gates, tests and the browser agent locally), `submit` (seal every project's submission into one commitment, upload, commit), `status` (scores, round results and carry-over)
- [ ] Screener mode for the owner
- [ ] Error taxonomy (`MINER_*`, `VALIDATOR_*`) with retry handling
- [ ] Similarity scoring with the score threshold and configurable window, with penalty entries in the ledger
- [ ] Owner dashboard v0: merges ranked by risk and impact, round results, rollout health
- [ ] Emergency controls: revert a merge, pause a project, turn off a tool, ban a coldkey
- [ ] Shell app: iframe tool host, bridge v0 (`files.open`, `files.save`, `ui.theme`), CSP
- [ ] Example tool: a minimal template that passes every structure gate, used by the scaffolding commands and the checker tests (not a product)
- [ ] Reimplementation check: an index of every exported function, with function-level clone matching
- [ ] Architecture ratchet with metrics on `main` and a baseline file for rule changes
- [ ] API Extractor reports for every platform package, with the scope gate rejecting any change to `packages/`
- [ ] End-to-end test in CI: docker-compose with local chain, coordinator, 2 validators and 3 scripted miners

Exit criteria:

- The e2e test runs 20 consecutive rounds across 2 projects, with parallel merges, carry-over, a resubmission and a conflict, and validators set matching weights
- Patch-size, timeout and disk limits tested with oversized and hanging submissions
- A malicious test tool cannot read shell storage, other tools or the network (Playwright security tests)

## Phase 2: Testnet and private round

**Goal:** real external miners produce merged code under real conditions.

Deliverables:

- [ ] Subnet registered on testnet, hyperparameters set as in `PLAN.md` section 3
- [ ] Watchtower auto-update with signed digests
- [ ] Public ledger page, per-round results page and spec state page
- [ ] Miner and validator guides, plus `llms.txt` for coding-agent miners
- [ ] Spec items for the PDF toolkit, image compressor and file converter opened to miners
- [ ] Issue tracker with severity triage open to miners and testers
- [ ] 5 to 10 invited miners and 2 external validators
- [ ] Red-team exercise: invite miners to attack scope rules, sandbox and scoring for bounties

Exit criteria:

- 100 or more contributions merged from external miners
- Validator scores for the same submission are within 10% of the median for at least 90% of submissions
- Validators pick the same winner per project in at least 95% of rounds
- No unresolved critical or high findings from the red-team exercise
- Median time from round close to merge under 15 minutes

## Phase 3: Mainnet and free launch

**Goal:** a live subnet and a public product that attracts users through search traffic.

Deliverables:

- [ ] Mainnet subnet registration, identity and owner multisig
- [ ] Public free tier with the first miner-built projects: PDF toolkit, image compressor, file converter, QR codes, colour tools
- [ ] One landing page per common conversion and PDF action, for search traffic
- [ ] Accounts with passkeys, 1 GB cloud storage, and the `user.current` and `cloud.*` bridge calls
- [ ] Staged rollouts with feature flags and automatic rollback
- [ ] Privacy-respecting analytics feeding `telemetry.event`
- [ ] Trademark search done, original names chosen, terms of service and privacy policy published

Exit criteria:

- 10,000 monthly active users
- 1,000 or more contributions merged on mainnet
- Lighthouse performance and accessibility scores of 90 or more on every tool page
- No security incident affecting user data

## Phase 4: Creative core and paid plan

**Goal:** a suite worth paying for, and the first buyback.

Deliverables:

- [ ] Spec projects opened to miners: photo editor, vector illustration, graphic design with templates, whiteboard and diagrams, document editor
- [ ] Cross-tool file handoff in the shell, so a file saved by one tool opens in another
- [ ] Payments through a merchant of record, the Suite plan, one-click cancellation, and the `entitlements.check` bridge call
- [ ] Project emission shares adjusted by usage and revenue
- [ ] Monthly public accounts and the first `add_stake_burn` buyback
- [ ] Continuous post-merge security audit filing security bugs automatically

Exit criteria:

- 500 paying subscribers
- Monthly revenue covers infrastructure costs
- First buyback executed and published

## Phase 5: Media

**Goal:** platform support for heavy media tools: server rendering and GPU validation.

Deliverables:

- [ ] Server tool services written in Rust, running in gVisor or Firecracker containers, with an external security audit of the container sandbox
- [ ] GPU render workers, render allowance and top-ups
- [ ] Spec projects opened to miners: audio editor, screen recorder, video editor, motion graphics
- [ ] VMAF and SSIM correctness gates; GPU validator requirement announced a month ahead

Exit criteria:

- Render cost per paid user stays below 30% of plan revenue
- 1080p export within 2 times real time on the reference worker

## Phase 6: Business tools and expansion

Deliverables, in order of user demand:

- [ ] Spec projects opened to miners: spreadsheets, presentations, notes
- [ ] Spec projects opened to miners: invoicing, forms, scheduling, CRM, website builder
- [ ] User feature requests and votes adjusting spec ranks through a published formula
- [ ] Tauri desktop wrapper

## Next two weeks

1. Write the product spec, contribution manifest, `tool.yaml` and commitment schemas with fixtures.
2. Draft product spec v1 for the PDF toolkit, image compressor and file converter.
3. Run the timelock commitment spike on a local subtensor, and start the browser agent spike.
4. Scaffold both repositories with CI.
5. Draft `docs/scoring.md` and `docs/incentives.md`, and start the offline simulator.
