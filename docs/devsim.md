# Development sim

The development sim runs the development process on one server, without the chain, wallets, coordinator or Docker sandbox. The owner writes the spec, the validation tests and the docs; miners push changes during a round; the validator checks every change with fixed, deterministic rules and code tests; the owner's winner check runs the interface on the best one, which then merges into staging; the owner promotes staging to production. Validation and scoring use no AI. Hardening and security are out of scope.

The code is in `subnet/devsim` (the server, validator and owner commands) and `subnet/harness/src/suite_harness/local` (the check that the validator and miners both run). The decision records are [D42](decisions/0042-development-sim.md) and [D50](decisions/0050-validation-runs-code.md); [validation.md](validation.md) covers the validation tests, the headless session and the winner check.

## Rounds

Each project has its own rounds, on its own clock, so a project never waits for another project's evaluation or tests. A project's rounds run one after another:

1. **Open.** The base is the head of `staging`. A project's round opens once its results on that base are ready (see below), so miners see which criteria are met and which are open from the start.
2. **Close.** At the closing time, or when the owner closes it, the project's miner refs are moved to `refs/devsim/rounds/<id>/` in one transaction, where `<id>` is the round's id. Each ref whose commit is not the base itself is one submission. The submissions are recorded, and the round moves on, in one step from those frozen refs, so a close that was cut short is done again with the same submissions. Pushes for the project are refused until its next round opens.
3. **Evaluate.** Submissions are checked one at a time. Submissions with the same tree are checked once and share the report.
4. **Merge.** The best submission goes through the owner's winner check (below) and, if it passes, merges into `staging`, and staging is published. One that fails is not merged, loses the penalty of its worst issue from its score, and the next best goes through the check. The project's next round opens once its results on the new staging head are ready.

A round with no submissions ends at once, and the project's next round opens on the staging head. Each project numbers its rounds from 1: pages and the API name a round by its project and number, as in `/rounds/audio-editor/3` and `/api/rounds/audio-editor/3`. Every round also has an id, unique across the sim, which submissions, merges and frozen refs use; the API shows it as `id`, and a submission's round as `round` (its number) and `round_id`. The round length is `round.length_minutes` in `product/devsim.yaml`, or `--round-minutes`, the same for every project.

Opening and closing rounds runs on its own thread. Evaluations, winner checks and base preparations run one at a time on the worker thread, so builds and test runs never compete for the server's CPUs or ports. One project's evaluation can wait behind another project's preparation, but no round opens or closes late because of it.

Stopping the sim ends the commands of the work in progress. What that work reports is not a result: an evaluation is queued again, a round's merge and winner check run again, and a base or a package is prepared again at the next start. A merge that runs again takes up what the earlier run recorded: a project that already merged in the round merges nothing more, and a winner check that failed on the same staging head stands, with its one penalty. An owner update that is queued, or was being prepared, is kept in `pending-update.json` in the data folder with the tests it retires and the tools it resets, and is applied at the next start.

A round's merge that ends in an error of the server's own, such as a full disk, is tried once more after the worker's 30-second pause. If it fails again the round ends without a merge, so other rounds are not held up; the reason is a notice on the rounds page and the owner page, as for a second check that cannot run (below).

A winner was checked on the staging head of its evaluation. If staging moved since, it is checked again on the new head, unless staging moved only in other projects' files. Then its commit is moved onto the new head as it is. A second check that cannot run, such as one whose base does not build, runs once more; if it cannot run then either, nothing merges that round, as when the winner check cannot run. The winner check's reason is on the submission's page. The second check's reason is a notice on the rounds page and the owner page, which stays until a later round of the project comes to its merge or the sim restarts; it is in the log too.

Rounds from before each project had its own were shared by every project. Their `project` is empty, they keep their own numbers as shared rounds (`/rounds/shared/<n>`), and their numbers are their ids. When the server first starts with per-project rounds, an open shared round closes at once, and the projects' own rounds open after it is evaluated. Project rounds numbered across every project, by the version before each project counted its own, are numbered again from 1 in each project the first time the server starts; their ids keep the old numbers.

### Preparing a base

The server prepares each project's results on a base once, and keeps them in `cache/bases/<commit>/projects/<project>.json`:

1. **Reuse.** If an earlier staging commit back to the project's last base has its results, and nothing since changed the project's tool, validation tests or spec, or anything shared, those results stand. Other projects' files, `subnet/` and `docs/` are not read by any check, so changing them leaves the results as they were. A folder of validation tests that two projects share, such as `tests/validation/audio`, belongs to both. Reuse takes no build and no test run, so a project's next round opens at once after another project's merge or an owner update to the miner.
2. **Build.** Otherwise it installs dependencies and builds the shell and the sim's tools. A native tool's headless binary is built only for its own project, so a miner needs no Rust toolchain to check a browser project.
3. **Static steps.** It runs the check's static steps for the project: lint, structure, imports, unused code, security, types and unit tests. If one fails, every submission would fail it with a miner's error code, so the base counts as broken (`VALIDATOR_BASE_BROKEN`). The project's next round does not open, and it is not tried again until staging moves. The reason is in `cache/bases/<commit>/failed-<project>.txt` and on the rounds page. A native tool's static steps run one at a time, because Cargo locks the build directory its lint and unit tests share.
4. **Validation tests.** It runs the project's validation tests against the tool's headless session. A criterion is met when its test passes.

A step the server itself kept from running says nothing about the commit: a command that was killed, such as by a restart, could not be started or found the disk full, or a native tool's crates that could not be fetched. The base then fails with `VALIDATOR_INTERNAL`, nothing is written to `failed-<project>.txt`, and the preparation is tried again after 5 minutes, twice; the rounds page says so. If it still fails, the project waits for staging to move or for a restart, as with a broken base. A native tool that does not compile is not a broken base: its headless binary is recorded as not built and its validation tests fail, which is work for miners. A build that was stopped or ran over its time is not recorded that way, nor is one whose compiler the system killed, as it does when memory runs out.

Results from before validation ran code tests are not read, so each project's first base after the change is prepared again.

## Submitting

Miners push a commit to `refs/heads/miners/<miner>/<project>` over git smart HTTP. The last commit there at closing time is the submission; `git push --force` replaces it during the round. A miner can push only to its own refs, only for a project of the sim, and only while that project's round is open. Miners cannot fetch each other's refs: the repository is served through git's smart protocol only, which lists a miner no ref but `staging`, `production` and, for a push, its own, and it answers in the protocol's first version, which hands out no commit that is asked for by its hash. So fetch `staging` by name. A git request longer than the repository accepts for a push (`receive.maxInputSize`, 16 times `limits.patch_kb`) is refused with status 413, and the server runs 8 git requests at a time; more wait their turn. A request whose client goes away gives its turn back at once: its git process is ended, and one that was still waiting starts none. A git request is ended after an hour.

Every request needs an owner or miner token: JSON routes take `Authorization: Bearer <token>`, git takes the same header or HTTP Basic with the token as the password, and the results pages take a session cookie from the sign-in page. A session lasts 30 days. A request that changes something with only the cookie, such as an owner's button, is refused with status 403 when a browser sends it from another site's page; requests with a token in the `Authorization` header are not affected.

## The check

`run_check` in `suite_harness.local.check` is the check. The validator and the miner's local check call it with the same commands in the same order:

| Gate | What it checks | Error code |
|---|---|---|
| scope | The patch changes only `tools/<project>/`, no dependency, protected or binary file, no path in a folder for installed or built files such as `node_modules` or `dist` ([harness.md](harness.md#scope)), at most `limits.patch_kb` KB. The number of changed lines has no limit. | `MINER_SCOPE`, `MINER_PROTECTED_FILE`, `MINER_DEPENDENCY_CHANGE`, `MINER_PATCH_UNSAFE`, `MINER_PATCH_TOO_LARGE` |
| lint, structure, imports, unused-code, security, metrics, typecheck, unit-tests | Biome, the structure checker with the style rules, import rules and dependency policy, knip, the static security scan, metrics, `tsc`, Vitest. They run in parallel, a native project's one at a time, as when its base is prepared, and all of them run even when one fails. | `MINER_LINT`, `MINER_STRUCTURE`, `MINER_IMPORTS`, `MINER_UNUSED_CODE`, `MINER_SECURITY`, `MINER_TYPECHECK`, `MINER_UNIT_TESTS` |
| build | The tool builds within its bundle budget; a native tool builds its headless binary. | `MINER_BUILD`, `MINER_BUNDLE_BUDGET` |
| ratchet | The gated architecture metrics are not worse than on the base. | `MINER_RATCHET` |
| tests | The project's validation tests in Node against the tool's headless session, with no browser ([validation.md](validation.md)). Every test that passed on the base still passes; one that fails runs once more and counts as failed only if it fails again. Newly passing tests decide which criteria and bugs the change meets. | `MINER_TESTS`, `MINER_TIMEOUT`, `MINER_PROTECTED_FILE` |

A miner runs the same check on its own machine before pushing. The commands are argument lists without a shell, so the check runs on Windows, macOS and Linux.

### Existing browser tests

Files under `tools/<project>/tests/e2e/` that exist on the base record merged behaviour, and the winner check expects their tests to keep passing. A change may rewrite or delete such a file only in a feature directory where it also makes one of that feature's validation tests newly pass, a criterion or a bug, so the owner's tests take precedence over a miner's. Any other change to these files fails with `MINER_PROTECTED_FILE`. The owner can also retire a test with `update --retire`.

## Mining

The default miner is `agent-miner` in `subnet/agent-miner`. It runs a coding agent, either a model API (Anthropic, or any OpenAI-compatible endpoint, with its own tool loop) or a command-line agent such as Claude Code, then the check above, gives failures back to the agent, and pushes the best passing state to the miner's ref while the project's round is open. It follows each project's rounds separately. [The miner guide](guides/devsim-miner.md) covers setting it up on a PC or in Docker.

## Score

A feature is complete when the validation test of every one of its criteria passes. A change counts the features it completes, those complete on the candidate but not on the base whose dependencies are all complete on the candidate, and the bugs whose validation test newly passes ([D47](decisions/0047-priority-groups-and-dependencies.md)):

```
V       = feature_base / priority for each newly completed feature (or the spec's weight)
        + bug_severity of each newly passing bug
quality = scoring.quality.min + (1 - min) x the weighted mean of the quality components
value   = V x quality
score   = value / (value + score.half_value)
```

The quality components each run from 0 to 1, where 1 means no problem:

| Component | Measured by |
|---|---|
| complexity | The functions the change adds or modifies (those holding an added line), with their cognitive complexity from `suite metrics`, in TypeScript and in Rust: 1 less the share of them above `complexity_limit`. It depends only on the change, not on the size or history of the base. |
| tests | Of the completed features and fixed bugs, the share whose feature directory `tools/<project>/src/features/<feature directory>/` (for a bug, its feature's) gains or changes one of the miner's own unit test files, which the unit test step has run |

Duplicated code is not a quality component: the ratchet already fails any increase in duplicated lines. Accessibility needs a browser, so the winner check covers it. The weights and `complexity_limit` are in `product/devsim.yaml`. Any gate failure scores 0.

A feature with only some of its criteria met is worth nothing, so a feature in a more important priority group is always worth more than one in a less important group ([D43](decisions/0043-features-count-when-complete.md)). A feature completed before the features it depends on is worth nothing too ([D47](decisions/0047-priority-groups-and-dependencies.md)). The spec page, the spec API and the miner's prompt show each feature's group, value and dependencies, and the check lists features that a change started but did not complete, and complete features still waiting on a dependency. The winner per project is the highest value above 0; ties, to 4 decimals, go to the smaller change, then the earlier push, then the miner name.

### Native projects

A native project ([D49](decisions/0049-native-tools.md)) builds with Cargo; its validation tests drive its headless binary, and the winner check runs its interface in desktop sessions on the sim's server, one per worker, so the server needs the session's packages: `xvfb`, `x11-utils`, `openbox`, `dbus-x11`, `at-spi2-core`, `xdotool`, `imagemagick`, `pulseaudio`, `pulseaudio-utils` and `libasound2-plugins`, and for building `pkg-config`, `cmake`, `libasound2-dev`, `libgtk-3-dev`, `libwayland-dev`, `libxkbcommon-dev`, `libopus-dev` and `liblilv-dev`. The first build of a base for the native project fetches the native crates into `target/native-vendor`.

When no round needs the worker, the sim packages each native project of the staging head for download ([D51](decisions/0051-desktop-downloads.md)) with `scripts/native-package.sh`, and publishes it with the staging release. `downloads.systems` in `product/devsim.yaml` names the systems it packages for, `windows`, `linux` or both; it is `[windows]`, so the sim builds the Windows download only. Downloads carry over from an earlier staging commit while the tool's folder, the theme, the toolchain, the packaging scripts and `product/devsim.yaml` are unchanged; otherwise packaging runs one release build for each system. The Windows download needs the `x86_64-pc-windows-gnu` Rust target (`rustup target add x86_64-pc-windows-gnu`) and `gcc-mingw-w64-x86-64` on the server. The outcome for each system is in `cache/bases/<commit>/package-<project>` and the output in `cache/bases/<commit>/logs/native-package-<project>.log`. A system that fails to build is left out of the release and logged as a warning. A native tool's `dist` folder is published only once that outcome names a packaged system: until then, or when no system could be packaged, staging keeps the tool's previous release, whatever the folder holds.

Packaging compiles three things into a native tool ([D52](decisions/0052-versions-and-in-app-updates.md)):

| What | From |
|---|---|
| Its version | The staging commit, as below |
| Where it looks for updates | The platform's environments file, `/root/.suite-dev/environments.json` or `--environments-file`, the same file the platform's stack reads: the production shell is the Stable channel and the staging shell the Preview channel |
| The key it trusts | The signing key, `/root/.suite-dev/update-key.pem` or `--update-key-file`. `suite-devsim update-key` makes it once and prints its public half |

Without the environments file a tool has no site to update from. Without the key its downloads are unsigned, and installed tools offer the download page instead of installing. Back the key up: installed tools accept only updates signed with it. When the file or the key changes, the staging head is packaged again. A sim started with `--no-publish` compiles in the version only.

### Versions and what's new

Every tool the sim publishes has a version: `major.minor` from its `Cargo.toml` or `package.json`, then the number of staging commits that changed what it is built from, its folder and, for a native tool, the files listed above as deciding its downloads and `packages/native-sdk`. Raise `major.minor` in the manifest to start a new line of versions.

The release entry also lists what the latest 10 versions changed. Each merge of the project is a version: the summaries of the features its submission completed are what it added, and those of the bugs it fixed are what it fixed, in the current spec's words. An owner update is a version with nothing listed. The platform shows the list as **What's new** on the app's page, and a native tool shows it in Software Update.

One app runs per session at a time. An app ends with the test process that launched it, including one that crashed, and a launch fails at once when the binary is missing or exits before its window opens. Each test's app gets a new home folder, which is removed when the test ends. When a session closes it ends every process it started and deletes its temporary files.

## Validation tests

The owner writes one validation test per spec criterion and bug, titled with its id only, in the project's validation folders, and lists each feature's commands and what each control runs in the spec ([validation.md](validation.md)). The spec's optional `interface` section describes how the tool fits together as one piece of software, its layout and the rules every feature follows, and the miner's prompt shows it above the features. Miners can read and run these tests; they cannot change them, because `tests/**` is protected. `suite-devsim acceptance check --project <project>` lists the tests without running them and fails unless every criterion and bug has exactly one test and every title is a spec id.

## The winner check

The best submission of a round goes through the winner check before it merges, on the sim's server: the interface check, the tool's own browser tests and the accessibility spec, in Chromium, Firefox and WebKit or the native session, against the same run on the staging commit it builds on. New problems are issues: high for a security finding, medium for something that stopped working, low for a new accessibility violation. A winner with an issue is not merged; its score loses `winner_check.penalty` for its worst issue (`product/scoring.yaml`), and the next best goes through the check. Staging's run is kept in `cache/bases/<commit>/interface/<project>.json`; a merged winner's own run is kept as the run of the commit it became, and a kept run is taken over by later commits that change nothing the check reads. A run that reached its time limit, or ended before any test ran, is not kept: on the winner it is a medium issue, and on staging the check counts as one that could not run. A build the server stopped or could not start is not kept either, nor is a run made while the sim was being stopped, nor a check that could not start, such as one whose ports are taken: the check counts as one that could not run. The round and submission pages show each check's result, issues, failing tests and logs. [validation.md](validation.md) has the details.

## Spec drafts

The Drafts page, for the owner, takes feature requests and bugs in the owner's words. Build with Claude starts a Claude Code session that writes the spec entries and validation tests in a copy of the owner's files; the sim checks the result, and the owner can edit its files, send notes back to the session and push it live, which merges it into the working tree and queues an owner update. Saving an edited file runs the sim's checks again, which takes minutes; until they are done every other action on that draft is refused with "The draft's checks are still running". Drafts are kept in `product/drafts/`, which the owner update never copies. [validation.md](validation.md) has the details.

## Staging, promotion and publishing

The winning commit fast-forwards `staging`. As soon as it is built, the sim publishes staging's builds to the platform's release service, replacing only its own projects' tool entries. The merged project's results on it are prepared next, and other projects' results stand unless the merge changed something shared.

`suite-devsim promote`, or the promote button on the owner page, runs the bigger test on a fresh clone of the staging head built without cache:

- every check step with the shell build;
- the repository-wide `pnpm lint`, `pnpm typecheck` and the unit tests (without the accounts tests, which need Docker), one at a time after the other checks;
- the project's validation tests;
- the interface check, every tool browser test and the accessibility spec, in Chromium, Firefox and WebKit, or the native session.

It passes when every check passes, every validation test that passes on staging's base passes, and nothing in the interface check, the tool's browser tests or the accessibility spec fails. A failing test is run once more before it counts. A failing tool test that encodes the wrong behaviour can be retired by the owner. Then the sim publishes staging if needed, promotes it to production through the release service, and moves `production`. A failed promotion changes nothing and shows its report on the owner page.

### After a platform restart

The `suite-platform` unit starts the stack with `--publish --fresh`, which publishes the builds of `/root/saas-subnet` and replaces the sim's builds. The sim checks the release service every 60 seconds (`--reconcile-seconds`) and on start. When production does not show the builds of the sim's `production` commit, it publishes them to staging and promotes; then it republishes its staging builds. After a restart the sim's builds are back within a minute; `suite-devsim publish` restores them at once. `run-platform.sh` needs no change.

The same check turns the release service's scheduled promotion off when it finds it on, as it is after a platform restart, and leaves its hours as they are: a promotion on the service's clock would put staging builds on production without the bigger test. While the sim is attached, production moves only through `suite-devsim promote`.

A tool whose build output cannot be read, or holds a file name no build may have, is left out of the release and logged as a warning; staging keeps that tool's previous build and every other tool is published. Any other failure of the check is a notice on the rounds page and the owner page until a later check succeeds. A tool's entry names the commit its build was first published from, so a tool that a merge did not change keeps its commit.

## Owner commands

From `subnet/`, `uv run suite-devsim [--data DIR] [--source PATH] [--server URL] <command> ...`. The three options come before the command. `--data` is the data folder, `--source` the owner's working tree (default `/root/saas-subnet`), and `--server` the running server for the commands that queue work (`round close`, `update`, `promote`, `publish`; default `http://127.0.0.1:8180`).

| Command | Does |
|---|---|
| `init` | Creates the data folder: the repository from the `--source` working tree (files git tracks or would track, so ignored files such as `.env` stay out), the database and the owner token. |
| `serve [--host 127.0.0.1] [--port 8180] [--public-url URL] [--serve-ports 8181,8182] [--release-api URL] [--release-token-file PATH] [--environments-file PATH] [--update-key-file PATH] [--no-publish] [--round-minutes N] [--reconcile-seconds 60] [--jobs 3]` | Runs the API, git, the results pages, the round clock and the worker. `--host` is the address it listens on, `--reconcile-seconds` how often it checks the release service, and `--jobs` how many check steps run at the same time. |
| `miner add NAME`, `miner list`, `miner revoke NAME` | Miner tokens. A new token is printed once. |
| `owner-token [--rotate]` | Prints or replaces the owner token. |
| `update-key [--update-key-file PATH]` | Makes the key that signs desktop downloads if there is none, and prints its public half. It never replaces a key. |
| `round status`, `round close [--project PROJECT]` | Each project's latest round; close every open round now, or one project's. |
| `update [--retire PATH ...] [--reset PROJECT ...]` | As soon as the worker is free, copies the owner's files (spec, validation tests, docs, everything outside the sim's tool directories but the spec drafts, and the files miners may not change inside them, such as `package.json` and `bench/`) on top of staging, and deletes the browser tests given with `--retire` (files under `tools/<tool>/tests/e2e/`). `--reset` puts a project's tool directory back to the owner's copy too, dropping everything miners merged into it, for a spec that starts the tool over. The server prepares that commit for every project first, and moves staging to it only if it builds and passes the static steps. Open rounds keep their base; each project's next round opens on the update. A refused update is shown on the owner and rounds pages, also after a restart, and staging stays as it was. A queued update outlives a restart. The owner page has the same action. |
| `promote [--no-wait]` | The bigger test, then production. |
| `publish` | Restores the sim's builds on the platform now. |
| `acceptance check --project P [--commit REF]` | Checks that the validation tests cover the spec, in the owner's working tree. With `--commit`, checks that commit's own spec and tests instead, and also lists bug tests that pass on that commit, since a bug test must reproduce its bug. |
| `acceptance run --project P --commit REF` | Runs the validation tests on a prepared commit and prints each outcome. |
| `theme` | Rewrites the results pages' `theme.json` in `subnet/devsim/src/suite_devsim/` from the tool SDK's theme in the `--source` tree. |

The data folder defaults to `/root/.suite-dev/sim` (`--data` or `SUITE_DEVSIM_DATA`). It holds `repo.git`, `devsim.db`, `owner-token`, `reports/<submission>/` (report, diff, logs, Playwright report), `promotions/<id>/`, `cache/` (built bases, the pnpm store, the turbo cache and work trees) and, while there is one, `pending-update.json` (the queued owner update) and `update-problem.txt` (why the last owner update was not applied).

### What the cache keeps

A built base is a full checkout with its dependencies and builds in `cache/bases/<commit>/repo`, several gigabytes for a commit with a native tool. The worker removes the ones no later step reads, once a minute while it has no other work:

- **Kept:** the built tree of the staging head, of production, and of the commit the staging head's downloads are still to be copied from.
- **Removed at once:** every other built tree, with the markers that describe it (`built`, `headless-<project>`, `package-<project>`). A base's results in `projects/`, `interface/` and `failed-<project>.txt` stay, so later commits still take them over. A tree that is asked for again is built again.
- **Removed after 30 days:** the rest of `cache/bases/<commit>` and `cache/config/<commit>`, unless a round builds on the commit.

A base that is being built or checked, by the worker or by `acceptance run`, is left alone until it is free. Reports in `reports/` and `promotions/` are results and are never removed.

## Pages

The pages need an owner or miner token: each project's latest round and every round's history, for every project or one chosen at the top of the page, each round's ranked submissions and winners, each submission's gates, tests (newly passing ones first, unchanged ones folded away), score breakdown, logs and diff, each project's spec with met and open criteria and what each criterion is worth, and for the owner the miners, promotions, refused owner updates and the platform's current releases.

The rounds page and a round's page load themselves again every 15 seconds while a round they show is being evaluated; a draft's page does so every 5 seconds while it is built. The owner page never does, since a new miner's token is shown on it once. It says instead which owner update or republish is still queued, and when the last one ended.

The pages run no script. An owner action that cannot be taken back (revoking a miner, closing the open rounds, promoting, pushing a draft live, deleting a draft) is folded behind its label: opening it shows what the action does and the button that runs it. Push live is a disabled button while the draft's checks fail.

An address with no page, an unknown round, submission, project or draft, and a refused form are answered with a page that has the site's header and the reason, under the error's status code (404 for an address that names nothing). A visitor who is not signed in is sent to the sign-in page. The JSON routes under `/api/` and git under `/git/` keep their JSON and plain-text errors. `/api/submissions/<id>` gives a submission with its check report and, under `winner`, what the winner check found when it had one, which the agent miner reads to tell its agent why a winner was not merged.

The pages take their colours, spacing and type from the theme tokens (`theme.json`, a copy of the tool SDK's that a test keeps equal). Their controls are their own, written to the suite stylesheet's meaning for the same words: a plain `button` is neutral, `class="primary"` marks the main action and `class="danger"` a destructive one, a disabled button is drawn as one, and an error is a `notice notice--danger`. The rules for buttons, fields, tables and badges, and the tone of each status badge, are in `subnet/shared/src/suite_shared/pagestyle.py`, which the agent miner's page uses too, so the same control and the same status look alike on both.

## Tests

- `uv run pytest devsim/tests harness/tests/units agent-miner/tests`: unit tests, seconds; no builds or browsers. The servers they start, a sim for the git and round tests and the stub model, take ports the system picks, so they run beside a sim or a `-m devsim` test on this machine.
- `uv run pytest -m devsim devsim/tests/test_end_to_end.py -s`: the whole loop on this machine with scripted miners pushing the recorded submissions, a throwaway platform stack on ports 4173, 4174 and 4176, browser runs on 4177 and 4178 and the sim on 4179. It builds the repository and runs browsers, so it takes a long time.
- `uv run pytest -m devsim agent-miner/tests/test_agent_live.py -s`: one round on this machine with two agent miners, a CLI-mode miner with a fake agent and an API-mode miner with a stub model, each installing, checking and pushing for real. The sim runs on port 4179, the stub model on 4180 and browser runs on 4177 and 4178. It takes a long time.
