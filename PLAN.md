# Openware Subnet: Technical Plan

This is the technical plan for the subnet and its platform. The owner builds the platform that hosts the software, the integration tooling miners use (accounts, storage, billing, the bridge) and the incentive system. Miners build all of the software. The plan covers the chain mechanics, the product spec, the miner and validator loop, the platform, and the decisions made so far. The delivery schedule lives in [ROADMAP.md](ROADMAP.md).

Chain facts come from the local `subtensor` checkout (spec version 487, `bittensor` SDK 11.x). Read live values from the chain before launch, because mainnet storage can differ from runtime defaults.

## Contents

1. [System overview](#1-system-overview)
2. [Repository](#2-repository)
3. [Chain configuration](#3-chain-configuration)
4. [Product spec](#4-product-spec)
5. [Rounds and commit-reveal](#5-rounds-and-commit-reveal)
6. [Evaluation pipeline](#6-evaluation-pipeline)
7. [Scoring](#7-scoring)
8. [Merging](#8-merging)
9. [Weights and rewards](#9-weights-and-rewards)
10. [Platform](#10-platform)
11. [Code structure](#11-code-structure)
12. [Security model](#12-security-model)
13. [Infrastructure costs and buybacks](#13-infrastructure-costs-and-buybacks)
14. [Legal and licensing](#14-legal-and-licensing)
15. [Competitive landscape](#15-competitive-landscape)
16. [Risks](#16-risks)
17. [Decisions](#17-decisions)

## 1. System overview

```
                         ┌──────────────── Bittensor chain ───────────────┐
                         │ commitments (timelocked)   weights (CR v4)      │
                         └──────▲───────────────────────▲──────────▲───────┘
                                │ seal hash + key        │ set       │ read
  ┌────────┐  signed upload  ┌──┴──────────────┐ pull   ┌┴─────────┐ │
  │ Miner  ├────────────────►│ Coordinator API │◄──────►│Validators├─┘
  │  CLI   │  (encrypted)    │ round scheduler │ signed │ harness  │
  └────────┘                 │ submission store│ scores │ sandbox  │
                             │ ledger          │        └──────────┘
                             │ merge queue     │
                             └──────┬──────────┘
                                    │ merge winner, run full suite
                             ┌──────▼──────────┐  deploy   ┌──────────────┐
                             │ Monorepo        ├──────────►│ Live service │
                             │ (public)        │  staged   │ shell + tools│
                             └─────────────────┘           └──────────────┘
```

The coordinator is centrally operated by the owner, as in Ridges. Its job is limited to scheduling rounds, holding encrypted blobs, tracking spec state and applying merges. Validators recompute everything that affects rewards, and the chain timelock prevents the coordinator from reading submissions before a round closes. The coordinator publishes every decision to a public, signed ledger.

## 2. Repository

One public monorepo holds the product, the platform and the incentive infrastructure. Changes that span the SDK, the schemas and the harness land in one commit, and the harness reads `product/` directly.

```
product/spec/          features in priority groups, their dependencies and acceptance criteria, one file per project
product/projects.yaml  projects, their paths, capabilities and packages
product/scoring.yaml   owner-tunable scoring settings: value rates, miner score, similarity
product/rounds.yaml    round length, carry-over, upload limits and evaluation deadlines
apps/shell/            owner-maintained: routing, auth UI, file browser, billing UI
apps/subnet-site/      the subnet site: ledger, rounds, spec state, scores, guides, and the owner page
packages/tool-sdk/     owner-built: bridge client, theme tokens and test double
packages/typesetting/  owner-built: fonts, spelling and hyphenation for document apps
packages/structure/    owner-built: structure checker and scaffolding commands
services/              platform Workers, accounts, storage, billing, render workers; the release service (owner-maintained)
tools/<tool-id>/       one directory per tool, with a fixed layout (section 11); the only paths miners change
subnet/                incentive infrastructure, Python 3.12, uv workspace
  coordinator/         FastAPI service: round clock, upload, spec state, ledger, per-project merge queues (Postgres, S3)
  validator/           evaluation loop, score reports, weight setting
  miner/               CLI: read spec state, run local checks, seal, commit, upload
  harness/             gates and benchmark runner (Docker, Hyperfine, Playwright)
  indexer/             chain watcher for commitments, reveals and registrations
  shared/              spec, manifest, sealing and ledger formats, consensus and miner score code
  chain/               chain calls, signing keys, btauth requests, local chain setup
  simulator/           synthetic miners replayed through the real scoring code
  releaser/            builds each merge and publishes changed tools to staging through the release service
  updater/             signs image releases (owner) and keeps validators on the newest signed image
  deploy/              Docker Compose deployments for the owner's services and for validators
  e2e/                 docker-compose stacks and the end-to-end tests on a local chain
docs/                  guides for miners, validators and operations, incentive mechanism, spec format, decisions
llms.txt               the repository explained for coding agents working for miners
pnpm-workspace.yaml    owner-pinned catalog of every npm package and version
Cargo.toml             owner-pinned workspace dependencies for every Rust crate
vendor/                vendored Rust crates, so builds run offline
structure.yaml         every allowed file role, naming rule, import rule and complexity limit
```

Merged miner code and the code that scores miners share one repository, so two independent checks keep them apart: the scope gate only accepts changes under `tools/<project>/**`, and the merge step refuses any merge that touches a file outside `tools/**`.

The layout and its enforcement are described in [section 11](#11-code-structure). The stack is strict TypeScript with Solid for UI, Rust compiled to WebAssembly for heavy processing in the browser, and Rust for server services (Phase 8), with front ends built by Vite. TypeScript uses Biome for lint and format and Vitest for unit tests; Rust uses rustfmt, Clippy and `cargo test`; browser tests use Playwright with axe-core.

## 3. Chain configuration

| Setting | Value | Notes |
|---|---|---|
| Consensus | Yuma3 | Default for new subnets |
| Mechanisms | 1 | The cap is 2, and Yuma requires `max_uids x mechanism_count <= 256`. Keep the full 256 UIDs; security fixes are a bug type, not a separate mechanism |
| `tempo` | 360 blocks (about 72 minutes) | The minimum |
| Weight commit-reveal | On, timelocked (CR v4), reveal period 1 tempo | Validators use the SDK `SetWeights` intent, which handles sealing |
| `immunity_period` | 28,800 blocks (about 4 days) | Gives new miners time to land a first winning contribution before they can be pruned |
| Registration | Burned registration | PoW registration is not needed |
| `weights_version` | Bumped with every scoring code change | Forces validators onto the current scoring code; tuning `product/scoring.yaml` needs no bump |
| Emission vector | Default 18 / 41 / 41 (owner / validator / miner) | Revisit only if validator costs prove high |
| Owner hotkey | Never receives miner weight | See [section 9](#9-weights-and-rewards) |
| Owner keys | Proxy and multisig per `docs/guides/proxies.mdx` | The owner coldkey also holds buyback funds |

The owner-set values live in `product/chain.yaml`; `openware-subnet setup` applies them and `openware-subnet status` reports drift. Owner hyperparameter changes are rate limited (once per 2 tempos per parameter) and blocked in the last 10 blocks of each tempo, so changes need scheduling.

## 4. Product spec

The owner keeps a product spec under `product/`, with features in priority groups. Miners decide what to work on: a spec feature, a bug fix, a performance gain or a maintenance change. Validators measure what each contribution adds and turn it into value using the published rules below. A contribution claims nothing.

### Projects

A project is a unit of Openware with its own spec file, its own paths in the repository, its own emission share and its own winner each round. Most projects are tools, such as a PDF toolkit or a photo editor. Projects own disjoint paths, so their winners merge in parallel without conflicts.

```yaml
# product/projects.yaml
projects:
  - id: pdf-toolkit
    paths: [tools/pdf-toolkit/**]
    emission_share: 1.0
    allowed_capabilities: [files.open, files.save, storage.scratch, ui.theme, ui.toast, ui.dialog, telemetry.event]
    allowed_packages: [pdf-lib, fflate]
```

The owner sets emission shares from roadmap priority and, from Phase 10, usage and revenue. Shares sum to 1.

### Spec format

```yaml
# product/spec/pdf-toolkit.yaml
project: pdf-toolkit
interface:
  - The PDF toolkit is one editor for one document at a time. The user opens a PDF once, and every feature works on that open document.
  - A toolbar across the top, the document's pages as a grid of tiles below it, and a side panel with the document's details.
features:
  - id: pdf.merge
    priority: 1                # priority group, 1 is the most important; groups hold any number
    depends_on: [pdf.workspace]  # counts only once these are complete, on main or in the same submission
    summary: Add the pages of more PDFs to the open document
    criteria:
      - id: pdf.merge.add
        given: alpha.pdf is open
        when: the user adds beta.pdf and gamma.pdf and saves the PDF
        then: the saved PDF has alpha.pdf's pages, then beta.pdf's, then gamma.pdf's
      - id: pdf.merge.bookmarks
        given: alpha.pdf is open, beta.pdf is added, and both contain bookmarks
        when: the user saves the PDF
        then: the saved PDF keeps every bookmark, grouped by file
perf_targets:
  - benchmark: tools/pdf-toolkit/bench/merge.yaml
    usage_weight: 0.3
```

The interface describes how the tool fits together as one piece of software: its layout and the rules every feature follows, so features build into one application instead of standing apart as separate panels. Criteria use Given, When, Then so that a test can check them. Each criterion has one observable outcome, and the owner writes one validation test for it ([docs/validation.md](docs/validation.md)).

### Value rules

Every owner-tunable scoring setting lives in one file. Changes apply from the next round, and each ledger entry records the commit of the settings it was scored with.

```yaml
# product/scoring.yaml
value:
  feature_base: 100          # feature_weight = feature_base / priority
  bug_severity: {critical: 30, high: 15, medium: 5, low: 2}
  perf_rate: 40
  maintenance_per_line: 0.05
  maintenance_per_baseline_fix: 1
  maintenance_cap: 10
score:
  half_value: 20             # value that maps to a submission score of 0.5
  winner_boost: 0.5          # extra input for the merged winner of a project round
  half_life_hours: 24        # how fast miner scores follow new results
similarity:
  window_hours: 24           # how far back submissions are compared
  min_score: 0.5             # only submissions scoring at least this are checked or compared against
  reduce_from: 0.5          # above this, value falls in proportion to similarity, to 0 at 1.0
```

| Contribution | Value |
|---|---|
| Feature completed | `feature_weight`, where `feature_weight = feature_base / priority` unless the spec sets `weight` explicitly. A feature counts once every one of its criteria is met, by the submission or by earlier merges, and every feature it depends on is complete; meeting only some of them is worth nothing ([D43](docs/decisions/0043-features-count-when-complete.md), [D47](docs/decisions/0047-priority-groups-and-dependencies.md)) |
| Bug fixed | Severity points: critical 30, high 15, medium 5, low 2 |
| Performance gain | `40 x log2(speedup) x usage_weight` |
| Maintenance | `0.05` per duplicated line removed (jscpd), `1` per structure baseline entry cleared, capped at 10 per contribution |

Priority groups let several features matter equally: every priority 1 feature is worth 100, priority 2 is worth 50 and priority 3 about 33. Dependencies keep work in order, so a feature that goes in a menu is built after the menu.

### Spec state

A criterion is open until a merged contribution meets it, and a feature is open until all its criteria are met. Until then, every valid submission that completes the feature counts toward the miner's score (see [Submission score](#submission-score)). Once complete, it is worth nothing to later submissions, and the tests merged with it join the regression openware, so a later change that breaks it fails the full-openware gate. The state is derived from the ledger and published with the spec.

### Spec changes and proposals

- The owner can edit the spec at any time. Changes apply from the next round.
- Anyone can propose a feature as a pull request to `product/spec/`. If the owner accepts it, the proposer's coldkey earns 10% of the feature's value when it is completed, on top of the implementer's reward.

### Bugs

- The owner lists bugs in `product/spec/<project>.yaml`, next to features: each names its feature and severity, with Given, When and Then for the correct behaviour ([D32](docs/decisions/0032-bugs-in-the-spec.md)). A bug is open until a merged submission fixes it.
- The owner writes one validation test per bug. A fix counts when that test fails on main and passes with the fix.
- Nobody is penalised for causing a bug. Bugs are expected in a code base that changes this fast, and fixing them is paid work.

## 5. Rounds and commit-reveal

### Rounds

- A round is a submission window of length `R`, set by the owner in `product/rounds.yaml`, closing at a drand round. `R` is arbitrary: 10 minutes or several hours both work. It only controls how often winners merge.
- All projects share one round clock. Each `set_commitment` call replaces the hotkey's whole record, so a sealed submission for one project would be lost if the miner committed for another project before it revealed. With one shared close, a single commitment per round covers every project a miner submits to.
- Miners work continuously and submit whenever ready. A submission joins the round that is open when it is committed. Each hotkey can submit once per project per round.
- The base commit can be any of the last 50 commits on `main`. Validators rebase each submission onto current `main` before evaluating it.
- All testing and merging of a round is done, however long it takes. The next round opens when about half an hour of it is left ([D93](docs/decisions/0093-rounds-follow-testing.md)).
- **One winner per project per round:** the submission with the highest score in each project. Ties go to the earliest commitment block. With 10 projects, a round can merge up to 10 contributions.
- **Carry-over:** a valid submission that does not win stays eligible to merge for the next 6 rounds. It is rebased and re-checked automatically, with no new commitment, and each round it competes in counts toward the miner's score. It is dropped if it conflicts or fails a gate. A new submission by the same miner to the project replaces it. After 6 rounds, the miner resubmits it if it is still good.
- A project with no valid submission in a round merges nothing that round.

Rounds decide which code ships. Payment follows each miner's moving-average score (see [section 9](#9-weights-and-rewards)), so a miner who keeps submitting good work stays well paid while waiting to win.

### Sealing a submission

The commitments pallet allows one live record per hotkey per subnet, at no fee. Space is charged by ciphertext length against a budget of 3,100 bytes per hotkey per tempo. A `TimelockEncrypted` field (up to 1,024 bytes) is decrypted by the chain on its own at the target drand round.

1. For each project, the miner builds a patch and a manifest (below), bundles them, and generates a random 32-byte key `K`.
2. The miner encrypts the bundle with AES-256-GCM under `K` and uploads the ciphertext to the coordinator in a btauth-signed request. The coordinator stores it and returns `blob_sha256`.
3. The miner calls `set_commitment` once per round with a `TimelockEncrypted` field whose plaintext lists `{project, blob_sha256, bundle_sha256, K}` for each submission, sealed to the drand round at which the current round closes.
4. When the round closes, the chain decrypts the commitment. Validators and the coordinator read `K` from `RevealedCommitments` or the `CommitmentRevealed` event and decrypt the bundle.

```yaml
# manifest, inside the sealed bundle
project: pdf-toolkit
base_commit: 9f2c1e7
score: 0.8333
```

The manifest names the project, the main commit the change was written on and the score its miner's own check gave. The score decides when it is tested; validators measure what the change adds ([section 6](#6-evaluation-pipeline)).

### Properties

- Nobody can read a submission before its round closes, including the owner.
- A miner cannot hold back a weak submission, because the chain reveals it on its own.
- The signed upload covers `bundle_sha256`. This closes a gap in the Ridges upload flow, where the signed hash was never compared with the uploaded bytes.
- Each entry is about 100 bytes. Timelock encryption adds 244 bytes, so one 1,024-byte field covers submissions to about 7 projects, and a commitment uses up to 3 fields. The formats are in [docs/formats.md](docs/formats.md). The budget of 3,100 bytes per tempo (72 minutes) allows several commitments per tempo. With very short rounds and many projects, `R` has a floor set by this budget; raising `MaxSpace` needs root.
- Each new commitment overwrites the previous record, so the indexer reads history from block events, not storage.
- The chain decrypts at most 32 commitments per block. With 256 UIDs, a full round of reveals clears within about 8 blocks (96 seconds), which adds to the round's evaluation time.

### Spam control

An upload costs nothing ([D79](docs/decisions/0079-free-uploads-within-limits.md)). Only a miner's newest submission to a project counts, only those that can win are tested, a miner who keeps claiming too much is blacklisted by the anti-cheat, a miner submits to up to three projects a round, and a project takes 30 miners a round (`uploads` in `product/rounds.yaml`). Coldkey bans apply, not hotkey bans, because miners rotate hotkeys.

## 6. Evaluation pipeline

```
reveal ─► screener (owner) ─► validators (every permit holder) ─► score reports ─► merge queue
```

**Screener (owner-run, seconds):** rebases the patch and checks that it stays in its project. It records failures in the ledger with a reason code.

**Full evaluation:** in each project, validators test the submissions from the highest claimed score down and stop when nothing left can win ([D91](docs/decisions/0091-tested-by-claim.md)). Validator compute grows with the number of projects, not of miners. The miner's own unit tests decide nothing, so only the miner's check runs them.

**Measuring what a change adds:** the validation tests decide it, whatever the submission claims ([D58](docs/decisions/0058-public-subnet-validates-with-code.md)).

| Adds | Counts when |
|---|---|
| Feature | The owner's validation tests of all its criteria pass on the candidate, not all of them passed on main, and every feature it depends on is complete |
| Bug fix | The bug's validation test fails on main and passes on the candidate |
| Performance | The benchmark protocol in [section 7](#7-scoring) shows a significant speedup on a benchmark the spec lists as a performance target |
| Maintenance | The metrics show duplicated lines removed or structure baseline entries cleared |

**Validation tests:** the owner writes one test per criterion and one per bug, titled with its id. A test runs in Node against the tool's headless session: it opens files, runs the commands the spec lists and checks the state and the saved file. No browser runs, nothing is clicked and no model takes part, so every validator gets the same outcome. Validators run the tests on main and on the candidate, each in its own sandbox container ([docs/validation.md](docs/validation.md)).

**Winner check:** the interface is checked once per round and project, on the owner's server, before the round's best submission merges ([section 8](#8-merging)).

**Score reports:** each validator posts a signed report per evaluated submission (every validation test's outcome on main and on the candidate, the features completed and bugs fixed, quality factor, value) to the coordinator. Errors are classified as `MINER_*` or `VALIDATOR_*`, so infrastructure faults can be retried without penalising miners.

**Sandbox:** follow the Ridges model. Every stage runs in a fresh container, the owner's validation tests in one of their own after the build, and egress is denied: no container has a network.

**Validator hardware (initial):** 16 vCPU, 64 GB RAM, 1 TB NVMe, no GPU. No model and no API key. A GPU requirement arrives when media projects open to miners in Phase 11 and is announced to validators before it applies.

**Auto-update:** each validator runs an updater beside the validator. It installs only image digests signed by the subnet owner hotkey recorded on the chain, never older than the one it runs ([D33](docs/decisions/0033-signed-image-updates.md)). Bumping `weights_version` forces the update.

## 7. Scoring

### Gates (fail any gate and the score is zero)

| Gate | Check |
|---|---|
| Applies cleanly | Rebases onto current `main` without conflicts |
| Scope | Changes stay inside the project's tool directory ([section 11](#11-code-structure)); protected files never change |
| Structure | The structure checker, import rules, knip, the reimplementation check and the ratchet all pass ([section 11](#11-code-structure)) |
| Build and static checks | Typecheck, Biome, rustfmt and Clippy |
| Dependencies | No change to any `package.json` or `Cargo.toml`, either lockfile, `pnpm-workspace.yaml` or `vendor/`; imports only from the project's `allowed_packages` |
| Security scan | No network calls outside the bridge, no `eval`, no dynamic script loading, CSP-safe |
| Validation tests | Every validation test that passes on main still passes, so criteria already met stay met |
| Correctness | Byte-identical output for documents and data; SSIM or VMAF thresholds for media |
| No regressions | No benchmark in the touched tools more than 5% slower, and no output more than 5% larger |

### Value

```
value = similarity_multiplier x quality x Σ value of what the change adds
```

`similarity_multiplier` is defined below. `quality` runs from 0.5 to 1.0. It is measured from the change alone: 1 less the share of the functions the change adds or modifies whose cognitive complexity is over a published limit. Duplication is not part of it, because the ratchet gate already refuses any increase.

### Copies and similar work

Similarity `s` is the share of a submission's added source lines whose fingerprints match another submission. Test files and stylesheets are left out, because their shape is mostly shared boilerplate. Lines are normalised first (whitespace, formatting and identifier names removed), then fingerprinted by winnowing, the method used by MOSS.

Checks stay cheap because both sides are filtered by score:

- A submission is checked only if its score before this step is at least `similarity.min_score`. Low-scoring work is not worth checking.
- It is compared only with submissions from other coldkeys that scored at least `min_score` and were revealed within `similarity.window_hours` (default 24) before its commitment block, plus any still in carry-over. Low-scoring work is not worth copying.
- The highest match counts. Code already on `main` and the coldkey's own earlier submissions are not compared.

The window is short because the code base moves fast, and day-old submissions rarely still rebase cleanly. A miner whose work is still good resubmits it, which puts it back in the comparison set.

```
similarity_multiplier = 1                                   if s < reduce_from (0.5)
                      = (1 - s) / (1 - reduce_from)         otherwise
```

Value falls in proportion to similarity: a submission with half its source matching scores at full value, one matching 75% keeps half its value, and an exact copy is worth nothing. No submission is set to 0 or penalised for similarity alone.

Submissions in the same round are sealed until the round closes, so miners who reach the same solution in one round are all its original authors and are not compared with each other. Only a later submission that matches earlier high-scoring work is reduced.

### Performance protocol

```
speedup = median(current) / median(candidate)     # alternating runs on one machine
counted only if speedup >= 1.05 and the Mann-Whitney p-value <= 0.01
```

Every command of a tool is compared this way in the validation and speed tests, by the processor time it takes, and counts from 1.25 times faster ([D78](docs/decisions/0078-speed-of-commands.md)). The rest of this section is about benchmarks, which a tool may have besides.

Use 5 warm-up runs and 30 measured runs, with inputs drawn from a hidden, rotating set. Rust benchmarks count fuel instead, the WebAssembly instructions a run takes, which is the same on every machine: one run per side, and `speedup = fuel(current) / fuel(candidate)`.

### Submission score

Value has no upper limit, so it is mapped onto 0 to 1:

```
submission_score = value / (value + half_value)
```

With `half_value` at 20, a contribution worth 20 scores 0.5, one worth 60 scores 0.75, and one worth 180 scores 0.9. The highest score in each project is that round's winner.

- **Resubmitting is expected:** a good submission that keeps losing still scores well every round it competes, so the miner's average stays high.
- **Closed criteria:** once a criterion merges, its test passes on main, so it is worth nothing to later submissions. A submission that loses to a merge covering the same work drops in score until the miner moves on to open work. This is what stops miners from resubmitting the same work forever.
- **Fixed budgets:** each project's emission share is fixed, so more good miners in a project split the same budget (section 9).

### Agreeing on scores and winners

For every evaluated submission, the coordinator takes the stake-weighted median value across validator reports and publishes it to the ledger with every report attached. The highest median in each project is that project's winner. Validators verify ledger entries against their own reports before using them for weights (section 9).

The constants in this section are starting values, to be tuned during the private test round. They live in `product/scoring.yaml`, so tuning needs no code release. Changes to the scoring code itself bump `weights_version`.

## 8. Merging

1. Each project's merge queue takes that project's round winner, rebased onto current `main`. Projects own disjoint paths, so their queues run in parallel.
2. It runs every gate, the validation tests and all benchmarks on the merged result. If any fail, the project's next-highest submission is tried.
3. It runs the winner check: the built winner is served in the sandbox, and each control and shortcut the spec lists for a command the build implements is used in Chromium, Firefox and WebKit, with the accessibility spec. Only what the change can have broken is used, and the whole interface once a day before production ([D92](docs/decisions/0092-winners-checked-by-change.md)). Main's run of what fails says what is new. A winner with a new issue is not merged and loses a penalty by the severity of its worst issue: high for a security issue, medium for something that does not work, low for a new accessibility violation. The next-highest submission is tried. A check that cannot run merges nothing that round and penalises nobody ([D50](docs/decisions/0050-validation-runs-code.md), [D58](docs/decisions/0058-public-subnet-validates-with-code.md)).
4. The merge step checks again that every changed file is under `tools/**`, independently of the scope gate. If that and every other gate pass, the winner merges automatically. No step waits for a person.
5. On merge, the spec state marks the met criteria and closed bugs as done, and the winner's ledger entry is flagged `merged`. The winner boost goes to the submission that actually merges, so a winner that fails the merge checks gets none.
6. Every merge deploys to staging straight away: the changed tool is built from source in the offline sandbox image, published to content-addressed storage, and the staging release manifest points to the new build. Production is promoted from staging on an owner-set schedule, such as once a day, by copying the staging manifest. Rollback restores an earlier manifest, automatically on error-rate alerts.

### Owner oversight (never blocking)

- **Owner page on the subnet site:** every merge, ranked by risk and impact. Risk signals include capability changes, diff size, changes to frequently used code, the audit's security findings, validation tests that passed only on a second run and disagreement between validators. Impact is the merged score and the project's emission share. The page also shows per-project scores, round results, each environment's release with promotion and rollback controls.
- **Continuous audit:** an LLM security review runs over every merged diff after the merge. It is the only use of a model, and it decides nothing. Findings go to the owner page and raise the merge's risk; the owner decides whether to list a security bug, revert or turn off the tool ([D34](docs/decisions/0034-audit-reports-to-the-owner.md)).
- **Emergency controls:** revert a merge, pause a project's merges, or ban a coldkey, each published to the ledger with its reason; turn off a tool through the release service, which changes no release.

## 9. Weights and rewards

### Ledger

The ledger is append-only, public and signed by the coordinator. It holds one entry per evaluated submission: `(block, round, project, hotkey, coldkey, criteria met, bugs fixed, value, similarity, submission_score, merged, report_hashes)`, and each round's entry lists the winner check penalties. Miner scores are derived from it, so any validator can recompute them. Each validator verifies entries against chain reveals and its own score reports before using them.

### Miner score

Each miner has a score per project: a moving average of their submission scores, updated once per round.

```
x    = best submission_score of miner i in project p this round, or 0 if none
x    = x - penalty                 if a submission of miner i in project p failed the winner check this round
x    = x * (1 + winner_boost)      if that submission merged this round
S_ip = max(0, a * x + (1 - a) * S_ip)
a    = 1 - 0.5 ^ (round_length / half_life)
w_i  = Σ_p share_p * S_ip / Σ_j S_jp          # share_p = project emission share
```

- A miner who keeps submitting good code settles near their typical submission score, for example 0.8 to 0.9.
- A winner's boosted input lifts their score above the others for a while, which lowers everyone else's relative share until their own change merges.
- A miner who stops submitting decays toward 0 with a half-life of `half_life_hours` (default 24). `a` is computed from the actual round length, so it stays correct when rounds lengthen.
- Validators set weights from current scores every 100 blocks (the root-set rate limit). The actual payout also depends on chain emission, the miner share and the alpha price, which sit outside this design.

A project where every miner's score is 0 passes its share to the other projects in proportion to their shares.

### Scores follow the coldkey

Scores are recorded against the hotkey that committed. If that hotkey is deregistered, its scores move to another hotkey registered by the same coldkey. Otherwise they are dropped.

### Idle emission

Weighting owner hotkeys is penalised: the chain records the withheld share as `MinerBurned` and scales down the subnet's TAO emission (`run_coinbase.rs`). Rules:

- Never place miner weight on the owner hotkey or owner-immune UIDs.
- Keep every project's spec ahead of the miners: there should always be more open criteria than miners are working on.

### Concentration

Once at least 8 miners hold score, a single miner's weight is capped at 25%, and any excess is redistributed pro rata. This limits dominance while keeping scores proportional.

## 10. Platform

### Shell and tools

- **Shell** (`app.<domain>`): owner-maintained. Holds the session, file browser, billing and settings.
- **Tools** (`<tool-id>.<tools-domain>`): each loaded in a sandboxed iframe on its own origin (`sandbox="allow-scripts allow-downloads"`, strict CSP with `default-src 'none'`, `connect-src 'self'` and `script-src 'self' 'wasm-unsafe-eval'`). A tool can fetch only its own static files, such as its `.wasm` assets, and can compile WebAssembly but run no other dynamic code.
- **Bridge** (`packages/tool-sdk`, built on `postMessage`): the only way a tool reaches anything outside its frame.

| Bridge capability | Purpose |
|---|---|
| `files.open`, `files.save` | User-selected files only, delivered as `ArrayBuffer` or streams |
| `storage.scratch` | Per-tool files with a quota, stored by the shell (sandboxed frames have no storage of their own) |
| `render.submit` | Queue a server render job (Phase 8), billed against the allowance |
| `ui.theme`, `ui.toast`, `ui.dialog` | Consistent shell UI |
| `telemetry.event` | Allowlisted usage events for product analytics and project emission shares |
| `user.current` | The signed-in user's id, display name and plan; never tokens or credentials |
| `entitlements.check` | Whether the user's plan includes a feature, so a tool gates paid features with one call |
| `cloud.list`, `cloud.open`, `cloud.save` | The user's cloud files, through the shell's own picker |

Tools never handle sessions, tokens or payments. Auth, storage and billing stay in the owner's shell and services, and a tool sees only the result it needs. The v1 bridge is frozen: changes are additive only.

A tool declares the capabilities it needs in `tool.yaml`. The shell refuses calls the manifest does not list, and a manifest can only request capabilities listed for its project as `allowed_capabilities` in `projects.yaml`.

### Platform services for heavy work

- Server render workers (Phase 8) run heavy jobs that a browser cannot, such as full-quality video export, billed against the user's render allowance through `render.submit`.
- The desktop window (`apps/window`, D62) carries the same web app in a download of its own, for users who want an installed app that works without a connection.

How each tool is built inside these rules is up to its miners. The platform judges the result through validation tests, benchmarks and the winner check (sections 6 to 8).

### Shared services (owner-maintained)

| Service | Recommendation |
|---|---|
| Hosting | Cloudflare: the shell as a static site, tool builds in R2 served by one tool-origin Worker, APIs as Workers ([D28](docs/decisions/0028-hosting-and-releases.md), [docs/platform.md](docs/platform.md)) |
| Database | Postgres on a serverless provider that scales to zero |
| File storage | Cloudflare R2: no egress fees |
| Accounts | Google, or email and a password; no account needed for the free utilities |
| Payments | A merchant of record (for example Paddle) to handle UK VAT and EU OSS |
| Analytics | Privacy-respecting, cookie-free |

### Pricing

| Plan | Price | Includes |
|---|---|---|
| Free | £0 | All local utilities, no account; 1 GB storage with an account |
| Openware | £6 per month, £60 per year | Every tool, 100 GB storage, cross-tool files, monthly render allowance |
| Render top-up | Pay as you go | Server render minutes beyond the allowance |

Cancel at any time from settings in one click, with no retention flow.

## 11. Code structure

Instructions alone do not keep a code base tidy when hundreds of miners change it every day. Every structural rule is therefore a gate: a submission that breaks one scores zero, so miners have a direct reason to put code in the right place. The rules come from one owner-maintained file, and the harness enforces them mechanically.

### Layout

Every tool has the same shape, and every spec feature has its own directory named after its spec id.

```
tools/<tool-id>/
  tool.yaml
  src/
    main.tsx                  tool entry: connects and mounts the frame, nothing else
    app/                      the frame: layout, toolbars and menus that place the features' parts
    model/                    state the whole tool shares: the open document, the selection, undo
    features/<feature>/       one directory per spec feature (pdf.merge -> features/merge/)
      index.ts                the feature's public surface, re-exports only
      ui/                     Solid components, one per file, file named after the component
      logic/                  pure functions, one exported function per file, file named after it
      state.ts                the feature's state
    shared/                   code used by two or more features of this tool; components in shared/ui/
  crates/<crate>/             optional Rust crates compiled to WebAssembly for heavy processing
    src/lib.rs                the crate's exported functions, re-exports only
  tests/e2e/<feature>/        browser tests for each feature
  bench/
  service/                    optional Rust server service in a container (Phase 8 onward)
```

Unit tests sit next to the file they test (`merge-pages.ts` and `merge-pages.test.ts`). Rust unit tests sit in the module they test.

Rust is optional. A feature moves work into a crate when benchmarks show it pays off, for example parsing, codecs or image and PDF operations.

### Build

Each tool builds in two steps, ordered by Turborepo:

1. `build:wasm`: Cargo compiles each crate to WebAssembly (`wasm32-unknown-unknown`), then wasm-bindgen generates a JavaScript wrapper and TypeScript types into the crate's `pkg/` folder. `pkg/` is generated and never committed.
2. `vite build`: `logic/` files import the wrapper like any other module. Vite bundles the JavaScript and copies the `.wasm` file as a hashed static asset, which the wrapper fetches and compiles when `init()` is first called.

Submissions never contain `.wasm` files or other build output. The harness builds everything from source inside the offline sandbox, so the code validators check is the code that ships.

### Where code goes

A miner never has to guess where a function belongs. There is exactly one correct place for it:

| The code is | It goes in |
|---|---|
| Used by one feature | That feature's `logic/` or `ui/` |
| Used by two or more features of one tool | The tool's `shared/` |
| A helper used only inside one file | That file, unexported |
| Heavy processing, where benchmarks justify it | A crate under the tool's `crates/`, called from `logic/` |

### `structure.yaml`

One file at the repository root defines every allowed file role, naming rule, import rule and complexity limit. The structure checker, the import rules for `dependency-cruiser` and the scaffolding templates are all generated from it, so there is one source of truth.

```yaml
roles:
  entry:       {path: "tools/*/src/main.tsx"}
  feature-api: {path: "tools/*/src/features/*/index.ts", exports: reexport-only}
  component:   {path: "tools/*/src/features/*/ui/*.tsx", exports: one, name: PascalCase, max_lines: 250}
  logic:       {path: "tools/*/src/features/*/logic/*.ts", exports: one, name: camelCase, pure: true, max_lines: 200}
  state:       {path: "tools/*/src/features/*/state.ts"}
  tool-shared: {path: "tools/*/src/shared/*.ts", exports: one, min_importing_features: 2}
  unit-test:   {path: "**/*.test.{ts,tsx}", requires_sibling: true}
  e2e-test:    {path: "tools/*/tests/e2e/*/*.spec.ts"}
  crate-api:   {path: "tools/*/crates/*/src/lib.rs", exports: reexport-only}
  crate-module: {path: "tools/*/crates/*/src/*.rs", max_lines: 300}
imports:
  entry:       [feature-api, "@openware/tool-sdk"]
  component:   [component, logic, state, tool-shared, "@openware/tool-sdk"]
  state:       [logic, tool-shared, "@openware/tool-sdk"]
  logic:       [logic, tool-shared, crate-api]
  tool-shared: [tool-shared]
# external packages are allowed per project through allowed_packages in projects.yaml
cross_feature_imports: deny
limits: {function_lines: 60, complexity: 15, params: 4}
```

This is an excerpt. The full file is [structure.yaml](structure.yaml), and [docs/structure.md](docs/structure.md) explains each rule for miners.

### Rules and enforcement

| Rule | Enforced by |
|---|---|
| Every file matches a role; any other file or directory fails | Structure checker |
| A file's name matches its single export (`merge-pages.ts` exports `mergePages`) | Structure checker (TypeScript compiler API through ts-morph) |
| `logic/` is pure: no DOM, Solid, bridge, network or storage | Generated `dependency-cruiser` rules, plus a check for globals such as `window`, `document` and `fetch` |
| Features never import each other; shared code goes through `shared/` | Generated `dependency-cruiser` rules |
| Every export in `shared/` is imported by at least 2 features; otherwise it belongs in the feature | Structure checker |
| No unused files, exports or dependencies | knip |
| No reimplementation of a function that already exists in the same project | Function-level clone check within the project; the error names the existing function to use |
| Size limits on files and functions, and on complexity and parameter count | Biome and the structure checker |
| No suppression comments (`biome-ignore`, `@ts-ignore`, `@ts-expect-error`, `#[allow(...)]`) and no `any` | Structure checker |
| No `unsafe` Rust: every crate starts with `#![forbid(unsafe_code)]`; Clippy runs with warnings as errors and bans `unwrap` and `expect` outside tests | Structure checker and Clippy |
| Protected files never change: `structure.yaml`, `structure-baseline.yaml`, lint, TypeScript, Vite, Clippy and CI configs, `apps/shell`, `services`, `packages/*`, `subnet/`, `product/`, `schemas/`, `tests/`, benchmark definitions in `tools/*/bench/`, every `package.json` and `Cargo.toml`, both lockfiles, `pnpm-workspace.yaml` and the vendored crates | Scope gate |
| External packages and crates only from the project's `allowed_packages` | Generated `dependency-cruiser` rules for npm; `cargo-deny` bans for crates |
| A submission may change anything in its project's tool directory and nothing else. An existing browser test of the tool may be rewritten or deleted only in the folder of a feature for which the change makes a validation test newly pass | Scope gate and the validation tests |

Checker errors say exactly what to do, for example: "`parseRange` is imported by `merge` and `split`; move it to `tools/pdf-toolkit/src/shared/parse-range.ts`." Coding agents used by miners can fix that in one step.

### Ratchet

The harness tracks architecture metrics on `main`: duplication, largest file, deepest import chain, import cycles, exports in `shared/` and average complexity. A submission that makes a gated metric worse fails, even if every other gate passes. The gated metrics are listed in `product/scoring.yaml`; by default they are duplication, import cycles and baseline entries, because the others grow with almost any new feature and feed the quality factor instead. A submission that removes duplication or clears baseline entries earns maintenance value.

When the owner tightens `structure.yaml`, existing code that breaks the new rule is recorded in a baseline file instead of failing every submission. New and changed files must follow the new rule. Each baseline entry cleared earns maintenance value, so miners are paid to migrate old code.

### Platform SDK

The only code the owner gives miners is the platform SDK (`packages/tool-sdk`): the bridge client, theme tokens that match the shell, and a test double. Tools follow the styling guidelines in [docs/styling.md](docs/styling.md), which `openware check` enforces like the structure rules. Everything inside a tool, including its helpers and UI, belongs to its project and is written by miners.

- Miners use the SDK but never change it. All of `packages/` is protected by the scope gate.
- Interfaces are small and stable. A tool gets the signed-in user, checks the user's plan, or opens a cloud file with one call (see the bridge table in [section 10](#10-platform)).
- The SDK's public interface is recorded in an API report (API Extractor). Changes are additive only. A breaking change ships as a new major version next to the old one.
- The test double (`@openware/tool-sdk/testing`) lets miners' unit tests run without the real shell. Browser tests run against the real shell.

Each project keeps its own helpers. Projects never share code with each other, so the same helper existing in two projects is expected and not penalised.

### Dependencies

The owner controls every external package and version. Miners cannot add, remove or upgrade one.

- **Approved set:** every npm version lives in one pnpm catalog in `pnpm-workspace.yaml`, next to the lockfile. Every Rust crate version lives in `[workspace.dependencies]` in the root `Cargo.toml`, next to `Cargo.lock`. All four files are protected. Each tool's `package.json` may only reference catalog entries, and each crate's `Cargo.toml` may only reference workspace dependencies.
- **Per-project allowlist:** `allowed_packages` in `projects.yaml` lists which approved packages each project may import. The generated import rules reject anything else, including packages installed for another tool.
- **Installs:** validators and CI install npm packages with `--frozen-lockfile`, so every package must match its integrity hash in the lockfile, and dependency install scripts stay blocked (the pnpm 10 default). The harness sandbox installs offline, from a package store filled from the lockfile when its image is built. Rust crates are vendored into the repository with `cargo vendor` and built offline with `--locked`. Crate build scripts run only inside the network-isolated sandbox, and `cargo-deny` checks licences and advisories.
- **Updates:** the owner updates monthly, plus urgent security fixes, through Renovate pull requests that must pass the full test and benchmark openware. Vulnerability alerts from `pnpm audit` appear on the dashboard.
- **Requests:** a miner who needs a package or crate files a proposal. Nothing changes until the owner adds it.

This policy works best with three habits:

1. Start with a generous approved set for common needs: zip, dates, colour, geometry, PDF, image codecs, state management and testing. Too small a set pushes miners to hand-write libraries, which brings bloat and bugs back in another form.
2. Prefer browser APIs over packages. Add a package only when it replaces hand-written code or unlocks a spec feature.
3. Keep updates automated, so pinned versions do not drift into known vulnerabilities.

### Making the right shape easy

- `openware new feature <tool> <feature>`, `openware new logic <tool> <feature> <name>` and `openware new component <tool> <feature> <Name>` generate files in the right place from templates. `openware new crate <tool> <name>` is an owner command, as `Cargo.toml` and `Cargo.lock` are owner files.
- `miner check` runs the structure checker, the ratchet and every other gate locally before a miner submits.
- `docs/structure.md` and `llms.txt` explain the layout with examples.

## 12. Security model

| Threat | Control |
|---|---|
| Malicious tool code steals user data | Cross-origin sandboxed iframe, network limited to the tool's own static origin, the shell's `frame-src` blocks a tool from navigating its frame to another origin, bridge capabilities, user-selected files only |
| Malicious server service (Phase 8) | Services written in Rust with `unsafe` banned, gVisor or Firecracker containers, no egress, no secrets, per-job scratch storage, signed job inputs |
| Supply-chain attack through a dependency | Owner-pinned approved set, frozen lockfile with integrity hashes, install scripts blocked, offline installs in the harness sandbox, `pnpm audit` alerts |
| Code hidden behind obfuscation | Gate rejects minified or encoded sources, large binary blobs and `eval`-like constructs |
| Copying between miners | Timelocked commits, so nobody can read a submission before its round closes |
| Copying revealed submissions | Value falls in proportion to similarity with recent high-scoring work, to 0 for an exact copy |
| Malicious merge reaches users | Automated gates, iframe sandbox, staging before production, automatic rollback, continuous audit, emergency controls |
| Passing the validation tests without a working interface | The winner check uses every control and shortcut of the commands a build implements, in three browsers, before a winner merges; a winner with an issue is not merged and loses a penalty |
| Validator collusion | Yuma clipping; the ledger publishes every report so outliers can be seen |
| Coordinator misbehaviour | Validators verify every ledger entry against the chain and their own reports |
| Account takeover | Verified email addresses, breached-password checks, session binding, the shell origin holds no tool code |

Security vulnerabilities are fixed as bugs with higher severity values. The owner lists them in the spec, whether users, miners or the continuous audit found them.

## 13. Infrastructure costs and buybacks

### Infrastructure costs

Costs stay as low as possible and scale with user demand:

- **Tools** are static files on a CDN. Work runs in the user's browser, so serving a user costs almost nothing.
- **API and services** run on a platform that scales to zero and bills per request, so quiet periods cost nothing.
- **Storage** is billed per gigabyte stored, with no egress fees.
- **Render workers** (Phase 8) start per job and stop when done, billed against the user's render allowance. None sit idle.
- **Subnet infrastructure** (coordinator, screener) scales with submissions, not with users.

### Buybacks

1. Each month, take subscription revenue minus costs, and publish the accounts.
2. Convert the agreed share to TAO.
3. Call `add_stake_burn(hotkey, netuid, amount, limit_price)` from the owner coldkey. It buys and burns alpha in one step. Split large amounts across several blocks to limit slippage.
4. Publish transaction hashes on a public transparency page.

The key metric is the share of monthly net revenue used for buybacks, published every month.

## 14. Legal and licensing

- **Code licence:** AGPL-3.0 for the repository, set by the root `LICENSE`. Forks that offer a hosted copy must publish their changes, which protects the moat while keeping the code open. `subnet/` carries its own MIT `LICENSE` so validators and miners can reuse it freely.
- **Contributor terms:** a signed commitment is a licence grant under the project licence plus a Developer Certificate of Origin. The miner CLI shows the terms and stores acceptance, signed by the hotkey.
- **Names:** original names for Openware and every tool, with a trademark search in the UK, EU and US before launch.
- **Data protection:** UK GDPR and EU GDPR. Local-first processing reduces the personal data held. A data processing agreement is needed with each processor.
- **Payments:** confirm that the chosen merchant of record accepts a business whose profits fund crypto token buybacks.

## 15. Competitive landscape

- **Gittensor (SN74):** rewards merged pull requests to whitelisted third-party repositories, scored by validators. There is no owned product and no revenue loop. An unofficial aggregator reports that all SN74 miner emission has been recycled since 2026-10-12. This is unverified, but it is a warning about contribution subnets that lack revenue.
- **Ridges (SN62):** rewards coding agents on benchmark problems. Its sandbox and failure taxonomy are reused here.

The difference here is an owned product, spec-driven competition on one codebase, and buybacks funded by subscriptions.

## 16. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Spec runs dry or is vague | Miners idle or build the wrong thing | Paid proposals, a spec review whenever open criteria run low, testable Given, When, Then criteria |
| Contributions pass checks but are poor | Low-quality product | Quality factor, validation tests plus the winner check, staging before production; later fixes are paid work |
| No human in the merge path | A harmful change ships | Gates, sandboxed tools, staging before production, automatic rollback, continuous audit, emergency controls |
| Validators measure different results | Validators disagree | Validation runs code tests only, with no model; a test that fails once runs again; stake-weighted median across validators |
| Validator compute and model cost | Few validators | Every valid submission must be scored: one project per miner and 30 miners per project a round, screener, per-criterion time limits |
| Paying for code that never ships | Emission spent without product gain | Winner boost, criteria close on merge so stale work loses value, fixed project budgets |
| Low early emission | Weak miner interest | Publish value per TAO so miners can price their effort; keep many small, high-priority criteria open |
| Rounds too short for evaluation | Rounds overrun | The next round opens once the last one's testing and merging are nearly done |
| Seen as centralised | Staker distrust | Public ledger, validators verify independently, timelock prevents owner peeking |
| Render costs (Phase 8) | Margin erosion | Render allowances, workers that start per job, GPU job pricing set above cost |
| Browser limits | Heavy media is hard | Hybrid rendering; native desktop tools (D49) |
| Platform becomes a bottleneck | Miners wait on the owner for interfaces or packages | Small, stable interfaces designed up front; generous approved package set; requests filed as proposals and ranked on the dashboard |
| Architecture drift | Code scattered across random files | `structure.yaml` gates, reimplementation check, ratchet, paid maintenance ([section 11](#11-code-structure)) |

## 17. Decisions

Every decision so far, with its outcome. Full records live in [docs/decisions](docs/decisions/README.md).

| ID | Decision | Outcome |
|---|---|---|
| D1 | Where code runs | In the browser, unless a feature has a real reason to run on a server, such as full-quality video export |
| D2 | Sealing submissions | Chain timelock commitments that unlock when the round closes |
| D3 | Consensus | Yuma3 |
| D4 | Human review | None in the pipeline; a ranked owner dashboard, continuous audit and emergency controls, none of which block merges |
| D5 | Licence | AGPL-3.0 for the repository; MIT for `subnet/` |
| D6 | Stack | Chosen for performance and security: strict TypeScript with Solid for UI (no virtual DOM, about 7 KB runtime); Rust compiled to WebAssembly for heavy processing in the browser, with `unsafe` banned; Rust for server services; Vite builds |
| D7 | How work is chosen | Owner keeps a product spec in priority groups with dependencies ([D47](docs/decisions/0047-priority-groups-and-dependencies.md)); miners choose features, bug fixes, speedups or maintenance |
| D8 | Comparing contributions | Value from the spec and published conversion rates |
| D9 | Verifying features | Owner-written validation tests, one per criterion and bug, that fail on main and pass on the candidate; no browser agent and no miner-written test decides ([D50](docs/decisions/0050-validation-runs-code.md), [D58](docs/decisions/0058-public-subnet-validates-with-code.md)) |
| D10 | Merges per round | One winner per project per round; one round clock for all projects with an owner-set length; the next round opens once testing and merging are nearly done ([D93](docs/decisions/0093-rounds-follow-testing.md)) |
| D11 | Rewards and merging | Separate: each miner's weight follows a moving average of their submission scores, with a boost for the merged winner; merging decides which code ships |
| D12 | Copies | Checked only for submissions above a score threshold, against high-scoring submissions from other coldkeys in the last 24 hours (configurable); value falls in proportion to similarity, to 0 for an exact copy, with no other penalty; submissions in the same round are not compared |
| D13 | Bugs | No penalties for causing bugs; fixing them is paid work |
| D14 | Code structure and platform | Owner-maintained `structure.yaml` enforced as gates; the owner provides only the platform (shell, services, SDK) with stable, additive-only interfaces; miners write all tool code, and projects keep their own helpers |
| D15 | Dependencies | The owner pins every external package and version; miners cannot change them; per-project allowlists |
| D16 | Repositories | One monorepo for product, platform and subnet code; miners change only `tools/**`, enforced by the scope gate and again at merge |
| D17 | Tool network access | `connect-src 'self'` on tool origins, with the tool's origin also named explicitly because WebKit does not match `'self'` in sandboxed frames |
| D18 | Scratch storage backend | The shell keeps each tool's scratch files in its own IndexedDB with a per-tool quota, which works in private windows |
| D19 | Dependency references | Every `package.json` dependency, internal or external, uses `catalog:`; the catalog holds exact versions and `workspace:` entries |
| D20 | Harness sandbox | One Docker image per set of lockfiles; main built once per commit; a fresh container per stage with no network, a read-only root, no capabilities and exact limits |
| D21 | Benchmark definitions | Owner-defined files in `tools/<tool>/bench/`, protected from submissions; each names the feature it measures; Playwright and Hyperfine timing, and fuel for Rust ([D46](docs/decisions/0046-rust-benchmarks-count-fuel.md)) |
| D22 | Model interface | A provider-neutral chat-completions client configured by environment variables, used only by the owner's post-merge audit since [D58](docs/decisions/0058-public-subnet-validates-with-code.md) |
| D23 | Ratchet metrics | Only duplication, import cycles and baseline entries gate by default; the other metrics are reported |
| D24 | Shared fixtures | Owner-maintained input files in `product/fixtures/<project>/`, used by validation tests, miner tests and benchmarks |
| D25 | Commitment format | A compact binary plaintext per timelocked field: round number, then each project's blob digest, bundle digest and AES key; AES-256-GCM blobs over a canonical JSON bundle |
| D26 | Coordinator storage | One Postgres database for the coordinator and indexer, blobs in an S3-compatible bucket, main in a bare git repository only the coordinator pushes to |
| D27 | Loop tests | A scripted harness mode reads validation outcomes from markers in the trees, so the round loop is tested in seconds; reports record their mode |
| D28 | Hosting and releases | Cloudflare: tool builds in R2 under content hashes, one Worker serving every tool origin, a release manifest per environment that the shell reads at runtime; promotion and rollback swap manifests |
| D29 | Harness in service containers | Service containers start sandbox containers through the host's Docker socket, with harness directories mounted at the same path; the merge queue runs a `merge` mode with the winner check and without scoring |
| D30 | Release uploads | The releaser uploads builds through the release service's API, which checks each build's content hash and never overwrites a stored build |
| D31 | Platform and development side | The platform only reads releases and serves them; a separate release service writes them; one subnet site holds every subnet page and the owner controls |
| D32 | Bugs in the spec | The owner lists bugs in the spec with a feature and severity; no issue tracker or triage |
| D33 | Signed image updates | Images pinned by digest and signed with the subnet owner hotkey; each validator's updater installs only newer signed releases |
| D34 | Audit findings | The post-merge audit reports to the owner page and never creates tasks |
| D50 | Validation runs code | One owner-written code test per criterion and bug decides a submission, with no browser; the owner's winner check runs the interface in browsers once per round, with penalties by severity |
| D58 | The public subnet validates with code | The subnet's validators run the same validation tests in the sandbox; a submission claims nothing; no model takes part; the coordinator's merge queue runs the winner check and records its penalty in the ledger |
| D59 | The owner's own work merges without a round | An owner merge puts the owner's change for a project on main at once, checked only for scope and for building; the ledger records it and it earns nothing. The development sim has the same path for a miner the owner marks as direct |
