# Evaluation harness

The harness decides how much a submission is worth. It takes a patch and its manifest, applies the patch to main, runs every gate, runs the owner's validation tests on main and on the change, and writes a score report. Validators run it on every revealed submission. Miners run the same code with `miner check` before they submit.

A submission claims nothing. What it adds is measured: the validation tests that fail on main and pass with the change, the benchmarks that got faster, and the metrics that got better. No model takes part ([D58](decisions/0058-public-subnet-validates-with-code.md)).

The code is in [`subnet/harness`](../subnet/harness). The scoring rules are in [scoring.md](scoring.md), and every tunable number is in [`product/scoring.yaml`](../product/scoring.yaml).

## Requirements

- Docker. Every step that runs submitted code runs in a container.
- uv and Python 3.12, for the harness itself.
- Git.

The first run builds the sandbox image from the repository's lockfiles. This takes a while, mostly to compile the wasm-bindgen CLI and to install the browsers. Later runs reuse it until a lockfile changes.

## Commands

Run from `subnet/`:

| Command | Does |
|---|---|
| `uv run miner check --project <project>` | Checks the patch `miner submit` would send for the project, as the coordinator's screen and the validators will: your working tree against main, limited to the project's tool directory. Prints each gate, what the validation tests say and the score. |
| `uv run openware-harness evaluate --patch change.patch --manifest manifest.yaml` | Evaluates one submission and prints its score report as JSON. |
| `uv run openware-harness image` | Builds the sandbox image for the current lockfiles. |

Options of both `miner check` and `openware-harness evaluate`:

| Option | Does |
|---|---|
| `--repo <path>` | Repository to evaluate against. Default: this one. |
| `--main <ref>` | Branch or commit that counts as main. Default: `origin/main` for `miner check`, as for `miner submit`; `main` for `openware-harness evaluate`. |
| `--no-benchmarks` | Skips the benchmarks, for a quicker local check. A speedup is then not measured. |
| `--bench-inputs <dir>` | Hidden benchmark inputs, laid out as `<dir>/<project>/<set>/`. Without it, inputs come from `product/fixtures/<project>/`. |
| `--cache <dir>` | Where base builds are kept. Default: `~/.cache/openware-harness`, or `OPENWARE_HARNESS_CACHE`. |
| `--work <dir>` | Scratch directory for this evaluation. Default: a folder under `work/` in the cache. |
| `--scoring <file>` | Scoring settings to use instead of main's `product/scoring.yaml`. |
| `--evidence-script <file>` | Validation outcomes from markers in the trees instead of the sandbox, for loop tests (see [Modes](#modes)). |

Only `miner check` takes:

| Option | Does |
|---|---|
| `--project <project>` | The project the change is for. Required. |
| `--base <commit>` | The main commit the change was written on. Default: where your branch left main. |
| `--json` | Prints the full score report as JSON instead of the summary. |
| `--save-patch <file>` | Also writes the patch that was checked. |

Only `openware-harness evaluate` takes:

| Option | Does |
|---|---|
| `--context <file>` | Evaluation context: who sent the submission and the earlier submissions to compare it with. Format: [`schemas/evaluation-context.schema.json`](../schemas/evaluation-context.schema.json). |
| `--out <file>` | Writes the report to the file instead of printing it. |

### Settings file

`openware-harness`, `miner` and `openware-updater` read `subnet/.env.local` when they start. Git ignores that file. Copy [`subnet/.env.example`](../subnet/.env.example) to it and fill in what you need. A variable that is already set keeps its value.

## The manifest

Each submission carries a `manifest.yaml`, validated against [`schemas/manifest.schema.json`](../schemas/manifest.schema.json). It names the project, the main commit the change was written on and the score its miner's own check gave:

```yaml
project: press
base_commit: 9f2c1e7
score: 0.8333
```

`miner check` and `miner submit` write it for you from `--project`. The base commit is where your branch left `origin/main`, unless you pass `--base`. Only changes under the project's tool directory are part of the patch, and `miner check` lists the changed paths it leaves out.

## What happens to a submission

Stages run in this order. The first failure stops the evaluation, scores the submission zero and names the reason.

| Gate | Checks | Fails with |
|---|---|---|
| intake | Manifest format, no symlinks, submodules, executable files, binary files, copies or renames | `MINER_MANIFEST_INVALID`, `MINER_PATCH_UNSAFE` |
| rebase | The base commit is one of the last 50 on main, the patch applies to it, it rebases onto main, and every file name holds only letters, digits, dots, hyphens, underscores and `@` | `MINER_BASE_UNKNOWN`, `MINER_PATCH_INVALID`, `MINER_PATCH_UNSAFE`, `MINER_REBASE_CONFLICT` |
| scope | No dependency or protected file changes, and every path is inside the project's tool directory | `MINER_DEPENDENCY_CHANGE`, `MINER_PROTECTED_FILE`, `MINER_SCOPE` |
| lint | Biome | `MINER_LINT` |
| structure | `openware check`, including the reimplementation check and the baseline | `MINER_STRUCTURE` |
| imports | Import rules and the dependency policy | `MINER_IMPORTS` |
| security | `openware check:security tools/<tool>`: the security rules on the submission's tool | `MINER_SECURITY` |
| typecheck, rust-lint | TypeScript, then Clippy and rustfmt when crates change | `MINER_TYPECHECK`, `MINER_RUST_LINT` |
| build | The tool's production build. The shell is protected, so main's build of it is served | `MINER_BUILD` |
| unused-code | knip | `MINER_UNUSED_CODE` |
| unit-tests | The project's unit tests that load a changed file, and `cargo test` when crates change. Only a miner's own check runs them | `MINER_UNIT_TESTS` |
| ratchet | Gated architecture metrics are no worse than on main | `MINER_RATCHET` |
| tests | Every validation test that passes on main still passes with the change. See [Validation tests](#validation-tests) | `MINER_TESTS`, `MINER_PROTECTED_FILE` |
| speed | Nothing: it compares the commands' processor time with main's ([Speed](#speed)) | Never |
| claim | The score is not further below the one the manifest claims than `claims.tolerance`, in a second evaluation either. That one runs on the base commit when main has changed for the project since ([scoring.md](scoring.md#claims)) | `MINER_CLAIM` |
| benchmarks | No benchmark of the project is slower, uses more fuel or produces larger output by more than 5%, and no fuel benchmark prints a different result | `MINER_REGRESSION`, `MINER_TIMEOUT` |

Who runs which:

| Who | Runs |
|---|---|
| The coordinator's screen | intake, rebase and scope, on every submission: seconds each |
| Each validator | Everything but unit-tests and the winner check, on the submissions that can win ([scoring.md](scoring.md#claims)) |
| The merge check, on a round's winner | Everything but unit-tests, speed and claim, on main as it is then |
| `miner check` | Everything but the winner check |

lint, structure, imports, security and typecheck only read the tree, so they run side by side. The first of them in the table's order that failed is the one reported. The security scan and the structure rules that judge a file by itself look only at the files the change touches, as the others have not changed since they passed. The import rules and knip look only at the submission's tool.

After the gates, the harness works out the value and the score ([Value and score](#value-and-score)). The merge queue runs one more gate, `winner-check`, on a round's winner ([Modes](#modes)).

A step that runs over its time limit fails with `MINER_TIMEOUT`, and so does a submission whose steps together take longer than `limits.submission_seconds` in [`product/scoring.yaml`](../product/scoring.yaml). It is not tried again. Building main and running main's own validation tests do not count towards the total, nor do the winner check's own runs. A step that runs out of memory or disk fails with `MINER_RESOURCE_LIMIT`.

unused-code and unit-tests are the two build steps that load or run code the submission wrote: knip loads what a tool's files configure, and the unit tests are the submission's own. They run last in the build container. The metrics and the build output are taken out of the container before them, so nothing a unit test does can change what the ratchet measures or what the later stages use. Of what a step prints, the harness keeps the last 64,000 characters, however much it printed.

### Scope

A submission may change anything in its project's tool directory, `tools/<tool>/`, including code other miners wrote ([D45](decisions/0045-claims-change-any-tool-code.md)). What a change could break is measured by the later gates: every validation test that passes on main must still pass, and no benchmark may get more than 5% slower.

The tool's own browser tests in `tools/<tool>/tests/e2e/` may be added, changed and deleted freely, whoever wrote them. The harness never runs them, and the type check leaves them out, so no merged test can keep later work from merging.

Protected files never change: every `package.json`, `Cargo.toml` and lockfile, `pnpm-workspace.yaml`, `vendor/`, TypeScript, Vite, Biome, Clippy and CI configuration, `structure.yaml`, `structure-baseline.yaml`, and everything under `apps/`, `packages/`, `services/`, `subnet/`, `product/`, `schemas/`, `scripts/`, `infra/`, `tests/` and `tools/*/bench/`.

No path may be, or lie in, a folder named `node_modules`, `dist`, `pkg`, `target`, `vendor`, `.git` or `.turbo`, at any depth (`MINER_PROTECTED_FILE`). Those names hold installed and built files: the structure check and the security scan skip them where the build tools put them, directly in a tool or a crate ([docs/structure.md](structure.md) lists the places), the linter skips `dist` and `pkg` wherever they are, and a tool's installed packages are links into owner code. This also rules out a source folder with one of those names, such as a Rust module folder `target`: the names are kept for installed and built files everywhere, so no check has to tell the two apart. A file with exactly one of those names, such as `tools/<tool>/dist`, is refused because the built base holds a folder there. A file may still be named `dist.ts` or `target.rs`. When the candidate's tree is laid out, a path that a link in the workspace leads somewhere else is refused as well, and so is a file where the workspace holds a folder (`MINER_PATCH_UNSAFE`).

The files a change touches are the ones git lists between main and the rebased change, never what the patch's text says. The merge checks the names once more before it pushes.

### Ratchet

`openware metrics` measures each tool on main and on the candidate. The metrics listed under `ratchet.gated` in `product/scoring.yaml` must not get worse: duplicated lines, import cycles and baseline entries. The others (largest file, deepest import chain, exports in `shared/`, average complexity) grow with almost any new feature, so they are measured and reported but fail nothing.

## Validation tests

The owner writes one test per spec criterion and one per bug, titled with its id, in the project's validation folders (`tests/validation/<project>` unless [`product/projects.yaml`](../product/projects.yaml) names others). A test opens files in the tool's headless session, runs the commands the spec lists and checks the state and the saved file. It runs in Node. No browser runs and nothing is clicked. [validation.md](validation.md) describes the session, the spec's part and how the tests are written.

The harness runs the project's tests twice: on main and on the candidate, each in a container of its own. Main's outcomes are kept per commit, so most evaluations run only the candidate's.

Two things keep a run short:

- **One start.** A browser tool is built once per run into a single file (`tests/harness/headless-build.ts`), and one process of it serves up to 20 test files. Loading a tool from its sources for each test file took most of a run. If the tool cannot be built that way, the tests load its sources.
- **Bad input where it changed.** The bad-input tests try every command of a tool, which takes longer than all others together. An evaluation runs those of the commands in the features the change touches, and the merge check runs all of them.

| Outcome on main | Outcome on the candidate | Means |
|---|---|---|
| failed | passed | The change newly meets the criterion, or fixes the bug |
| passed | passed | Nothing changed for this test |
| passed | failed | The change broke it. The test runs once more, and the submission fails with `MINER_TESTS` only if it fails again |
| failed | failed | The criterion or bug is still open |

A test that passes only on the second run is marked `flaky` in the report and counts as passed. A test the owner's code skips, as a bad-input test does when the tool answered but slowly, fails nothing.

A candidate whose tests run over their time limit (`validation` in `limits.step_seconds`) fails with `MINER_TIMEOUT` and is not run again, one that uses up the container's memory fails with `MINER_RESOURCE_LIMIT`, and one whose run leaves no report fails with `MINER_TESTS`. The same on main is main's own fault: the evaluation ends with `VALIDATOR_BASE_BROKEN` and no outcome is kept. When main ran over the limit, the project's other evaluations on that commit end the same way for an hour without running it again.

Nothing a miner writes decides anything here. The tests are the owner's, and a submission cannot change them: `tests/` is protected.

## Speed

The harness compares how much processor time each command of the tool takes on main and on the candidate ([D78](decisions/0078-speed-of-commands.md)). `tests/harness/speed.ts` reads it from the system, about the tool's process and from outside it. A command's share lasts until the next command starts, so work put off until later still counts. The tool's start is counted apart.

1. **One run each.** The readings come from the validation tests and the project's speed tests, `tests/speed/<project>.test.ts`, which run the tool's commands on large files. Only tests that pass on both sides count, and only commands with a run of at least `min_ms`. Main's readings are kept with its outcomes. Main runs twice for them, the second time from the last test file to the first, and the lower reading counts, as a command is slow the first time a process runs it.
2. **A suspicion.** A single run is not exact. A command that looks 1.1 times faster is looked at again. A miner's own check also looks again at one that looks 1.5 times slower. A slower command changes no score, so a validator does not spend time on it.
3. **Repeated runs.** The test in which each such command takes most runs again on main and on the candidate, in turns, in one container. After two runs each, the commands whose difference has gone are dropped, and the rest are measured afresh, `runs` times each or until `max_seconds` have passed in all. They stop early once four runs show less than most of the speedup that counts.
4. **The result.** A command is faster when its median is at least `min_speedup` times lower at `max_p_value`, and the runs as a whole gained at least half of that. A command that takes `report_slowdown` times longer, and at least `min_ms` more, is only reported: a feature that is now complete, or safer, may have more to do. The limits on a test and on a submission still stop one that hangs.
5. **A miner's own check asks for more.** It counts a command only when that takes 1.5 times `min_ms` and gets 1.1 times faster than `min_speedup` asks. Machines differ, and a speedup that only just counts on one may not count on another, which would make an honest claim false. A validator can still find such a speedup and count it.

The settings are in `perf.commands` in [`product/scoring.yaml`](../product/scoring.yaml). The report lists every command that was measured again in `benchmarks`, with the metric `cpu ms`, and those that count in `perf`. The speed tests must keep passing like validation tests, but stand for no criterion. The merge check does not compare speed again.

To add a speed test, open or make a large file with the helpers of the project's validation tests, run the command, and check only that it did its work. It should take a few seconds at most: every evaluation runs it.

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
| `playwright` | Blocks wrapped in `measure()` from `@openware/e2e`, and output sizes passed to `recordSize()` |
| `fuel` | The fuel of a Rust program (`crate`, `bench`): the number of WebAssembly instructions it runs after its setup. See [Fuel](#fuel). |
| `command` | A command run through Hyperfine from the tool directory, with `{input}` replaced by the input path |

Base and candidate builds run side by side in one container. Timed runs alternate: Playwright runs alternate run by run, Hyperfine runs in blocks of 5. There are 5 warm-up runs and 30 measured runs per side. Inputs are picked from the input set with the main commit as the seed, so every validator picks the same files and the picks change with every merge.

A benchmark that fails on main is skipped. A benchmark that runs on main but fails on the candidate is a regression. For a Playwright benchmark the runs are chained, so the first run that fails ends it, and the side of that run decides which of the two it is, also when it failed in a warm-up run before anything was measured.

A step that runs over the benchmark time limit ends the container, so no further benchmark is measured in that evaluation. A command or fuel step that runs over on the candidate is a regression, and one that runs over on main is skipped like any other failure there. A Playwright benchmark runs both builds in one step: when that step runs over the limit, the submission fails with `MINER_TIMEOUT`.

### Fuel

Rust benchmarks count fuel instead of timing ([D46](decisions/0046-rust-benchmarks-count-fuel.md)), so every validator gets the same number from one run on each side. The program is a `[[bench]]` target of the crate with `harness = false` and a `path` into `tools/<tool>/bench/`. It gets the input paths as arguments, does its setup, returns when `OPENWARE_SETUP_ONLY` is set, then runs the work and prints what must stay the same:

```rust
fn main() -> std::io::Result<()> {
    let data: Vec<u8> = (0..1_000_000_u32).map(|i| (i % 251) as u8).collect();
    if std::env::var_os("OPENWARE_SETUP_ONLY").is_some() {
        return Ok(());
    }
    let checksum = adler32(black_box(&data));
    writeln!(std::io::stdout(), "{checksum}")
}
```

The harness builds it for `wasm32-wasip1` in the release profile, lets `wasm-opt` turn bulk memory copies and fills into loops so they cost fuel by size, and runs it under wasmtime twice: with `OPENWARE_SETUP_ONLY` and without. The fuel of the work is the difference. WASI's random numbers and clocks are fixed, so Rust's `HashMap` and anything reading the time behave the same in every run. If the candidate prints something different from main, the benchmark is a regression. Setup should not call the crate being measured, or a change could move work into it.

## Copy detection

The harness fingerprints the source lines a submission adds, using winnowing over a normalised token stream: formatting, comments and identifier names are removed first. Test files and stylesheets are left out, because their shape is mostly shared boilerplate. What is a test follows from its place, as in [`structure.yaml`](../structure.yaml), never from a word in its name. Code already on main is excluded.

Only submissions scoring at least 0.5 are checked, and only against submissions from other coldkeys that scored at least 0.5 in an earlier round within the last 24 hours, or claimed to and were never tested. Submissions in the same round are never compared: miners who reach the same solution in one round are all its original authors.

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
value = similarity multiplier x quality x sum of what the change adds
submission score = value / (value + 20)
```

What a change adds is measured, not claimed:

| Adds | Counts when | Worth |
|---|---|---|
| A feature | Every criterion of the feature passes on the candidate, not every one passed on main, and every feature it depends on is complete | `feature_base / priority`, or the spec's `weight` |
| A bug fix | The bug's validation test fails on main and passes on the candidate | `bug_severity[severity]` |
| A speedup | A benchmark that is one of the spec's performance targets is at least 1.05 times faster on every input, each significantly | `perf_rate x log2(speedup) x usage_weight` |
| A faster command | It takes at least 1.25 times less processor time than on main ([Speed](#speed)) | `perf_rate x log2(speedup) / priority`, once per feature |
| Maintenance | `openware metrics` shows duplicated lines removed or baseline entries cleared | A rate per line and per entry, up to `maintenance_cap` |

A feature with only some of its criteria met is worth nothing yet ([D43](decisions/0043-features-count-when-complete.md)), and neither is a feature completed before one it depends on ([D47](decisions/0047-priority-groups-and-dependencies.md)). The report lists both, so a miner sees what is missing.

Quality runs from 0.5 to 1.0. It has one component, complexity: 1 less the share of the functions the change adds or modifies whose cognitive complexity is over `quality.complexity_limit` (8). A change that adds no function over the limit has quality 1.0. Duplicated code is not a component, because the ratchet already refuses any increase.

The similarity multiplier is described under [Copy detection](#copy-detection).

## Score report

Every evaluation produces one report, validated against [`schemas/score-report.schema.json`](../schemas/score-report.schema.json):

| Field | Holds |
|---|---|
| `status` | `scored`, `failed` (a `MINER_*` error, score 0) or `error` (a `VALIDATOR_*` error: an infrastructure fault, for which nobody is penalised) |
| `gates` | Every gate in order, with its result, error code and time |
| `tests` | Every validation test: its file, its title, the spec id it stands for, its outcome on main (`base`) and on the candidate, and the end of its failure message |
| `criteria` | The criteria whose test fails on main and passes on the candidate |
| `features`, `bugs` | The features the change completes and the bugs it fixes, each with its value |
| `perf`, `maintenance` | The measured speedups and tidying that count, each with its value |
| `benchmarks`, `metrics` | Every benchmark measurement, and the tool's metrics on main and on the candidate |
| `quality` | The factor, its components and their details: the functions over the complexity limit, the features that are not complete yet and the features that wait on another |
| `similarity` | The score, the multiplier and the submission it matched |
| `raw_value`, `value`, `submission_score` | The sum of what the change adds, that sum times quality and the multiplier, and the score |
| `fingerprints` | What later submissions are compared against |
| `winner_check` | Merge mode only: the result of the winner check, its issues, the severity of the worst one and the penalty |

## Error codes

`MINER_*` codes are the submission's fault and score it zero. `VALIDATOR_*` codes are infrastructure faults: `VALIDATOR_DOCKER`, `VALIDATOR_REPO`, `VALIDATOR_BASE_BROKEN` (main itself does not build, or its own tests or interface check do not run), `VALIDATOR_CONFIG` and `VALIDATOR_INTERNAL`. `VALIDATOR_MODEL` and `VALIDATOR_MODEL_BUDGET` belong to the owner's AI model: the security review at the end of the winner check, which validation never runs. The full list is in [`errors.py`](../subnet/shared/src/openware_shared/errors.py).

## Sandbox

- **Image.** One image per set of lockfiles, built from pinned base images. It holds Node, pnpm with a prefetched package store, Rust with the WebAssembly targets and the wasm-bindgen CLI, Chromium, Firefox and WebKit, Hyperfine, PostgreSQL and the harness's Python runtime.
- **Serving a build.** `tests/harness/serve.sh` serves the shell and the tools through the platform's local server (`services/platform/src/local/server.ts`), with real accounts. The first call in a container starts PostgreSQL from a cluster made when the image was built, copied to `/tmp` and listening only on a socket there. Each served shell gets its own empty database, which the server migrates ([D41](decisions/0041-accounts-in-the-harness.md)). Cloud file contents stay in memory and usage events are dropped. Containers map `app.localhost` to 127.0.0.1, so requests that Playwright sends from Node reach the shell too. Only benchmarks with the `playwright` runner and the winner check serve a build.
- **Base build.** Main is installed and built once per commit, and the result is cached. Every container mounts its dependencies read-only. Main's own validation outcomes are cached per commit, project and image too, but only from a run that reached its end: one that ran over its time or left no report fails the evaluation with `VALIDATOR_BASE_BROKEN` and is run again by the next. A whole interface run on main is kept the same way.
- **Disk.** A built base takes one to five gigabytes and a sandbox image several. When a new main commit is cloned, only the ten bases asked for last stay in `cache/bases`, and any asked for in the last six hours, which may still be in use; a removed one that is asked for again is cloned and built again. A base whose files cannot be removed is left for a later clone and fails nothing. When a new image is built, only the three newest `openware-harness` images stay.
- **Containers.** Each stage runs in a fresh container: one builds and checks the candidate, one runs main's validation tests when none are kept, one runs the candidate's, one more runs again the tests that failed, and one runs benchmarks. The winner check adds one for main's interface run when none is kept, and one for the winner's. Containers that only run or serve built tools leave out the vendored Rust crates, which only Cargo builds and fuel benchmarks need.
- **Text from the sandbox.** Submitted code can print anything. NUL and half surrogate pairs, which neither Postgres nor a signed record can hold, become `\ufffd` in every report and error message, and an evaluation always ends in a report.
- **Isolation.** No network, read-only root file system, all Linux capabilities dropped, no privilege escalation, a non-root user, and limits on memory, CPU, processes and time. Each workspace lives in a size-limited in-memory file system, so the disk limit is exact.
- **Harness source.** Fuel benchmarks run the harness's own Python code in the sandbox. It is copied under the cache first, so the Docker daemon can mount it even when the harness itself runs in a container ([subnet.md](subnet.md#running-in-a-container)).
- **Leftovers.** The harness removes each container when its stage ends. One that a killed harness left running, for example when a validator is restarted in the middle of an evaluation, is removed by the next evaluation in the same work directory, before it starts: containers carry the label `openware-owner`, a digest of the work directory they belong to, next to `openware-harness=1`. A base build's container carries the digest of the base's cache folder and is removed before that base is built again. Whatever is never reached this way ends by itself after 24 hours.
- **A container that is gone.** A step that fails while its container is no longer running, as after a restart of the Docker daemon, is reported as `VALIDATOR_DOCKER`, not as the step's failure. A step that ends with exit code 137 is the exception: that is how a step ends that was killed together with its container, which submitted code can bring about by using up the container's memory, so it fails with `MINER_RESOURCE_LIMIT` as any other step that ran out of memory, and as after a timeout nothing more runs in that container.

Limits are in the `limits` block of `product/scoring.yaml`.

## Modes

Each report records its mode in `harness.mode`.

| Mode | Used by | Runs |
|---|---|---|
| `full` | Validators, `miner check` | Every gate, then value and score. Validators leave out unit-tests |
| `screen` | The coordinator's screener | Intake, rebase and scope. Nothing is built or run. |
| `merge` | The coordinator's merge queue | Every gate but unit-tests, with all bad-input tests, on the winner rebased onto current main, then the winner check. No scoring, which validators have already done. |
| `scripted` | Loop tests and the end-to-end test | Intake, rebase, scope, value, similarity and scoring as usual, but no sandbox stage runs: validation outcomes come from markers in the trees |

### The winner check

In `merge` mode the last gate is `winner-check`. The built winner is served in the sandbox and the owner's interface check and accessibility spec run against it in Chromium, Firefox and WebKit and on [a phone](validation.md#on-a-phone). It uses the controls the change can have broken ([what a winner is checked for](validation.md#what-a-winner-is-checked-for)), and main runs only the tests with a problem on the winner, to say what is new. [validation.md](validation.md#the-winner-check) lists what the check uses and how an issue gets its severity. When that run finds nothing new, two more runs follow, each in a container of its own: the winner's newly passing validation tests with a new seed, and the project's [damaged-file tests](validation.md#damaged-file-tests). Main runs the damaged-file tests only when the winner fails one, and the tests it does not pass itself are kept in `cache/bases/<commit>/damaged/<project>.json`. When nothing was found and the harness config has an AI model, the change is security reviewed last ([`review.py`](../subnet/harness/src/openware_harness/review.py)): its high and critical findings are issues, and the whole review goes to `security-review.json` in the evaluation's work directory, beside the report, for the coordinator to keep.

| Result | Report | What the merge queue does |
|---|---|---|
| No new issue | `status: scored`, `winner_check.status: passed` | Merges the winner |
| A new issue | `status: failed` with `MINER_WINNER_CHECK`; `winner_check` holds the issues, the severity of the worst one and its penalty | Does not merge it, records the penalty and checks the next best submission |
| The check could not run, on main or on the winner | `status: error` with `VALIDATOR_BASE_BROKEN`, `VALIDATOR_DOCKER` or `VALIDATOR_INTERNAL`, or `VALIDATOR_MODEL` when the AI model cannot be reached or gives no valid reply | Runs the check once more. If it cannot run then either, the project merges nothing that round and nobody is penalised |

A failure in the check runs once more before it counts, and one more time when main passes the test. A winner's run that is stopped at the time limit (`interface` in `limits.step_seconds`) is an issue of medium severity. Main's own run stopped at the limit, or ended before any test ran, is no baseline: the check then counts as one that could not run.

The whole check, every control in every browser, runs on main itself once a day before a scheduled promotion (`interface_problems` in [`pipeline.py`](../subnet/harness/src/openware_harness/pipeline.py)), and is kept for that commit.

### Scripted evidence

Scripted mode exists so the round loop can be tested in seconds. Never use it in production. A spec id passes on a tree when a source file of the project's tool holds the line `// meets: <id>`, so main's outcomes follow what merged. A change whose added lines hold `// winner-issue: <severity>` fails the scripted winner check with that severity. The evidence file can name ids that fail whatever the trees say:

```json
{"failing": ["example.convert.two"]}
```

## Without Docker

`openware_harness.local` runs the harness's gates without Docker, for the [development sim](devsim.md). Its validator and its miners call the same `run_check` with the same commands. The steps come from `candidate_steps` in `gates/build.py`, which holds each step as argument lists: the Docker path renders them as one bash script, and the local runner runs them without a shell, so they also run on Windows. A submission cannot change the shell, so neither path builds it for one; the sim's full test does. The local check runs the same validation tests and scores them the same way. It leaves out copy detection and benchmarks and counts no speedup or maintenance value, and it reads its quality weights from `product/devsim.yaml`. On the sim's server, `openware_harness.local.sandbox` runs each command as an unprivileged user with no network, in namespaces of its own ([devsim.md](devsim.md#sandbox)); a miner's own check runs commands as the miner.

Nothing limits a step's memory or disk there, so the local runner reads some failures differently from the sandbox. A command that could not be started, that was killed from outside (as by the system when memory runs out) or that found the disk full is a fault of the machine: the check ends with `VALIDATOR_INTERNAL` and status `error`, and is run again. The local runner cannot tell such a fault from a submission that imitates one: a test that exits with code 137 or prints `No space left on device` ends its check the same way, and in the sim that includes the second check before a merge, which stops the project's merge for the round when it cannot run twice ([devsim.md](devsim.md)). Validation tests that leave no report run once more before the change is blamed. Each command may write 64 MB to its log and its output file together; past that it is stopped and the step fails with `MINER_RESOURCE_LIMIT`. Unlike the sandbox, the local check runs unit tests beside the other static steps and reads the metrics afterwards. A native project's static steps run one at a time, so no step spends its time limit waiting for Cargo's lock on the build directory.

## Native tools

A native project ([D49](decisions/0049-native-tools.md)) has its own steps in `native_steps`: vendoring its crates into `target/native-vendor`, the structure check, metrics, clippy and rustfmt, a compile for `wasm32-unknown-unknown`, which shows that the tool still runs in a browser ([D69](decisions/0069-native-tools-in-the-browser.md)), `cargo test` and the headless binary its validation tests drive, all offline; the release build runs in the winner check. Lockfiles are owner files, so a candidate's tree links the base's vendored crates rather than filling its own. Its interface check and browser tests run in the Playwright project `native`, without a browser and without serving the shell: `tests/harness/native-session.sh` starts one desktop session per worker, with a virtual display, a window manager, the accessibility bus and the test audio devices, and the harness splits the tests between sessions with `--shard`. `OPENWARE_NATIVE_APP` names the binary the tests launch. The sandbox image holds the session's packages, the libraries the crates build against and the vendored crates. The Docker pipeline in `pipeline.py` does not evaluate native projects yet; the local check does.

## Known limits

- **Similar work in later rounds counts as reuse.** Submissions in the same round are sealed until it closes, so miners who reach the same solution in one round are all its original authors, and none of them is scored down. A submission in a later round that matches an earlier high-scoring one is scored down, even if its author wrote it independently. Coding agents running the same model can converge.
- **Validation tests run apart from submitted code.** A browser tool's headless session runs in a Node process of its own under Node's permission model, so the tool's code cannot reach the test runner, the results or the report ([validation.md](validation.md#the-headless-session)). The tests run in a container of their own, after the metrics and the build have left the build container, and the import rules and the security scan limit what a tool's code may load.
- **Unit tests run beside submitted code.** A submission could tamper with its own unit test results. That decides nothing: the unit tests carry no value, and the validation tests run in separate containers.
- **Memory is not benchmarked.** Benchmarks measure time, fuel and output size, not memory use. Fuel counts instructions, not the time each one takes.
- **Benchmarks with the `playwright` runner drive a browser.** Validation tests run no browser, but a project that has such a benchmark still runs Chromium for it in every evaluation.
- **Native projects.** The Docker pipeline does not evaluate native projects yet; the local check does ([Native tools](#native-tools)).

## Tests

From `subnet/`:

| Command | Runs |
|---|---|
| `uv run pytest` | Unit tests. No Docker needed. |
| `uv run pytest -m docker harness/tests/sandbox` | Sandbox limits, benchmark runners and `serve.sh` with PostgreSQL, against real containers |
| `uv run pytest -m docker harness/tests/corpus` | The corpus below through the real sandbox: every gate failing for its intended reason, a copy scored down, a winner check that passes and one that fails, and two independent runs agreeing |
| `uv run pytest -m docker e2e/test_recipes.py` | Each simulated miner's recipe through the full harness: the validation tests newly pass for the criteria the recipe meets, and one winner goes through the winner check in every browser. Use `-k <recipe>` for one. |
| `uv run pytest -m full e2e/test_full_loop.py -s` | The round loop on a local chain with the full harness and real PDF toolkit changes ([subnet.md](subnet.md#full-mode)) |

The corpus in [`harness/tests/corpus/cases.py`](../subnet/harness/tests/corpus/cases.py) is a set of submissions, each built to pass or to fail one specific check. A case is a sample change from `e2e/submissions/`, or a small change to the example crate, with one defect added. The tests build each case against a throwaway repository made from the working tree, whose main already holds the workspace sample, and use the faster settings in `scoring-fast.yaml`.

| Cases | Built to |
|---|---|
| `good`, `partial`, `faster`, `crate-change` | Pass: a feature its validation tests complete, part of a feature (worth nothing), a measured speedup of a performance target, and a Rust change through the crate build, Clippy and the fuel regression check |
| `bad-*` | Fail one gate each: scope, protected file, dependency change, structure, security, types, unit tests, a validation test that passes on main |
| `hanging-test`, `memory-hog` | Hit a limit in their own unit tests, in a miner's check: the time limit, the memory limit |
| `copy` | Copy detection: the `good` change under other names |
| `bad-a11y` | Fail the winner check: a new accessibility violation, which validation does not look for |
