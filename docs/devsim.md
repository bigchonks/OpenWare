# Development sim

The development sim runs the development process on one server, without the chain, wallets, coordinator or Docker sandbox. The owner writes the spec, the validation tests and the docs; miners push changes during a round; the validator checks every change with fixed, deterministic rules and code tests; the owner's winner check runs the interface on the best one, which then merges into staging; the site shows staging as soon as it is built. Validation and scoring use no AI; the owner's winner check adds an [AI security review](#the-ai-security-review) once the owner sets a model. The commands of every check run in a sandbox, as an unprivileged user with no network ([Sandbox](#sandbox)).

The owner's own miner can skip all of that: a miner the owner marks as direct merges into staging without a round or a check ([Direct merges](#direct-merges)).

The code is in `subnet/devsim` (the server, validator and owner commands) and `subnet/harness/src/openware_harness/local` (the check that the validator and miners both run). The decision records are [D42](decisions/0042-development-sim.md), [D50](decisions/0050-validation-runs-code.md), [D59](decisions/0059-direct-merges.md) and [D68](decisions/0068-dev-sim-has-one-site.md); [validation.md](validation.md) covers the validation tests, the headless session and the winner check.

## Rounds

Each project has its own rounds, on its own clock, so a project never waits for another project's evaluation or tests. A project's rounds run one after another:

1. **Open.** The base is the head of `staging`. A project's round opens once its results on that base are ready (see below), so miners see which criteria are met and which are open from the start.
2. **Close.** At the closing time, or when the owner closes it, the project's miner refs are moved to `refs/devsim/rounds/<id>/` in one transaction, where `<id>` is the round's id. Each ref whose commit is not the base itself is one submission. The submissions are recorded, and the round moves on, in one step from those frozen refs, so a close that was cut short is done again with the same submissions. Pushes for the project are refused until its next round opens.
3. **Evaluate.** Submissions are checked one at a time. Submissions with the same tree are checked once and share the report.
4. **Merge.** The best submission goes through the owner's winner check (below) and, if it passes, merges into `staging`, and staging is published. One that fails is not merged, loses the penalty of its worst issue from its score, and the next best goes through the check. The project's next round opens once its results on the new staging head are ready.

A round with no submissions ends at once, and the project's next round opens on the staging head. Each project numbers its rounds from 1: pages and the API name a round by its project and number, as in `/rounds/press/3` and `/api/rounds/press/3`. Every round also has an id, unique across the sim, which submissions, merges and frozen refs use; the API shows it as `id`, and a submission's round as `round` (its number) and `round_id`. The round length is `round.length_minutes` in `product/devsim.yaml`, or `--round-minutes`, the same for every project.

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

A project whose open round was left behind by a direct merge or an owner update has the staging head prepared too, when the worker has nothing else to do: the round's evaluation needs those results, and a head that no longer passes its base checks shows on the rounds page at once.

## Submitting

Miners push a commit to `refs/heads/miners/<miner>/<project>` over git smart HTTP. The last commit there at closing time is the submission; `git push --force` replaces it during the round. A miner can push only to its own refs, only for a project of the sim, and only while that project's round is open. Miners cannot fetch each other's refs: the repository is served through git's smart protocol only, which lists a miner no ref but `staging` and, for a push, its own, and it answers in the protocol's first version, which hands out no commit that is asked for by its hash. So fetch `staging` by name. A git request longer than the repository accepts for a push (`receive.maxInputSize`, 64 MB: the server holds a request in memory, and no change to a tool's source comes near it) is refused with status 413, and the server runs 8 git requests at a time; more wait their turn. A request whose client goes away gives its turn back at once: its git process is ended, and one that was still waiting starts none. A git request is ended after an hour.

Every request needs an owner or miner token: JSON routes take `Authorization: Bearer <token>`, git takes the same header or HTTP Basic with the token as the password, and the results pages take a session cookie from the sign-in page. A session lasts 30 days. A request that changes something with only the cookie, such as an owner's button, is refused with status 403 when a browser sends it from another site's page; requests with a token in the `Authorization` header are not affected.

## Direct merges

A miner the owner marks as direct can merge without a round ([D59](decisions/0059-direct-merges.md)). It is for the owner's own miner: to see what the miner builds within minutes, and to build out a new tool before its rounds matter.

The miner pushes a commit to `refs/heads/direct/<miner>/<project>`, at any time, whether or not the project's round is open. The worker takes the push before any other work:

1. **Apply.** The work the push adds is put on the staging head as one commit, `Direct merge: <project> from <miner>`. A push builds on staging or on an earlier push of the same miner to the same project; only the work since that earlier push is applied, so the miner goes on from its own commits and never has to fetch what they became. A push that conflicts with staging is refused.
2. **Scope.** The change keeps to the project's tool directory, with no dependency, protected or binary file, as the check's scope gate has it. Owner files reach staging through the owner update.
3. **Build.** The commit is built as a staging head is. A native project's headless binary has to compile.
4. **Merge.** Staging moves to the commit and is published.

Nothing else runs: no lint or other static step, no validation test, no ratchet, no score and no winner check. A push that is refused leaves staging as it was; its reason is on the rounds page, on the push's own page and in the miner's log. A build that this server could not run, such as one that was killed, runs once more before the push is refused, and a push cut short by the sim's stop stays queued for the next start.

A push that arrives while an earlier one of the same miner and project is still queued takes its place. Once a push is merged or refused its ref is removed, so pushing the same commit again asks for it again.

Staging can then hold work that fails lint or a validation test. The project's results on the new head are prepared as after any merge; while its base checks fail, the project opens no round and the rounds page says why, until a later push repairs it. An open round keeps its base: its submissions are checked on the new head when the round is evaluated. A direct merge is a version of the tool with nothing listed under What's new.

`openware-devsim miner add <name> --direct` adds a direct miner, `openware-devsim miner direct <name> on` or `off` changes one, and the owner page (`/owner` on the sim's address, signed in with the owner token) has both: a checkbox on the form that adds a miner, and Allow direct merges or Stop direct merges in each miner's row. Revoking a miner ends it. A direct miner can still push to its round refs. The agent miner's side is in [the miner guide](guides/devsim-miner.md#direct-merges).

## The check

`run_check` in `openware_harness.local.check` is the check. The validator and the miner's local check call it with the same commands in the same order:

| Gate | What it checks | Error code |
|---|---|---|
| scope | The patch changes only `tools/<project>/`, no dependency, protected or binary file, no path in a folder for installed or built files such as `node_modules` or `dist` ([harness.md](harness.md#scope)). The size of a change has no limit. | `MINER_SCOPE`, `MINER_PROTECTED_FILE`, `MINER_DEPENDENCY_CHANGE`, `MINER_PATCH_UNSAFE` |
| lint, structure, imports, unused-code, security, metrics, typecheck, unit-tests | Biome, the structure checker with the style rules, import rules and dependency policy, knip, the static security scan, metrics, `tsc`, Vitest. They run in parallel, a native project's one at a time, as when its base is prepared, and all of them run even when one fails. | `MINER_LINT`, `MINER_STRUCTURE`, `MINER_IMPORTS`, `MINER_UNUSED_CODE`, `MINER_SECURITY`, `MINER_TYPECHECK`, `MINER_UNIT_TESTS` |
| build | The tool builds; a native tool builds its headless binary. | `MINER_BUILD` |
| ratchet | The gated architecture metrics are not worse than on the base. | `MINER_RATCHET` |
| tests | The project's validation tests in Node against the tool's headless session, with no browser ([validation.md](validation.md)). Every test that passed on the base still passes; one that fails runs once more and counts as failed only if it fails again. Newly passing tests decide which criteria and bugs the change meets. | `MINER_TESTS`, `MINER_TIMEOUT`, `MINER_PROTECTED_FILE` |

A miner runs the same check on its own machine before pushing. The commands are argument lists without a shell, so the check runs on Windows, macOS and Linux.

### Existing browser tests

A change may add, rewrite and delete files under `tools/<project>/tests/e2e/`, whoever wrote them. They are a record of how the tool behaves; no check of a submission runs them. The owner can also retire a test with `update --retire`.

## Sandbox

Every command the sim runs in a tree it built, such as a build, a unit test, a validation test, the platform server or a browser of the winner check, runs as the user `openware-sandbox`. Each command gets:

- **No access to the owner's files.** The user is not root and belongs to no group but its own. `/root` is mode 700, so the keys, tokens, wallets and the sim's own data folder are out of reach.
- **No network.** The commands share a network namespace, `openware-sandbox`, with loopback only, so a check's platform server and its browsers still reach each other. Installing dependencies (`pnpm install`) and fetching native crates (`scripts/native-vendor.sh`) run with the machine's network, as the same user. Neither runs code from the tree.
- **Its own processes only.** A process namespace per command ends every process the command leaves behind, and its `/proc` shows only its own.
- **Private temporary folders.** `/tmp`, `/var/tmp` and `/dev/shm` are empty and its own.
- **Writes to its own folders only.** A command can write the tree it runs in, the folder of its log, and the folders its check names for its output, such as Vitest's cache. The rest of the work folder is read-only to it: built bases, the pnpm store, the turbo cache, the desktop windows, kept interface runs, other submissions' folders, a submission's own rebased repository, which is what merges, and the full tests. A command without the network gets an empty home folder of its own; only installing dependencies and fetching native crates write the sandbox user's home and the store.
- **No privileges.** No capabilities, and `no_new_privs`, so `sudo` and other set-user-ID programs cannot raise it.

The sim turns the sandbox on when its data folder holds `sandbox.json`, which names the user and the work folder: `cache/` and `full-tests/` move there, since the sandbox user cannot reach the data folder. Reports, the database, tokens and the owner's drafts stay in the data folder. Commands outside the work folder, such as a draft's Claude Code session, run as root as before. The sim writes in the work folder with its group's write permission, so the sandbox user can build in what the sim lays out. What is finished becomes root's and read-only to the sandbox user: a base's installed dependencies as soon as the install is done (the install copies packages out of the store, so this changes no file of the store; the caches tools keep beside them, `.cache`, `.vite`, `.vitest-cache` and `.pnpm-task-run-state-v1`, stay writable), its native tools' vendored crates once its headless builds have fetched them, each entry a build adds to the turbo cache (the folder takes new entries, and its sticky bit keeps the ones there), and each built desktop window. A base's own steps (its static steps, validation tests, staging's interface run and packaging) still write the rest of its tree; nothing else does. Full test reports are written to `full-tests/<id>/report.json` in the data folder; the test's tree and its checks' logs stay in the work folder.

`scripts/devsim-sandbox.sh`, run once as root while the sim is stopped, sets this up: the user, the work folder `/srv/openware-sim`, the moves of the sim's caches, and `sandbox.json`. It also moves the Rust toolchain and the Playwright browsers out of `/root` to `/opt/openware-toolchains`, with links left where root's own commands look for them. It is safe to run again. A new Rust toolchain, such as one `rust-toolchain.toml` asks for, must be installed by root with `rustup toolchain install`, because the sandbox user cannot write to the toolchains.

The packaging sandbox (Docker) runs as the same user, so both write the same trees. A miner's own check and the tests have no `sandbox.json` and run every command as the caller.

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
| complexity | The functions the change adds or modifies (those holding an added line), with their cognitive complexity from `openware metrics`, in TypeScript and in Rust: 1 less the share of them above `complexity_limit`. It depends only on the change, not on the size or history of the base. |

Duplicated code is not a quality component: the ratchet already fails any increase in duplicated lines. Accessibility needs a browser, so the winner check covers it. The weights and `complexity_limit` are in `product/devsim.yaml`. Any gate failure scores 0.

A feature with only some of its criteria met is worth nothing, so a feature in a more important priority group is always worth more than one in a less important group ([D43](decisions/0043-features-count-when-complete.md)). A feature completed before the features it depends on is worth nothing too ([D47](decisions/0047-priority-groups-and-dependencies.md)). The spec page, the spec API and the miner's prompt show each feature's group, value and dependencies, and the check lists features that a change started but did not complete, and complete features still waiting on a dependency. The winner per project is the highest value above 0; ties, to 4 decimals, go to the smaller change, then the earlier push, then the miner name.

### Native projects

A native project ([D49](decisions/0049-native-tools.md)) builds with Cargo; its validation tests drive its headless binary, and the winner check runs its interface in desktop sessions on the sim's server, one per worker, so the server needs the session's packages: `xvfb`, `x11-utils`, `openbox`, `dbus-x11`, `at-spi2-core`, `xdotool`, `imagemagick`, `pulseaudio`, `pulseaudio-utils` and `libasound2-plugins`, and for building `pkg-config`, `cmake`, `libasound2-dev`, `libgtk-3-dev`, `libwayland-dev`, `libxkbcommon-dev`, `libopus-dev` and `liblilv-dev`. The first build of a base for the native project fetches the native crates into `target/native-vendor`.

When no round needs the worker, the sim packages each native project of the staging head for download ([D51](decisions/0051-desktop-downloads.md)) with `scripts/native-package.sh`, and publishes it with the staging release. `downloads.systems` in `product/devsim.yaml` names the systems it packages for, `windows`, `linux` or both; it is `[windows]`, so the sim builds the Windows download only. Downloads carry over from an earlier staging commit while the tool's folder, the theme, the toolchain, the packaging scripts and `product/devsim.yaml` are unchanged; otherwise packaging runs one release build for each system. The Windows download needs the `x86_64-pc-windows-gnu` Rust target (`rustup target add x86_64-pc-windows-gnu`) and `gcc-mingw-w64-x86-64` on the server. The outcome for each system is in `cache/bases/<commit>/package-<project>` and the output in `cache/bases/<commit>/logs/native-package-<project>.log`. A system that fails to build is left out of the release and logged as a warning. A native tool's `dist` folder is published only once that outcome names a packaged system: until then, or when no system could be packaged, staging keeps the tool's previous release, whatever the folder holds.

A browser project gets a desktop version too ([D62](decisions/0062-desktop-windows-for-browser-apps.md)): the built tool and the built shell inside the desktop window (`apps/window`), which runs without a connection. The downloads are written into the tool's own `dist` folder, beside the browser build, and the tool's release entry lists them with `"browser": true`.

- **The desktop window is built once.** `scripts/window-runtime.sh` compiles it into `cache/window-runtime/<key>/`, for the systems of `downloads.systems`. The key names what the program is built from: `apps/window`, `packages/native-sdk`, `rust-toolchain.toml`, `scripts/window-runtime.sh` and `scripts/window-vendor.sh` as the staging commit has them, the update sites and key, and the systems. Commits that change none of these share the build. It needs the same Rust target and compiler as a native tool's Windows download, and the first build fetches the window's crates into `target/window-vendor`. The outcome is in `cache/window-runtime/<key>/outcome` and the output in `cache/bases/<commit>/logs/window-runtime.log`. A build that fails is kept with its key and is not made again until one of those files changes; removing the key's folder makes the sim try again. A build that was stopped, killed or ran over its time is not kept: the next staging commit tries again.
- **Each browser project is packaged in it.** `scripts/window-package.sh` takes seconds, since nothing compiles. The output is in `cache/bases/<commit>/logs/window-package-<project>.log` and the outcome in `cache/bases/<commit>/package-<project>`, as for a native project. A project whose desktop window could not be built has the outcome `not packaged`.
- **Packaging goes before publishing when it can.** When the desktop window is already built, the sim packages the staging head's browser projects right before it publishes the head, so a release never loses its downloads while the worker is busy. When the window has to compile first, the head is published without the desktop version, which follows as soon as no round needs the worker.
- **The browser app never waits.** A browser project is published as soon as it is built. Its entry lists downloads only once packaging wrote them: a `downloads.json` that a tool's own build output holds is never read.
- **Downloads carry over** from an earlier staging commit when nothing under the tool's folder, `apps/shell/`, `apps/window/`, `packages/native-sdk/`, `packages/tool-sdk/`, `packages/tool-build/src/headers.ts`, `services/platform/src/content-types.ts`, `rust-toolchain.toml`, `scripts/window-` and `product/devsim.yaml` changed, and the built files they are made from are the same, byte for byte. Only the downloads are copied; the browser build stays the commit's own.
- **A commit without `apps/window` or `scripts/window-package.sh`** has no desktop versions, and nothing is reported.

Packaging compiles three things into a native tool and into the desktop window ([D52](decisions/0052-versions-and-in-app-updates.md)). A browser project's desktop version takes its version from the files it carries, not from the program:

| What | From |
|---|---|
| Its version | The staging commit, as below |
| Where it looks for updates | The platform's environments file, `/root/.openware-dev/environments.json` or `--environments-file`, the same file the platform's stack reads: the production shell is the Stable channel, and a staging shell, when the file lists one, the Preview channel. On this server it lists only `https://dev.openware.app` |
| The key it trusts | The public half of the release service's signing key, which `GET /admin/signing-key` answers. The service on the local stack signs with `/root/.openware-dev/update-key.pem` (`pnpm stack --signing-key-file`); `openware-devsim update-key` makes that key once and prints its public half |

Packaging runs in the packaging sandbox, with no network and no secret, and the release service then signs each download ([platform.md](platform.md#signing)): the sim never reads the private key. Without the environments file a tool has no site to update from. While the release service holds no key the downloads are unsigned, and installed tools offer the download page instead of installing. Back the key up: installed tools accept only updates signed with it. When the file or the key changes, the staging head is packaged again. A sim started with `--no-publish` compiles in the version only.

### Versions and what's new

Every tool the sim publishes has a version: `major.minor` from its `Cargo.toml` or `package.json`, then the number of staging commits that changed what it is built from: its folder and the files listed above as deciding its downloads. For a native tool those include `packages/native-sdk`; for a browser tool they are the shell and the desktop window, so a change to either is a new version of every browser tool. Raise `major.minor` in the manifest to start a new line of versions.

The release entry also lists what the latest 10 versions changed. Each merge of the project is a version: the summaries of the features its submission completed are what it added, and those of the bugs it fixed are what it fixed, in the current spec's words. An owner update is a version with nothing listed. The platform shows the list as **What's new** on the app's page, and a native tool shows it in Software Update.

One app runs per session at a time. An app ends with the test process that launched it, including one that crashed, and a launch fails at once when the binary is missing or exits before its window opens. Each test's app gets a new home folder, which is removed when the test ends. When a session closes it ends every process it started and deletes its temporary files.

## Validation tests

The owner writes one validation test per spec criterion and bug, titled with its id only, in the project's validation folders, and lists each feature's commands and what each control runs in the spec ([validation.md](validation.md)). The spec's optional `interface` section describes how the tool fits together as one piece of software, its layout and the rules every feature follows, and the miner's prompt shows it above the features. Miners can read and run these tests; they cannot change them, because `tests/**` is protected. `openware-devsim acceptance check --project <project>` lists the tests without running them and fails unless every criterion and bug has exactly one test and every title is a spec id.

## The winner check

The best submission of a round goes through the winner check before it merges, on the sim's server: the interface check and the accessibility spec, in Chromium, Firefox and WebKit and on [a phone](validation.md#on-a-phone) or the native session, against the same run on the staging commit it builds on. New problems are issues: high for a security finding, medium for something that stopped working, low for a new accessibility violation. A winner with an issue is not merged; its score loses `winner_check.penalty` for its worst issue (`product/scoring.yaml`), and the next best goes through the check. Staging's run is kept in `cache/bases/<commit>/interface/<project>.json`; a merged winner's own run is kept as the run of the commit it became, and a kept run is taken over by later commits that change nothing the check reads. A run that reached its time limit, or ended before any test ran, is not kept: on the winner it is a medium issue, and on staging the check counts as one that could not run. A build the server stopped or could not start is not kept either, nor is a run made while the sim was being stopped, nor a check that could not start, such as one whose ports are taken: the check counts as one that could not run. Then the newly passing validation tests run again with a new seed, and the project's [damaged-file tests](validation.md#damaged-file-tests) run on the winner; staging runs them only when the winner fails one, and the tests it does not pass itself are kept in `cache/bases/<commit>/damaged/<project>.json`. Once all of that passed, the [AI security review](#the-ai-security-review) reads the winner's change. The round and submission pages show each check's result, issues, failing tests, security review and logs. [validation.md](validation.md) has the details.

### The AI security review

A model reads a change against `product/audit-rubric.md` of the staging commit, 3 times, and gives each problem it finds a severity: critical, high, medium or low. It runs only in the owner's winner check, never in validation or scoring.

After everything else in the winner check passed, the model reviews the winner's change on the staging head. Each high or critical finding is a high issue of the kind `security review`, so the winner is not merged and loses the penalty of a high issue, and the next best goes through the check. Medium and low findings block nothing; they are listed with the winner check on the submission's page. A winner that failed an earlier part of the check is not reviewed.

Without a model the review is skipped: the submission's page says the change was not reviewed because no AI model is set. A model that cannot be reached, or gives no valid reply, is a winner check that could not run: nothing merges that round and nobody is penalised.

The owner sets the model on the owner page (`/owner` on the sim's address, signed in with the owner token), under AI security review:

- **Endpoint style.** OpenAI-compatible chat completions, or an Anthropic-compatible Messages API.
- **Endpoint URL.** The part before `/chat/completions` or `/v1/messages`. Left empty with the Anthropic style, it is Anthropic's own API.
- **Model** and **API key.** The key is never shown again: the page shows its last 4 characters at most. An empty key keeps the saved one, unless the style or the URL changed.
- **Request settings.** Optional JSON sent with every request, such as `{"temperature": 0}`.

Check and save sends the model one short request and saves only if it answers; Remove model deletes it. The model is kept in `audit-model.json` in the data folder, readable by its owner only and out of the sandbox user's reach. A save takes effect with the next review, with no restart.

## Spec drafts

The Drafts page, for the owner, takes feature requests and bugs in the owner's words. Build with Claude starts a Claude Code session that writes the spec entries and validation tests in a copy of the owner's files; the sim checks the result, and the owner can edit its files, send notes back to the session and push it live, which merges it into the working tree and queues an owner update. Saving an edited file runs the sim's checks again, which takes minutes; until they are done every other action on that draft is refused with "The draft's checks are still running". Drafts are kept in `product/drafts/`, which the owner update never copies. [validation.md](validation.md) has the details.

## Staging and the site

The sim has one site, `https://dev.openware.app`, and it always shows staging. The winning commit fast-forwards `staging`. As soon as it is built, the sim publishes staging's builds to the platform's release service, replacing only its own projects' tool entries and dropping those of apps the repository no longer has, and promotes that release at once, so the site shows it. The release service keeps a staging and a production release, as it does for openware.app, but here no host shows its staging release: it is only the step a publish goes through. The merged project's results on it are prepared next, and other projects' results stand unless the merge changed something shared.

### The full test

`openware-devsim full-test`, or Run the full test on the owner page, runs every check on a fresh clone of the staging head built without cache:

- every check step with the shell build;
- the repository-wide `pnpm lint`, `pnpm typecheck` and the unit tests (without the accounts tests, which need Docker), one at a time after the other checks;
- the project's validation tests;
- the interface check, every tool browser test and the accessibility spec, in Chromium, Firefox and WebKit and on a phone, or the native session;
- the project's [damaged-file tests](validation.md#damaged-file-tests), with a seed drawn for this run, so each full test tries files no earlier one did. A failure names the seed, which makes the same files again, and the files that failed are kept in the full test's folder, under `<project>/damaged/damaged-files`.

It passes when every check passes, every validation test that passes on staging's base passes, and nothing in the interface check, the accessibility spec or the damaged-file tests fails. A failing test is run once more before it counts. The full test reports what it found and changes nothing: the site already shows staging. Its result and message are on the owner page, the whole report is in `full-tests/<id>/report.json`, and `GET /api/owner/full-tests/<id>` returns it. A full test that a restart cut short is marked failed, and queued ones run after the restart.

### After a platform restart

The `openware-platform` unit starts the stack with `--publish --fresh`, which publishes the builds of `/root/saas-subnet` and replaces the sim's builds. The sim checks the release service every 60 seconds (`--reconcile-seconds`) and on start. When the release service does not show the builds of the staging head, the sim publishes them and promotes them; when only production lost them, it promotes again. After a restart the sim's builds are back within a minute; `openware-devsim publish` restores them at once. `run-platform.sh` needs no change.

The same check turns the release service's scheduled promotion off when it finds it on, as it is after a platform restart, and leaves its hours as they are. That promotion takes only builds whose security review passed, which only the coordinator records, so on this server it would hold the sim's builds back.

A tool whose build output cannot be read, or holds a file name no build may have, is left out of the release and logged as a warning; staging keeps that tool's previous build and every other tool is published. Any other failure of the check is a notice on the rounds page and the owner page until a later check succeeds. A tool's entry names the commit its build was first published from, so a tool that a merge did not change keeps its commit.

## Sign-in credentials

The platform's accounts service offers Google sign-in and email with a password only once their credentials are set ([Accounts](platform.md#accounts)). On this deployment the owner sets them on the sim's Credentials page, `/owner/credentials` on the sim's address, signed in with the owner token. No account is needed, so it also works before anybody can create one.

- **What it saves.** The values go into the env file the platform's stack was started with (`--accounts-env`), `/root/.openware-dev/accounts.env` or `--accounts-env-file`. Every other line of the file stays as it is, and the file stays readable by its owner only. The stack starts the accounts Worker again when the file changes, so a save is live within about 15 seconds and nothing is restarted by hand.
- **Secrets.** The Google client secret and the email API token are never shown again. Their fields stay empty, and an empty field keeps the saved value.
- **What the site offers.** The page asks each environment's shell (`GET <shell origin>/api/me`) which ways to sign in it offers. After a save it loads itself again every 3 seconds until every shell offers what was saved. If one still does not after 90 seconds, the page says so and names the platform's log.
- **Checks.** A Google client ID and secret that Google does not know together are refused before anything is saved. Send test email sends one message with the saved email values, through the same Cloudflare request the accounts service uses, and shows Cloudflare's reason when it is refused.
- **Turning a way off.** Turn off Google sign-in and Turn off email delete that way's values.

A hosted deployment sets the same names as secrets of the accounts Worker instead.

## Owner commands

From `subnet/`, `uv run openware-devsim [--data DIR] [--source PATH] [--server URL] <command> ...`. The three options come before the command. `--data` is the data folder, `--source` the owner's working tree (default `/root/saas-subnet`), and `--server` the running server for the commands that queue work (`round close`, `update`, `full-test`, `publish`; default `http://127.0.0.1:8180`).

| Command | Does |
|---|---|
| `init` | Creates the data folder: the repository from the `--source` working tree (files git tracks or would track, so ignored files such as `.env` stay out), the database and the owner token. |
| `serve [--host 127.0.0.1] [--port 8180] [--public-url URL] [--serve-ports 8181,8182] [--release-api URL] [--release-token-file PATH] [--environments-file PATH] [--accounts-env-file PATH] [--no-publish] [--round-minutes N] [--reconcile-seconds 60] [--jobs 3]` | Runs the API, git, the results pages, the round clock and the worker. `--host` is the address it listens on, `--reconcile-seconds` how often it checks the release service, and `--jobs` how many check steps run at the same time. |
| `miner add NAME [--direct]`, `miner list`, `miner revoke NAME` | Miner tokens. A new token is printed once. `--direct` allows the miner [direct merges](#direct-merges). |
| `miner direct NAME on\|off` | Allows or stops a miner's direct merges. |
| `owner-token [--rotate]` | Prints or replaces the owner token. |
| `update-key [--update-key-file PATH]` | Makes the key the local stack's release service signs desktop downloads with if there is none, and prints its public half. It never replaces a key. |
| `round status`, `round close [--project PROJECT]` | Each project's latest round; close every open round now, or one project's. |
| `update [--retire PATH ...] [--reset PROJECT ...]` | As soon as the worker is free, copies the owner's files (spec, validation tests, docs, everything outside the sim's tool directories but the spec drafts, and the files miners may not change inside them, such as `package.json` and `bench/`) on top of staging, and deletes the browser tests given with `--retire` (files under `tools/<tool>/tests/e2e/`). An app whose folder the owner deleted goes, with what miners added to it. `--reset` puts a project's tool directory back to the owner's copy too, dropping everything miners merged into it, for a spec that starts the tool over. The server prepares that commit for every project first, and moves staging to it only if it builds and passes the static steps. Open rounds keep their base; each project's next round opens on the update. A refused update is shown on the owner and rounds pages, also after a restart, and staging stays as it was. A queued update outlives a restart. The owner page has the same action. |
| `full-test [--no-wait]` | Runs [the full test](#the-full-test) on staging and waits for its result, unless `--no-wait`. Exits with 1 when it did not pass. |
| `publish` | Restores the sim's builds on the platform now. |
| `acceptance check --project P [--commit REF]` | Checks that the validation tests cover the spec, in the owner's working tree. With `--commit`, checks that commit's own spec and tests instead, and also lists bug tests that pass on that commit, since a bug test must reproduce its bug. |
| `spec --project P [--parts FOLDER [--write]]` | Checks that the features of a spec fit together: shortcuts, menu items, dialogs, dependencies, settings and input files. With `--parts`, joins the parts of a new spec first, and with `--write` too, writes it to `product/spec` when nothing is wrong ([new app guide](guides/new-app.md)) |
| `acceptance run --project P --commit REF` | Runs the validation tests on a prepared commit and prints each outcome. |
| `theme` | Rewrites the results pages' `theme.json` in `subnet/devsim/src/openware_devsim/` from the tool SDK's theme in the `--source` tree. |

The data folder defaults to `/root/.openware-dev/sim` (`--data` or `OPENWARE_DEVSIM_DATA`). It holds `repo.git`, `devsim.db`, `owner-token`, `reports/<submission>/` (report, diff, logs, Playwright report), `full-tests/<id>/`, `cache/` (built bases, the pnpm store, the turbo cache, work trees and the owner's drafts), `audit-model.json` while an [AI model](#the-ai-security-review) is set, `sandbox.json` when the [sandbox](#sandbox) is on (then `full-tests/` and all of `cache/` but the drafts are in its work folder) and, while there is one, `pending-update.json` (the queued owner update) and `update-problem.txt` (why the last owner update was not applied).

### What the cache keeps

A built base is a full checkout with its dependencies and builds in `cache/bases/<commit>/repo`, several gigabytes for a commit with a native tool. The worker removes the ones no later step reads, once a minute while it has no other work:

- **Kept:** the built tree of the staging head, and of the commit the staging head's downloads are still to be copied from.
- **Removed at once:** every other built tree, with the markers that describe it (`built`, `headless-<project>`, `package-<project>`). A base's results in `projects/`, `interface/` and `failed-<project>.txt` stay, so later commits still take them over. A tree that is asked for again is built again.
- **Removed after 30 days:** the rest of `cache/bases/<commit>` and `cache/config/<commit>`, unless a round builds on the commit, and every built desktop window in `cache/window-runtime/` but the staging head's.

A base that is being built or checked, by the worker or by `acceptance run`, is left alone until it is free. Reports in `reports/` and `full-tests/` are results and are never removed.

## Pages

The pages need an owner or miner token: each project's latest round and every round's history, for every project or one chosen at the top of the page, the latest direct pushes with what became of each, each round's ranked submissions and winners, each submission's gates, tests (newly passing ones first, unchanged ones folded away), score breakdown, logs and diff, each project's spec with met and open criteria and what each criterion is worth, and for the owner the miners, the full tests, the AI model, refused owner updates and what the site shows.

The rounds page and a round's page load themselves again every 15 seconds while a round they show is being evaluated or a direct push is still to merge; a draft's page does so every 5 seconds while it is built, and the Credentials page every 3 seconds while a save is being applied. The owner page never does, since a new miner's token is shown on it once. It says instead which owner update or republish is still queued, and when the last one ended.

The pages run no script. An owner action that cannot be taken back or that changes who may merge (revoking a miner, allowing or stopping its direct merges, closing the open rounds, pushing a draft live, deleting a draft, removing the AI model) is folded behind its label: opening it shows what the action does and the button that runs it. Push live is a disabled button while the draft's checks fail.

An address with no page, an unknown round, submission, project or draft, and a refused form are answered with a page that has the site's header and the reason, under the error's status code (404 for an address that names nothing). A visitor who is not signed in is sent to the sign-in page. The JSON routes under `/api/` and git under `/git/` keep their JSON and plain-text errors. `/api/submissions/<id>` gives a submission with its check report and, under `winner`, what the winner check found when it had one, with its security review under `security_review`, which the agent miner reads to tell its agent why a winner was not merged. `/api/direct` lists the direct pushes, and `/api/rounds/current` gives a direct miner the staging head and, for each project, its direct ref, whether a push is still to merge and what became of the last one.

The pages take their colours, spacing and type from the theme tokens (`theme.json`, a copy of the tool SDK's that a test keeps equal). Their controls are their own, written to Openware stylesheet's meaning for the same words: a plain `button` is neutral, `class="primary"` marks the main action and `class="danger"` a destructive one, a disabled button is drawn as one, and an error is a `notice notice--danger`. The rules for buttons, fields, tables and badges, and the tone of each status badge, are in `subnet/shared/src/openware_shared/pagestyle.py`, which the agent miner's page uses too, so the same control and the same status look alike on both.

## Tests

- `uv run pytest devsim/tests harness/tests/units agent-miner/tests`: unit tests, seconds; no builds or browsers. The servers they start, a sim for the git and round tests and the stub model, take ports the system picks, so they run beside a sim or a `-m devsim` test on this machine.
- `uv run pytest -m devsim devsim/tests/test_end_to_end.py -s`: the whole loop on this machine with scripted miners pushing the recorded submissions, a throwaway platform stack on ports 4173, 4174 and 4176, browser runs on 4177 and 4178 and the sim on 4179. It builds the repository and runs browsers, so it takes a long time.
- `uv run pytest -m devsim agent-miner/tests/test_agent_live.py -s`: one round on this machine with two agent miners, a CLI-mode miner with a fake agent and an API-mode miner with a stub model, each installing, checking and pushing for real. The sim runs on port 4179, the stub model on 4180 and browser runs on 4177 and 4178. It takes a long time.
