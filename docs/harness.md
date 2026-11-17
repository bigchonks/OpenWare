# Evaluation harness

The harness decides how much a submission is worth. It takes a patch and its contribution manifest, applies the patch to main, runs every gate, checks every claim, and writes a score report. Validators run it on every revealed submission. Miners run the same code with `miner check` before they submit.

The code is in [`subnet/harness`](../subnet/harness). The scoring rules are in [PLAN.md section 7](../PLAN.md#7-scoring), and every tunable number is in [`product/scoring.yaml`](../product/scoring.yaml).

## Requirements

- Docker. Every step that runs submitted code runs in a container.
- uv and Python 3.12, for the harness itself.
- Git.
- For claims about features: a model endpoint for the browser agent and the quality review (see [Model](#model)).

The first run builds the sandbox image from the repository's lockfiles. This takes about 25 minutes, mostly to compile the wasm-bindgen CLI. Later runs reuse it until a lockfile changes.

## Commands

Run from `subnet/`:

| Command | Does |
|---|---|
| `uv run miner check --manifest manifest.yaml` | Checks the patch `miner submit` would send for the manifest, exactly as validators will: your working tree against main, limited to the project's tool directory. Prints each gate, each claim and the score. |
| `uv run suite-harness evaluate --patch change.patch --manifest manifest.yaml` | Evaluates one submission and prints its score report as JSON. |
| `uv run suite-harness image` | Builds the sandbox image for the current lockfiles. |

Options of both `miner check` and `suite-harness evaluate`:

| Option | Does |
|---|---|
| `--repo <path>` | Repository to evaluate against. Default: this one. |
| `--main <ref>` | Branch or commit that counts as main. Default: `origin/main` for `miner check`, as for `miner submit`; `main` for `suite-harness evaluate`. |
| `--no-agent`, `--no-benchmarks` | Skip the browser agent or the benchmarks, for a quicker local check. Claims that need them stay unverified. |
| `--bench-inputs <dir>` | Hidden benchmark inputs, laid out as `<dir>/<project>/<set>/`. Without it, inputs come from `product/fixtures/<project>/`. |
| `--cache <dir>` | Where base builds are kept. Default: `~/.cache/suite-harness`, or `SUITE_HARNESS_CACHE`. |
| `--work <dir>` | Scratch directory for this evaluation. Default: a folder under `work/` in the cache. |
| `--scoring <file>` | Scoring settings to use instead of main's `product/scoring.yaml`. |
| `--evidence-script <file>` | Scripted test outcomes and agent verdicts instead of the sandbox, for loop tests (see [Modes](#modes)). |

Only `miner check` takes:

| Option | Does |
|---|---|
| `--json` | Prints the full score report as JSON instead of the summary. |
| `--save-patch <file>` | Also writes the patch that was checked. |

Only `suite-harness evaluate` takes:

| Option | Does |
|---|---|
| `--context <file>` | Evaluation context: met criteria, fixed bugs and earlier submissions to compare against. Format: [`schemas/evaluation-context.schema.json`](../schemas/evaluation-context.schema.json). |
| `--out <file>` | Writes the report to the file instead of printing it. |

## The manifest

Each submission carries a `manifest.yaml`, validated against [`schemas/manifest.schema.json`](../schemas/manifest.schema.json):

```yaml
project: pdf-toolkit
base_commit: 9f2c1e7
claims:
  - type: feature
    criteria: [pdf.rotate.selected, pdf.rotate.all]
    tests: [tools/pdf-toolkit/tests/e2e/rotate/rotate.spec.ts]
  - type: bug
    bug: pdf.merge.bug-lost-bookmarks
    tests: [tools/pdf-toolkit/tests/e2e/merge/lost-bookmarks.spec.ts]
  - type: perf
    benchmark: tools/pdf-toolkit/bench/merge.yaml
    claimed_speedup: 1.4
  - type: maintenance
    duplicated_lines_removed: 40
    baseline_entries_cleared: 2
```

`miner check` and `miner submit` fill in `base_commit` with the merge base of your branch and `origin/main` when the manifest leaves it out. The manifest file can be anywhere, inside the repository too: only changes under the project's tool directory are part of the patch, and `miner check` lists the changed paths it leaves out. `--save-patch <file>` also writes the checked patch.

## What happens to a submission

Stages run in this order. The first failure stops the evaluation, scores the submission zero and names the reason.

| Gate | Checks | Fails with |
|---|---|---|
| intake | Patch size, manifest format, no symlinks, submodules, executable files or binary files | `MINER_PATCH_TOO_LARGE`, `MINER_MANIFEST_INVALID`, `MINER_PATCH_UNSAFE` |
| rebase | The base commit is one of the last 50 on main, the patch applies to it, and it rebases onto main | `MINER_BASE_UNKNOWN`, `MINER_PATCH_INVALID`, `MINER_REBASE_CONFLICT` |
| scope | No dependency or protected file changes, every path is inside the project and inside what the claims cover, at most 10 criteria, claimed tests are in the patch | `MINER_DEPENDENCY_CHANGE`, `MINER_PROTECTED_FILE`, `MINER_SCOPE`, `MINER_CLAIM_INVALID` |
| lint | Biome | `MINER_LINT` |
| structure | `suite check`, including the reimplementation check and the baseline | `MINER_STRUCTURE` |
| imports | Import rules and the dependency policy | `MINER_IMPORTS` |
| security | `suite check:security tools/<tool>`: the security rules on the submission's tool | `MINER_SECURITY` |
| typecheck, rust-lint | TypeScript, then Clippy and rustfmt when crates change | `MINER_TYPECHECK`, `MINER_RUST_LINT` |
| build | The tool's production build within its bundle budget. The shell is protected, so main's build of it is served | `MINER_BUILD`, `MINER_BUNDLE_BUDGET` |
| unused-code | knip | `MINER_UNUSED_CODE` |
| unit-tests | The project's Vitest suite, and `cargo test` when crates change | `MINER_UNIT_TESTS` |
| ratchet | Gated architecture metrics are no worse than on main | `MINER_RATCHET` |
| tests | Every browser test on main still passes against the candidate build | `MINER_TESTS` |
| accessibility | No new serious or critical axe-core violations | `MINER_ACCESSIBILITY` |
| benchmarks | No benchmark of the project is slower, uses more fuel or produces larger output by more than 5%, and no fuel benchmark prints a different result | `MINER_REGRESSION`, `MINER_TIMEOUT` |
| claim-tests, browser-agent | See [Claims](#claims) | |
| quality-review | See [Value and score](#value-and-score) | |

A step that runs over its time limit fails with `MINER_TIMEOUT`. A step that runs out of memory or disk fails with `MINER_RESOURCE_LIMIT`.

unused-code and unit-tests are the two steps that load or run code the submission wrote: knip loads what a tool's files configure, and the unit tests are the submission's own. They run last in the build container. The metrics and the build output are taken out of the container before them, so nothing a unit test does can change what the ratchet measures or what the later stages serve. Of what a step prints, the harness keeps the last 64,000 characters, however much it printed.

### Scope

A submission may change only what its claims name:

| Claim | May change |
|---|---|
| feature | Any of the tool's source (`src/`, crate sources and `tool.yaml`), including other features' code, and the browser tests of each claimed criterion's feature (`directory` in the spec) |
| bug | The tool's source, and the browser tests of the feature the bug names in the spec |
| perf | The tool's source, and the browser tests of the feature the benchmark names, if it names one |
| maintenance | Anything in the project's tool directory |

An improvement counts whoever wrote the code it changes ([D45](decisions/0045-claims-change-any-tool-code.md)). What a change could break is measured by the later gates: every browser test on main must still pass, and no benchmark may get more than 5% slower. A feature's browser tests change only with a claim on that feature, or a maintenance claim, because they are how the harness checks that a change loses nothing.

Protected files never change: every `package.json`, `Cargo.toml` and lockfile, `pnpm-workspace.yaml`, `vendor/`, TypeScript, Vite, Biome, Clippy and CI configuration, `structure.yaml`, `structure-baseline.yaml`, and everything under `apps/`, `packages/`, `services/`, `subnet/`, `product/`, `schemas/`, `scripts/`, `infra/`, `tests/` and `tools/*/bench/`.

No path may be, or lie in, a folder named `node_modules`, `dist`, `pkg`, `target`, `vendor`, `.git` or `.turbo`, at any depth (`MINER_PROTECTED_FILE`). Those names hold installed and built files: the structure check and the security scan skip them where the build tools put them, directly in a tool or a crate ([docs/structure.md](structure.md) lists the places), the linter skips `dist` and `pkg` wherever they are, and a tool's installed packages are links into owner code. This also rules out a source folder with one of those names, such as a Rust module folder `target`: the names are kept for installed and built files everywhere, so no check has to tell the two apart. A file with exactly one of those names, such as `tools/<tool>/dist`, is refused because the built base holds a folder there. A file may still be named `dist.ts` or `target.rs`. When the candidate's tree is laid out, a path that a link in the workspace leads somewhere else is refused as well, and so is a file where the workspace holds a folder (`MINER_PATCH_UNSAFE`).

### Ratchet

`suite metrics` measures each tool on main and on the candidate. The metrics listed under `ratchet.gated` in `product/scoring.yaml` must not get worse: duplicated lines, import cycles and baseline entries. The others (largest file, deepest import chain, exports in `shared/`, average complexity) grow with almost any new feature, so they feed the quality factor instead of failing the submission.

## Claims

| Claim | Verified when |
|---|---|
| feature | Every linked test fails on the base build and passes on the candidate build, **and** the browser agent passes each open criterion in most of its 3 runs. The feature counts only when every criterion is verified or already met; the agent skips criteria of a feature the claim cannot complete, since meeting some of them is worth nothing |
| bug | The bug is listed in the project's spec and not yet fixed, and every linked test fails on the base and passes on the candidate |
| perf | The benchmark is significantly faster on the candidate: speedup of at least 1.05 on every input, with a Mann-Whitney p of at most 0.01 for timed benchmarks. For a fuel benchmark, the speedup is main's fuel divided by the candidate's |
| maintenance | `suite metrics` shows duplicated lines removed or baseline entries cleared |

Linked browser tests run in fresh containers, separately from main's tests: one against the base build, then one against the candidate build. A test that also passes on the base build proves nothing, so the claim is rejected. In every browser test run, a click or fill that cannot find its element fails after 10 seconds, so a test run against a build without the feature fails quickly instead of waiting out the 60-second test limit.

In the development sim, validation runs code tests and no browser ([validation.md](validation.md)); browsers run only in its winner check. In a run where the harness lists tests that failed on the base, such a test waits only 2 seconds for a control once its tool has started, as a control the base lacked is most likely still missing; one that is there now appears well within that. The harness lists those tests in a file named by `SUITE_QUICK_TESTS`, and the e2e package also marks them as expected to fail, so Playwright keeps the worker and its browser for the next test instead of starting new ones. The harness counts each test by its actual result, so a listed test that passes counts as passing. Tests that passed on the base, and every second run that confirms a failure, keep the 10 seconds.

### Browser agent

The agent is a pinned model driving headless Chromium inside the sandbox, against the candidate build in the real shell. For each criterion it sets up the Given state, performs the When steps, checks the Then outcome and returns `pass` or `fail` with a reason. It has 90 seconds and 40 actions per run.

It acts through accessible roles and names (click, also with Shift, Control or other keys held, fill, press, check, select, drag onto an element's centre or its left or right half, choose files), the same way a screen reader user would. File pickers offer the files in `product/fixtures/<project>/`. It reads downloaded files through a summary of their content: page count, text, rotation and size per page, bookmarks and metadata for PDFs, and entries for ZIP files.

Each run's trace and final screenshot go into the score report.

## Benchmarks

Benchmarks are owner-defined files in `tools/<tool>/bench/`, validated against [`schemas/benchmark.schema.json`](../schemas/benchmark.schema.json). Submissions never change them.

```yaml
runner: playwright          # playwright, fuel or command
feature: pdf.merge          # the feature it measures
flow: merge.spec.ts         # playwright: a spec in the same directory
inputs: {set: merge, per_run: 2}
```

| Runner | Measures |
|---|---|
| `playwright` | Blocks wrapped in `measure()` from `@suite/e2e`, and output sizes passed to `recordSize()` |
| `fuel` | The fuel of a Rust program (`crate`, `bench`): the number of WebAssembly instructions it runs after its setup. See [Fuel](#fuel). |
| `command` | A command run through Hyperfine from the tool directory, with `{input}` replaced by the input path |

Base and candidate builds run side by side in one container. Timed runs alternate: Playwright runs alternate run by run, Hyperfine runs in blocks of 5. There are 5 warm-up runs and 30 measured runs per side. Inputs are picked from the input set with the main commit as the seed, so every validator picks the same files and the picks change with every merge.

A benchmark that fails on main is skipped. A benchmark that runs on main but fails on the candidate is a regression. For a Playwright benchmark the runs are chained, so the first run that fails ends it, and the side of that run decides which of the two it is, also when it failed in a warm-up run before anything was measured.

A step that runs over the benchmark time limit ends the container, so no further benchmark is measured in that evaluation. A command or fuel step that runs over on the candidate is a regression, and one that runs over on main is skipped like any other failure there. A Playwright benchmark runs both builds in one step: when that step runs over the limit, the submission fails with `MINER_TIMEOUT`.

### Fuel

Rust benchmarks count fuel instead of timing ([D46](decisions/0046-rust-benchmarks-count-fuel.md)), so every validator gets the same number from one run on each side. The program is a `[[bench]]` target of the crate with `harness = false` and a `path` into `tools/<tool>/bench/`. It gets the input paths as arguments, does its setup, returns when `SUITE_SETUP_ONLY` is set, then runs the work and prints what must stay the same:

```rust
fn main() -> std::io::Result<()> {
    let data: Vec<u8> = (0..1_000_000_u32).map(|i| (i % 251) as u8).collect();
    if std::env::var_os("SUITE_SETUP_ONLY").is_some() {
        return Ok(());
    }
    let checksum = adler32(black_box(&data));
    writeln!(std::io::stdout(), "{checksum}")
}
```

The harness builds it for `wasm32-wasip1` in the release profile, lets `wasm-opt` turn bulk memory copies and fills into loops so they cost fuel by size, and runs it under wasmtime twice: with `SUITE_SETUP_ONLY` and without. The fuel of the work is the difference. WASI's random numbers and clocks are fixed, so Rust's `HashMap` and anything reading the time behave the same in every run. If the candidate prints something different from main, the benchmark is a regression. Setup should not call the crate being measured, or a change could move work into it.

## Copy detection

The harness fingerprints the source lines a submission adds, using winnowing over a normalised token stream: formatting, comments and identifier names are removed first. Test files and stylesheets are left out, because their shape is mostly shared boilerplate. Code already on main is excluded.

Only submissions scoring at least 0.5 are checked, and only against submissions from other coldkeys that scored at least 0.5 in an earlier round within the last 24 hours, or are still in carry-over. Submissions in the same round are never compared: miners who reach the same solution in one round are all its original authors.

Above a similarity of 0.5, value falls in proportion to similarity:

| Similarity | Value kept |
|---|---|
| under 0.5 | all of it |
| 0.6 | 80% |
| 0.75 | 50% |
| 0.9 | 20% |
| 1.0, an exact copy | none |

Similarity never fails a submission or adds a penalty on its own. The thresholds are in `product/scoring.yaml`.

## Value and score

```
value = similarity multiplier x quality x sum of verified claim values
submission score = value / (value + 20)
```

Quality runs from 0.5 to 1.0. It combines:

- the median of 3 model reviews against [`product/rubric.md`](../product/rubric.md)
- the share of changed hunks the review finds related to a claim
- the change in average complexity
- the change in duplicated lines

A submission whose verified value is under half its claimed value scores zero (`MINER_CLAIMS_INFLATED`).

## Score report

Every evaluation produces one report, validated against [`schemas/score-report.schema.json`](../schemas/score-report.schema.json):

- `status`: `scored`, `failed` (a `MINER_*` error, score 0) or `error` (a `VALIDATOR_*` error: an infrastructure fault, to be retried without a score penalty; a round in which every report is an error still uses up one carry-over round)
- `gates`: every gate in order, with its result, error code and time
- `claims`: each claim's verdict, value, test results and agent runs
- `benchmarks`, `metrics`, `quality`, `similarity`, `value` and `submission_score`
- `fingerprints`: what later submissions are compared against

## Error codes

`MINER_*` codes are the submission's fault and score it zero. `VALIDATOR_*` codes are infrastructure faults: `VALIDATOR_DOCKER`, `VALIDATOR_REPO`, `VALIDATOR_BASE_BROKEN` (main itself does not build), `VALIDATOR_MODEL`, `VALIDATOR_MODEL_BUDGET`, `VALIDATOR_CONFIG` and `VALIDATOR_INTERNAL`. The full list is in [`errors.py`](../subnet/shared/src/suite_shared/errors.py).

## Sandbox

- **Image.** One image per set of lockfiles, built from pinned base images. It holds Node, pnpm with a prefetched package store, Rust with the WebAssembly targets and the wasm-bindgen CLI, Chromium, Hyperfine, PostgreSQL and the harness's Python runtime.
- **Serving a build.** `tests/harness/serve.sh` serves the shell and the tools through the platform's local server (`services/platform/src/local/server.ts`), with real accounts. The first call in a container starts PostgreSQL from a cluster made when the image was built, copied to `/tmp` and listening only on a socket there. Each served shell gets its own empty database, which the server migrates, so browser tests can sign in with `signIn` from `@suite/e2e` ([D41](decisions/0041-accounts-in-the-harness.md)). Cloud file contents stay in memory and usage events are dropped. Containers map `app.localhost` to 127.0.0.1, so requests that Playwright sends from Node, as `signIn` does, reach the shell too.
- **Base build.** Main is installed and built once per commit, and the result is cached. Every container mounts its dependencies read-only. Main's own browser test results are cached per commit and project too, but only from a run that reached its end: one that hit the time limit (`VALIDATOR_BASE_BROKEN`) or left no test results (`VALIDATOR_DOCKER`) fails the evaluation as the validator's fault and is run again by the next.
- **Disk.** A built base takes about a gigabyte and a sandbox image several. When a new main commit is cloned, the bases nobody asked for in 14 days are removed from `cache/bases`; one that is asked for again is cloned and built again. A base whose files cannot be removed is left for a later clone and fails nothing. When a new image is built, only the three newest `suite-harness` images stay.
- **Containers.** Each stage runs in a fresh container: one builds and checks the candidate, one runs main's browser tests, two run the linked tests against the base and candidate builds, one runs the browser agent, one runs benchmarks. Main's tests never run in the same process as submitted test code. Containers that only serve built tools leave out the vendored Rust crates, which only Cargo builds and fuel benchmarks need.
- **Isolation.** No network, read-only root file system, all Linux capabilities dropped, no privilege escalation, a non-root user, and limits on memory, CPU, processes and time. Each workspace lives in a size-limited in-memory file system, so the disk limit is exact.
- **Model access.** The agent's container joins an internal network whose only other member is a proxy. The proxy holds the API key, forces the pinned model and its settings, and stops after a request budget per evaluation. Nothing else is reachable.
- **Harness source.** The agent and the proxy run the harness's own Python code. It is copied under the cache first, so the Docker daemon can mount it even when the harness itself runs in a container ([subnet.md](subnet.md#running-in-a-container)).
- **Leftovers.** The harness removes each container and the model network when its stage ends. One that a killed harness left running, for example when a validator is restarted in the middle of an evaluation, is removed by the next evaluation in the same work directory, before it starts: containers and networks carry the label `suite-owner`, a digest of the work directory they belong to, next to `suite-harness=1`. A base build's container carries the digest of the base's cache folder and is removed before that base is built again. Whatever is never reached this way ends by itself after 24 hours.
- **A container that is gone.** A step that fails while its container is no longer running, as after a restart of the Docker daemon, is reported as `VALIDATOR_DOCKER`, not as the step's failure. A step that ends with exit code 137 is the exception: that is how a step ends that was killed together with its container, which submitted code can bring about by using up the container's memory, so it fails with `MINER_RESOURCE_LIMIT` as any other step that ran out of memory, and as after a timeout nothing more runs in that container.

Limits are in the `limits` block of `product/scoring.yaml`.

## Model

The harness speaks the chat-completions format that most model providers offer. The provider is not chosen yet. Put the settings in `subnet/.env.local`, which git ignores: copy [`subnet/.env.example`](../subnet/.env.example) and fill it in. `suite-harness`, `miner check` and the model tests read it on start. Variables already set in the shell take precedence.

| Variable | Holds |
|---|---|
| `SUITE_MODEL_URL` | Base URL of the endpoint, ending before `/chat/completions` |
| `SUITE_MODEL` | Model name |
| `SUITE_MODEL_API_KEY` | API key. Inside the sandbox, only the proxy sees it. |
| `SUITE_MODEL_SETTINGS` | Optional JSON merged into every request, such as `{"temperature": 0}` for providers that accept it |
| `SUITE_MODEL_NETWORK` | Docker network the sandbox's model proxy joins to reach `SUITE_MODEL_URL`. Default `bridge`. Set it when the endpoint runs in another Docker network, as in the full end-to-end test. |

There is no seed, so model verdicts can differ between runs. Agreement comes from the majority of 3 agent runs, the median of 3 reviews, and the stake-weighted median across validators.

Without a model, `miner check` still runs every gate and every test and counts the review component of quality as 1, but the browser agent does not run, so every feature criterion stays unverified. A feature claim is then worth nothing, and a submission whose claims are mostly features ends with `MINER_CLAIMS_INFLATED`, because its verified value is under half of what it claims. That says nothing about the feature itself. Bug, performance and maintenance claims are checked without a model.

## Modes

Each report records its mode in `harness.mode`.

| Mode | Used by | Runs |
|---|---|---|
| `full` | Validators, `miner check` | Every stage |
| `screen` | The coordinator's screener | Intake, rebase, scope, and the candidate build with its static checks and unit tests. No browser tests, claims or scoring. |
| `merge` | The coordinator's merge queue | Every gate, on the winner rebased onto current main. The browser test stage runs the merged result's whole suite, the submission's own tests included, and fails on any test that does not also fail on main. No claims, agent runs, review or scoring, which validators have already done. |
| `scripted` | Loop tests and the end-to-end test | Intake, rebase, scope, claims, similarity and scoring as usual, but test outcomes and agent verdicts come from a JSON file, and no sandbox stage runs |

A scripted evidence file looks like this. Tests not listed take `default_test`, and criteria not listed take `default_agent`:

```json
{
  "default_test": {"base": "failed", "candidate": "passed"},
  "tests": {"tools/pdf-toolkit/tests/e2e/merge/weak.spec.ts": {"base": "passed", "candidate": "passed"}},
  "default_agent": ["pass", "pass", "pass"],
  "agent": {"pdf.merge.invalid": ["fail", "pass", "fail"]}
}
```

Scripted mode exists so the round loop can be tested in seconds. Never use it in production.

## Without Docker

`suite_harness.local` runs the harness's gates without Docker, for the [development sim](devsim.md). Its validator and its miners call the same `run_check` with the same commands. The steps come from `candidate_steps` in `gates/build.py`, which holds each step as argument lists: the Docker path renders them as one bash script, and the local runner runs them without a shell, so they also run on Windows. A submission cannot change the shell, so neither path builds it for one; the sim's promotion test does. The local check leaves out copy detection, claims, the browser agent, the LLM review and benchmarks.

Nothing limits a step's memory or disk there, so the local runner reads some failures differently from the sandbox. A command that could not be started, that was killed from outside (as by the system when memory runs out) or that found the disk full is a fault of the machine: the check ends with `VALIDATOR_INTERNAL` and status `error`, and is run again. The local runner cannot tell such a fault from a submission that imitates one: a test that exits with code 137 or prints `No space left on device` ends its check the same way, and in the sim that includes the second check before a merge, which stops the project's merge for the round when it cannot run twice ([devsim.md](devsim.md)). Validation tests that leave no report run once more before the change is blamed. Each command may write 64 MB to its log and its output file together; past that it is stopped and the step fails with `MINER_RESOURCE_LIMIT`. Unlike the sandbox, the local check runs unit tests beside the other static steps and reads the metrics afterwards. A native project's static steps run one at a time, so no step spends its time limit waiting for Cargo's lock on the build directory.

## Native tools

A native project ([D49](decisions/0049-native-tools.md)) has its own steps in `native_steps`: vendoring its crates into `target/native-vendor`, the structure check, metrics, clippy and rustfmt, `cargo test` and the headless binary its validation tests drive, all offline; the release build runs in the winner check. Lockfiles are owner files, so a candidate's tree links the base's vendored crates rather than filling its own. Its interface check and browser tests run in the Playwright project `native`, without a browser and without serving the shell: `tests/harness/native-session.sh` starts one desktop session per worker, with a virtual display, a window manager, the accessibility bus and the test audio devices, and the harness splits the tests between sessions with `--shard`. `SUITE_NATIVE_APP` names the binary the tests launch. The sandbox image holds the session's packages, the libraries the crates build against and the vendored crates. The Docker pipeline in `pipeline.py` does not evaluate native projects yet; the local check does.

## Known limits

- **Similar work in later rounds counts as reuse.** Submissions in the same round are sealed until it closes, so miners who reach the same solution in one round are all its original authors, and none of them is scored down. A submission in a later round that matches an earlier high-scoring one is scored down, even if its author wrote it independently. Coding agents running the same model can converge: in the test corpus, two of three separately written solutions scored 0.67 against each other.
- **Unit tests run beside submitted code.** A submission could tamper with its own unit test results. The metrics and the build leave the build container before any unit test runs, and main's browser tests, the linked-test checks and the browser agent run in separate containers, so tampering cannot change the measured metrics, hide a regression or fake a feature.
- **Memory is not benchmarked.** Benchmarks measure time, fuel and output size, not memory use. Fuel counts instructions, not the time each one takes.
- **Agent accuracy needs a model to measure.** The corpus tests use a scripted model, which checks the harness around the agent but not the agent's judgement. `pytest -m model` measures that once a model is configured.

## Tests

From `subnet/`:

| Command | Runs |
|---|---|
| `uv run pytest` | Unit tests. No Docker needed. |
| `uv run pytest -m docker harness/tests/sandbox` | Sandbox limits, benchmark runners and `serve.sh` with PostgreSQL, against real containers |
| `uv run pytest -m docker harness/tests/corpus` | The Phase 2 exit criteria against the corpus in `harness/tests/corpus`: every gate failing for its intended reason, copies, conflicts, oversized patches and two independent runs agreeing |
| `uv run pytest -m model harness/tests/corpus` | Browser agent agreement with expected verdicts. Needs a model (see [Model](#model)). |
| `uv run pytest -m docker e2e/test_recipes.py` | Each simulated miner's recipe through the full harness: every claimed criterion verified by the stub agent through the real UI. Use `-k <recipe>` for one. |
| `uv run pytest -m full e2e/test_full_loop.py -s` | The round loop on a local chain with the full harness and real PDF toolkit changes ([subnet.md](subnet.md#full-mode)) |

The corpus in `harness/tests/corpus/submissions/` is a set of submissions, each built to pass or to fail one specific check. `base.patch` adds a merge feature and a merge benchmark to the PDF toolkit, and every submission applies on top of it. Each submission has a `change.patch`, a `manifest.yaml` and an `expected.yaml` with the expected status, error code and verified criteria. The tests run them against a throwaway repository made from the working tree, with the scripted model in `model-script.json` in place of a real one and the faster settings in `scoring-fast.yaml`. The oversized patch has no folder: its test makes one in code, larger than `limits.patch_kb` allows.

| Submissions | Built to |
|---|---|
| `good-reorder`, `perf-merge`, `crate-change` | Pass: a feature, a verified 4x speedup, and a Rust change through the crate build, Clippy, `cargo test` and the fuel regression check |
| `broken-reorder`, `inflated`, `weak-tests` | Pass some claims and fail others: a merge that ignores the new order, claims beyond what was built, tests that also pass on main |
| `bad-*` | Fail one gate each: scope, protected file, dependency change, structure, security, types, unit tests, main's browser tests, accessibility |
| `conflict`, `hanging-test`, `memory-hog` | Hit a limit: a rebase conflict, the time limit, the memory limit |
| `copy-reorder`, `indep-1` to `indep-3` | Copy detection: a renamed copy, and three separately written implementations of the same criteria |
