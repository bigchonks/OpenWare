# Validation tests and the winner check

The validator decides each submission with code tests: one per spec criterion and bug, titled with its id, run in Node against the tool's headless session. Nothing runs in a browser and nothing is clicked, so a whole project's tests take seconds. The tests only need to be fairly sure the functionality is there and nothing broke.

The browser comes in only after validation, once per round, on the owner's server: the winner check runs on the round's best submission before it merges, and the development sim's full test runs the same check on staging when the owner asks for it.

The public subnet and the development sim both work this way, with the same tests and the same check. The decisions are [D50](decisions/0050-validation-runs-code.md) for the sim and [D58](decisions/0058-public-subnet-validates-with-code.md) for the subnet. Where the two differ, this page says so; [harness.md](harness.md) describes the subnet's pipeline and [devsim.md](devsim.md) the sim.

## The headless session

Every tool exposes its document, its commands and its output to code, through the session described in [`packages/tool-sdk/src/headless/index.ts`](../packages/tool-sdk/src/headless/index.ts):

| Call | What it does |
|---|---|
| `open(files)` | Opens files as the tool's Open does |
| `run(command, args)` | Runs a command the spec lists, with its arguments; resolves with its result, if it has one |
| `state()` | The tool's state as plain data, in the shape of its state type |
| `save(options)` | Saves or exports as the tool's Save or Export does, and returns the file |
| `commands()` | The ids of the commands this build implements |

A browser tool exports `createSession` from `tools/<tool>/src/headless.ts`. That module and everything it imports run in Node, without a DOM. A native tool builds a `headless` binary from `src/bin/headless.rs`, which answers the same calls as lines of JSON (`NativeRequest` in the same file). The test support in [`tests/harness/validation.ts`](../tests/harness/validation.ts) gives both the same shape, so one test serves a browser tool and a native tool with the same criteria. Each native session starts the binary with a new, empty home folder (`HOME` and the `XDG_CONFIG_HOME`, `XDG_DATA_HOME`, `XDG_STATE_HOME` and `XDG_CACHE_HOME` folders inside it) and removes it when the session closes, so settings and recovery files that a tool keeps on disk never reach another session. Windows does not take its folders from these variables, so there a session uses the user's own. The binary's standard output carries its answers and nothing else: any other line fails the request it is answering, with the line in the message. The support asks the binary for its state after each open, run and save, even when the call failed, and `state()` returns that answer.

A browser tool's code never runs in the test's own process either. `session()` and `opened()` use one Node process for each of the run's workers, replaced after 20 test files, that runs [`tests/harness/headless-child.ts`](../tests/harness/headless-child.ts) under Node's permission model: it reads only the repository, its installed packages, the build of the tool it starts from ([harness.md](harness.md#validation-tests)) and its own temporary folder, writes only that folder, and can start no program or worker, load no addon and reach no network. It gets none of the validator's environment apart from the time zone and language, and an empty `NODE_OPTIONS`, so nothing can loosen those limits. So a tool cannot change the test runner, its results or the report. Each `session()` is an independent fresh session in that process, ended with its test; a test that ends with a command still running hands the next test a new process. The bad-input tests' `ownSession()` gets a process of its own each time, under the same limits. Values travel as JSON lines with a small tagged encoding ([`tests/harness/headless-protocol.ts`](../tests/harness/headless-protocol.ts)), so `undefined`, `NaN`, infinities, `-0`, bigints, dates, maps, sets and binary data arrive exactly as the tool returned them. Files go to the process by path and saves come back through a path in its folder.

A browser tool's `createSession` takes the part of the bridge a session may use (`HeadlessPlatform` in the same file): the state of the Openware session the tool runs in (`session.state`) and the tool's scratch storage. The interface passes the `Openware` that `connect()` gave it. The test support gives each session the SDK's in-memory shell, which grants what the tool's `tool.yaml` declares of the two: `session(env, platform)` starts a session with a saved state and scratch files, `platformOf(tool)` gives the state the session saved, every save with its title, and its scratch files, and `reopen(tool)` starts a session as the sessions sidebar reopens one, with the state the tool saved last and, as on the same device, its scratch files. A session restores what the platform gives before `createSession` resolves. A native tool's session has no bridge.

Tests of people working on one document at the same time use `share(tool)`: it opens the document in a second session, in a process of its own, and gives both with `meet()`, after which each has taken in what the other did since they last met, and knows what the other has selected. The two are called `PEOPLE.one` and `PEOPLE.other`.

The interface uses the same session. It shows the session's state and runs every command through it: a browser tool creates its session with `trackSession`, which records each command it runs for the winner check; a native tool records them in the file `OPENWARE_COMMAND_LOG` names, opens the files on its command line and runs the commands in `OPENWARE_SETUP` before it shows its window.

Each tool's state type is in `packages/tool-sdk/src/headless/<tool>.ts`, such as `PdfState` and `AudioState`. Miners implement it; the owner adds fields as features need them.

## The spec's part

| Field | Where | What it says |
|---|---|---|
| `commands` | each feature | The commands the feature adds: `id`, `summary`, `args` (each argument and what it holds; a dialog setting is written with its default and its range or options, see [Settings](#settings)), `presets` (the factory presets its dialog offers), `result`, `shortcut` (default keys, such as `Ctrl+Shift+Z`), `focus` (the control that must have the keyboard focus for the shortcut, when not the tool's) |
| `command` | each control | The command the control runs |
| `menu` | a menu item | The menu bar button, then each submenu down to the one holding the item |
| `dialog`, `opens` | a control | The dialog the control is in, or the one it opens |
| `sounds` | a native tool's control that plays audio | The criterion that says so, such as `audio.playback.sound`. Once a build meets it, the winner check records the playback device while it uses the control and expects to hear sound. It also starts the tool with a minute of audio at another sample rate beside the `ui_check` fixtures, and expects to hear sound within two seconds of using the control |
| `ui_check` | the top | Fixtures the winner check opens, commands it runs before it checks each control, `workspace`: the part that holds the work, whose room [on a phone](#on-a-phone) is measured, and `focus`: the control that holds the keyboard focus while it presses a shortcut, such as the track area |

`open` and `save` are commands every tool has: they are the session's own open and save.

## Writing validation tests

[Writing specs and their tests](writing-specs.md) has the rules for the words of a criterion and for a fair test. This section says how the tests work.

Each project lists its test folders in [`product/projects.yaml`](../product/projects.yaml) (`validation`, by default `tests/validation/<project>`). The desktop audio editor has two, `tests/validation/audio` and `tests/validation/audio-editor-native`.

- One `test("<id>", ...)` per criterion and bug, with the id as the only title, in a file named after its feature. `support.ts` in each folder holds the shared helpers.
- The criterion text is what counts. A test opens the fixtures, runs the commands for "given" and "when", then checks `state()` or the saved file. Keep it to what makes the criterion fairly sure.
- Input files are in `product/fixtures/<project>/`, described in the spec's header comment.
- `uv run openware-devsim acceptance check --project <project>` (from `subnet/`) lists the tests without running them and fails unless every criterion and bug has exactly one test and every title is a spec id.
- In the sim, a miner runs chosen test files against the working tree with `agent-miner check --files <test files>`, which needs no variables ([miner guide](guides/devsim-miner.md)). On the subnet, `miner check --project <project>` runs every test of the project in the sandbox, as validators do ([miner guide](guides/miner.md)).
- The harness runs the tests with `node node_modules/vitest/vitest.mjs run -c tests/harness/vitest.validation.config.ts`, in the sim directly and on the subnet in a sandbox container, and says what to run in the variables `OPENWARE_PROJECT`, `OPENWARE_TOOL` and `OPENWARE_FILES`, with `OPENWARE_HEADLESS` naming a native tool's binary by its absolute path and `OPENWARE_SETTINGS` a file the harness writes with the spec's [settings](#settings). To run the tests against another binary by hand, such as the `openware-native` crate's reference session, put the four in front of that command on Linux or macOS: `OPENWARE_PROJECT=<project> OPENWARE_TOOL=<tool> OPENWARE_FILES=<files> OPENWARE_HEADLESS=<absolute path of the binary> node ...`. The settings tests need the harness, which writes their file.

### Update sites for native tools

A native tool reads its version and its updates through the `openware-native` crate ([D52](decisions/0052-versions-and-in-app-updates.md)), so its update tests need a site to read. `updateSites` in [`tests/harness/updates.ts`](../tests/harness/updates.ts) starts a local site for each channel, with downloads signed by a key made for the test, and returns the environment for `session(env)`:

```ts
const sites = await updateSites("audio-editor-native", "1.4.2", { stable: { version: "1.5.0" } });
const tool = await session<AudioState>(sites.env);
```

The environment names the crate's test settings file: the installed version, the sites, the public key and a file that an installed update is written to in place of the running binary. Only debug builds read it, and the headless binary is one. A release can carry a fault, a wrong signature or a wrong file, and a channel can be `"unreachable"`.

The crate's `examples/headless.rs` is a reference session with only these commands, and the update tests pass against it ([`packages/native-sdk/README.md`](../packages/native-sdk/README.md#reference-session)).

### Settings

A setting of a dialog, such as Reverb's Room Size, is an argument written with what the dialog shows for it:

```yaml
args:
  roomSize: {about: "Room Size in percent", default: 75, min: 0, max: 100}
  noiseType: {about: "white, pink or brownian", default: white, options: [white, pink, brownian]}
  wetOnly: {about: "true or false", default: false}
presets: ["Vocal I", "Cathedral"]
```

`default` is the value the dialog opens with. A number can have `min` and `max`, a choice its `options`. An argument whose opening value depends on the selection, such as Amplify's gain, stays plain text.

Every feature with settings has one criterion named `<feature>.settings`, and its test is one line in [`tests/validation/audio/settings.test.ts`](../tests/validation/audio/settings.test.ts). With `tone.wav` imported and selected, the test asks `effect.settings` what each dialog shows and expects three things: every setting opens at its default, a setting changed to another value it allows shows that value, and each factory preset can be chosen and changes at least one setting. It applies nothing, so it takes milliseconds. A setting's effect on the sound is for the feature's other criteria to check.

### Conventions

- **Command ids** are `<area>.<action>`: the menu (`file`, `edit`, `select`, `effect`, `generate`, `analyze`, ...) or the thing acted on (`pages`, `track`, `clip`, `label`, `history`), then the item's name in lowercase with hyphens. One command per menu item or button. A toggle takes an optional `on`.
- **Targets.** A command acts on the selection, which tests set first with a selection command. Arguments are only for dialog settings (named after the label, in its unit), the item the mouse acts on (a 0-based index) and positions the mouse gives.
- **Files.** A command whose control opens a file chooser takes `files`. Every file the tool writes goes through `save`.
- **Problems** reject with the text the interface shows, change nothing and set `state().problem`. A command whose control is disabled is listed in `state().disabled`, and running it changes nothing.
- **Questions**, such as Save changes?, take the answer as an argument; without it the command rejects with the question.
- Time passes only through a command (such as `transport.wait`), so playback is checked without waiting.

### Bad-input tests

Beside the tests of the criteria, each project has one test per command of its spec, titled `<command> takes bad input`, in `hostile.test.ts` of its validation folder. The owner writes none of them by hand: `tests/harness/hostile.ts` reads the spec and declares them.

A test starts the tool in a process of its own, in the state the `ui_check` gives, and sends the command up to twelve sets of arguments no careful caller would send: none at all, an argument it does not have, then each argument in turn as a number far too large, nothing, a negative number, values just outside its range, and values of the wrong kind. A case the tool takes that changes the document is followed by a new session, so every case starts from the same document. The test has one of three outcomes:

| Outcome | When |
|---|---|
| passed | The tool answered every case within 20 seconds, with a result or a problem, and still answers afterwards |
| failed | A case got no answer within 60 seconds, or the tool's process ended. The message names the case |
| skipped | Every case was answered, but one took between 20 and 60 seconds |

A test that passes on the base may not fail on a change, as for every validation test, and a skipped test fails nothing: the wait that fails is three times the wait that still passes, so a busy machine turns no pass into a failure. A command the build does not implement rejects as unknown and passes, so a command arrives handling bad input, and one that learns to keeps doing so. A command that fails its test today blocks nothing until it is fixed. These tests carry no score.

A browser tool's session runs in a Node process for these tests (`tests/harness/headless-child.ts`), which speaks as a native tool's headless binary does, so a command that never returns stops that process and not the test run.

### Damaged-file tests

People open broken files. A tool answers one with a result or a problem and keeps working. The damaged-file tests ([D77](decisions/0077-damaged-files-in-the-winner-check.md)) see to that, and they are no validation tests: validation never runs them, and they are kept in `tests/damaged/<project>.test.ts`, outside the validation folders. Each project's file lists the ways a file gets into the tool, which are `open` and the commands that read a file in a way of their own, and the fixtures for each. A new kind of file, or a command that reads one, gets a line there.

Each pair of a fixture and a way in is one test, titled such as `tone.flac damaged takes no harm`. It gives the tool 14 copies of the fixture with damage drawn from the run's [seed](#seeds) ([`tests/harness/damage.ts`](../tests/harness/damage.ts)): an empty file, another type's content, a file cut short, bytes changed, zeroed, repeated or removed, and what fits the format. In a WAV, AIFF, MIDI, FLAC, Ogg, MP4, PNG or JPEG file that is a length, a count or a size set to an extreme value, with the checksums put right so that the reader believes it. In a PDF it is a number, a reference that makes a loop, or a missing object. In a Word or PowerPoint file most of the damage is inside the parts: XML cut short or nested 10,000 deep, attributes that are huge, negative or no number, a missing part, a relationship to nowhere or to itself.

The tool runs in a process of its own ([`tests/harness/damaged.ts`](../tests/harness/damaged.ts)), as in the bad-input tests, that can take 1.5 GB of memory, so a small file that claims to be enormous cannot fill the computer. The limit works on Linux only. A copy the tool takes is also saved.

| Outcome | When |
|---|---|
| passed | The tool answered every copy within 20 seconds and still works |
| failed | A copy got no answer within 60 seconds, or ended the tool's process. Or the tool refused a copy and the open document changed all the same, or the tool no longer takes the undamaged file. The message names the fixture, the damage and the seed |
| skipped | A copy took between 20 and 60 seconds to answer; the test gives no more copies after it. Or the test could say nothing about damaged files: the tool does not start with a good file open, as one nobody has built yet does not, or the computer ended its process because its memory was in use |

To run a project's tests by hand, a miner in the sim uses `agent-miner check --files tests/damaged/<project>.test.ts`. The files that failed are kept in the `damaged-files` folder of the run, which the message names. Anyone else, on Linux or macOS, from the repository root:

```sh
OPENWARE_PROJECT=press OPENWARE_TOOL=press OPENWARE_FILES=tests/damaged/press.test.ts \
OPENWARE_REPORT=/tmp/damaged/report.json OPENWARE_DAMAGED_FILES=/tmp/damaged/files \
node node_modules/vitest/vitest.mjs run -c tests/harness/vitest.validation.config.ts
```

`OPENWARE_SEED=<seed>` tries other damage, or makes the files of an earlier run again, and `OPENWARE_DAMAGED_FILES` is where each file that fails a test is written. A native tool also needs `OPENWARE_HEADLESS`, as its validation tests do.

A tool's fault that these tests find becomes a bug in the spec, whose validation test hands `takesDamagedFiles` the damage that shows it: a copy of the fixture with a few bytes changed, or with one part changed by `withPart`.

### Seeds

A test whose criterion has an exact result a tool could prepare in advance builds its input from the run's seed instead of reading a fixture ([`tests/harness/seed.ts`](../tests/harness/seed.ts)). `random("<test id>")` gives the test values of its own. From them it makes its documents, tones, label files and settings, each as its fixture is made (`makeDocument`, `makeTone`, `makeGap` and the like in the folder's support file), and works out what it expects. The seed is `OPENWARE_SEED`, or the public default `openware` when it is not set. Validation never sets it, so a miner's check runs exactly the inputs a validator's does; the [winner check](#the-winner-check) runs the newly passing tests again with a seed nobody knows in advance. Tests whose results do not depend on their inputs, and those that need files the tests cannot make, such as MP3, Ogg Vorbis and Opus, keep their fixtures.

### How good the tests are

`tests/mutation/run.ts` measures the validation tests themselves ([D76](decisions/0076-mutation-testing-the-validation-tests.md)). It takes a working tool, puts one small bug at a time into it, such as `<` in place of `<=` or a call left out, and sees whether a test that passed before now fails. A bug that no test notices, a survivor, marks behaviour a miner could break and still be paid for. The owner runs it on demand on the server; it never runs on submissions and is no part of their check.

```sh
node tests/mutation/run.ts --project press --tools /root/.openware-dev/testnet-gateway/repo.git --ref staging --work /root/mutation/press --sample 100
```

`--tools` is the git repository that has the tool, and `--ref` the branch or commit of it. The tests, the spec and the platform's packages are the working tree's. `--work` is a new folder outside the repository, on the same disk, and nothing is written anywhere else. The run then:

1. copies the repository into the folder with that tool, and runs the project's tests on it. Tests that fail already are left out from here on, and so are the bad-input tests unless `--bad-input` is given;
2. puts every bug it can think of into the code behind the tool's headless session, each behind a switch that is off, and runs the tests again. They must all pass as before. This also shows which bugs each test file reaches;
3. picks `--sample` of the bugs a test reaches, spread evenly over the spec's features, and turns them on one at a time. Each runs only the test files that reach it, one of its own feature first and alone, then the others together, and stops at the first failure that comes twice in a file that runs alone.

| Outcome | What it means |
|---|---|
| caught | A test failed, or the tool's process ended, and again when the file ran once more, as a validator runs a failed test again |
| time limit | A test took too long, twice in a row, as when a bug makes a loop endless: 20 seconds as in validation, or four times what its whole file takes without a bug when that is longer. It counts as caught, and the report also gives it apart, because a busy server can be slow for other reasons |
| survived | Every test that ran the changed code still passed |
| reached by no test | No passing test runs that code. These are never tried. Often it is interface code beside a feature's logic, sometimes a gap in the tests |

`report.md` and `report.json` in the folder give the share caught for each feature and, for each survivor, its file and line, the code before and after, and the test files that ran without noticing. Read a survivor as a question: some changes make no difference anyone could see, the others need a stricter test.

Results are kept as they come. `--resume` goes on in the same folder after a stop, or with a larger `--sample`, which holds the smaller one. `--shard 1/3` tries only that part of the sample; start the other parts with `--resume` once the first has made its copy, and the reports cover all of them. After a change to the tests or the tool, use a new folder.

What a tool's language needs is one interface, `Backend` in [`tests/mutation/backend.ts`](../tests/mutation/backend.ts): make the tool ready to run, make the copy with every bug behind its switch, and name the environment for its tests. Browser tools have one, and so do native tools.

A native tool's headless binary is built twice, as its author wrote it and with every bug behind its switch, and then only run. `tests/mutation/rust` lists the bugs; those that do not fit the types around them are taken out until the copy compiles, and the run says how many that were. The window's code, constants and the insides of macros other than `vec!` get none. The crates it uses come from `target/native-vendor`, which `scripts/native-vendor.sh` fills, and are compiled in the work folder, which takes about 15 minutes and 1.5 GB. No other checkout's build folder is used.

```sh
RUSTUP_HOME=/opt/openware-toolchains/rustup node tests/mutation/run.ts --project audio-editor-native --tools /root/.suite-dev/sim/repo.git --ref staging --work /root/mutation/audio-editor-native --sample 100
```

### Controls the winner check can use

The winner check opens the `ui_check` fixtures, runs its setup, then for each control with a `command` of a feature the build has (one of its criteria or bugs passes validation, or the build implements one of its commands): opens the dialog through the control that `opens` it, follows the `menu` path, uses the control as a person would and expects the command in the log: a click; text typed into a text box, then Enter; the Right arrow on a slider; the Up arrow on a number field; the Down arrow and Enter on a combo box. A menu item is found whether it is a plain item, a menuitemcheckbox or a menuitemradio, as the spec's rule for menus has it. It also presses every listed shortcut, with the keyboard focus on the command's `focus`, or the tool's `ui_check` focus, or else in the tool's document. So give a control a `command` only where that works:

- not on a control that is absent after the setup, such as the Open button of an empty workspace;
- not on a text box that appears only while editing, or that needs a valid value;
- not on a control in a dialog whose opener is disabled after the setup.

A control that is present but disabled passes, and a setup command the build does not implement yet is left out. List a shortcut only when pressing it with that focus runs the command directly; a key that acts on one focused item, such as Alt and an arrow on a focused page, belongs in the command's summary instead. Once a tool meets any criterion, its interface must use the headless session (`trackSession`, or the native command log); before that, nothing in the interface check counts against it. The interface's session has 30 seconds to open the `ui_check` fixtures and run the setup, and a native tool's headless binary has 10 seconds to list its commands. One that takes longer counts as a session that is not used, and none of its controls and shortcuts are checked.

## The winner check

When a round closes, its submissions are validated and ranked. The best one goes through the winner check before it merges:

1. The tool is built: a browser tool's bundle, or a native tool's release binary.
2. In Chromium, Firefox and WebKit and [on a phone](#on-a-phone), or in the native session: the interface check (each control and shortcut above, for every command the build implements) and, for a browser tool, the accessibility spec. A failure runs once more before it counts. Tests a miner wrote for its own tool are not run: nothing a miner writes decides anything on our side.
3. The same run on the staging commit it builds on, kept for every winner on that commit, says what is new. A merged winner's own run is kept as staging's on the commit it became, and a kept run stands for later commits until something the check reads changes, as a project's results do, so staging's run is seldom made twice.
4. Once everything above passed, the winner's newly passing validation tests run again with a seed drawn as the check runs ([Seeds](#seeds)): the tests that pass on the winner and not on main or staging, apart from the bad-input tests, whose inputs come from the spec and whose outcomes depend on timing. For a native tool the sim first builds the headless binary in the checked tree. A test that fails, and fails again when its file runs once more, is a medium issue, unpredictable values, naming the test and the seed: it passed with the public inputs because the tool returned results prepared for them. A rerun that reaches the validation time limit is the same issue; one that leaves no result means the check could not run. There is no rerun with scripted evidence.
5. Once everything above passed, the project's [damaged-file tests](#damaged-file-tests) run on the winner with the public seed, so a miner can run beforehand exactly what runs here. When one fails, the same tests run on staging, and those it does not pass are kept with the commit. A test that staging passes, and that fails again when the tests run once more on the winner, is a medium issue, damaged files, naming the file and the damage. That holds for a kind of file the winner is the first to open too: staging refuses it, which passes. A run that leaves no result means the check could not run: the tool runs in processes of its own, so the fault is the server's.
6. Once everything above passed, the AI model reviews the winner's change against [`product/audit-rubric.md`](../product/audit-rubric.md) ([subnet.md](subnet.md#security-reviews)). Its high and critical findings are issues; its medium and low findings are shown to the owner and block nothing. Without an AI model set, this step is skipped. A model that cannot be reached is a check that cannot run.

Each new problem is an issue:

| Severity | Issue |
|---|---|
| high | A security issue: a request to an origin outside the platform, a peer connection (WebRTC), a content policy violation, a native tool's connection attempt or program start, or a high or critical finding of the AI security review |
| medium | A test that passed with the public seed fails with a fresh one ([Seeds](#seeds)), a damaged file that staging handles stops the tool ([Damaged-file tests](#damaged-file-tests)), or something stopped working or does not work: the build, an interface check, a run that reached the step's time limit (`interface` in `limits.step_seconds`) before every test ran, or a run that ended before any test ran, as when one of the tool's test files cannot be loaded |
| low | A lesser fault: a new serious accessibility violation |

A native tool's winner check watches what the tool does. The native session ([`tests/harness/native-session.sh`](../tests/harness/native-session.sh)) starts the tool's app and its headless binary under strace, which records each connection they and every process they start attempt, and each program they start. Each is a finding in the run's security record, as a browser tool's requests are, and each one that staging's run does not have is a high issue: a connection names its address and port, such as `203.0.113.7 port 443` or `127.0.0.53 port 53, a name lookup`, or its socket; a program names its path and arguments. A connection counts whether or not it succeeded, except to the session's own sockets (its display, its D-Bus and accessibility buses and its sound server), to the C library's name service cache socket, which it tries on every user lookup, and to a loopback port one of the tool's own processes listens on, as the platform's crate does to hand files to an open window or to let an agent in. The tool's own program is no finding, nor is anything the session itself starts. A trace that cannot be read or was changed, and a record line that is no finding, are high issues too. Before any test the session checks with a probe that a connection and a program start are recorded; a session that cannot watch the tool, such as one without strace, runs no test, and the check counts as one that could not run.

A winner with an issue is not merged. Its score loses the penalty for its worst issue (`winner_check.penalty` in [`product/scoring.yaml`](../product/scoring.yaml); the score can fall below 0), and the next best submission goes through the check. A check that cannot run, such as one whose browsers do not start, merges nothing that round and penalises no one. Staging's own run reaching the time limit, or ending before any test ran, is such a case: it is no baseline and is not kept, and nothing of the project merges on that commit until its run fits the limit. So is a build the server itself stopped, could not start or left without disk, on staging or on the winner: only a build the compiler or bundler refused, or one that ran over its time, counts against the tree that was built.

### On a phone

A browser tool's interface check runs a fourth time, as `phone`: in WebKit, the engine of every iPhone browser, with an iPhone's screen of 390 x 664 pixels, at one pixel each to save time, and a finger ([D80](decisions/0080-apps-on-phones.md)). It leaves the shortcuts out and taps where the other runs click. A menu the tool keeps behind its Menu button is reached through it.

Three more things are looked at there, by [`tests/harness/phone-support.ts`](../tests/harness/phone-support.ts):

| Check | Fails when |
|---|---|
| The tool fits the screen, upright and on its side | It is wider than the screen, a control lies off the side where no swipe reaches it, or a button is under 24 pixels high or wide |
| The work has its room, upright | The spec's `ui_check` names a `workspace` and it has less than about half of the tool's height |
| Each dialog fits the screen | It, or a control in it, runs off the side |

A failure is an issue as in the other runs, and only when it is new. A tool that never fitted a phone is not held up by it, but one that fits can no longer lose that, and a new app has to fit from its first feature. The default miner's [`look`](guides/default-miner.md#look-at-your-work) lists the same things beside its picture of the phone, so a miner sees them first.

An app from before this rule lists the work as a bug, `<prefix>.workspace.bug-phone`. Its validation test ([`tests/harness/phones.ts`](../tests/harness/phones.ts)) runs without a browser, so it reads the source: whether the menus, the toolbar, the closable panels and Select Several are Openware's phone parts, and whether what is dragged follows a finger. Once it passes it has to keep passing. How the result looks, only the phone run measures.

### On the public subnet

The coordinator's merge queue runs the same check on each project's best submission, as the last gate of its merge check ([harness.md](harness.md#the-winner-check)). What differs from the sim:

| | Development sim | Public subnet |
|---|---|---|
| Where the check runs | On the sim's server, without containers | On the coordinator's server, in sandbox containers without network |
| What the winner is compared with | Staging's run on the commit the winner builds on | Main's run on the commit the winner was rebased onto |
| What is used | Every control and shortcut, in every browser and on the phone | What the change can have broken ([below](#what-a-winner-is-checked-for)) |
| Damaged-file tests | On the winner's tree and staging's built base | On the winner and main, each in a container of its own |
| The build | Part of the check: a build the compiler or bundler refused is an issue | A gate before the check: a submission that does not build fails with `MINER_BUILD` and never reaches it |
| Tools | Browser and native tools | Browser tools. The subnet's pipeline does not evaluate native projects yet |
| Where the penalty goes | Off the submission's score in the sim | Into the round's ledger record, which lowers the miner's weight by that share of what the submission was worth ([incentives.md](incentives.md#what-a-miners-work-is-worth)) |
| The submission afterwards | Its failed check stands for that staging commit, without a second run or a second penalty | Ends with `MINER_WINNER_CHECK` |

A check that cannot run merges nothing for the project that round and penalises no one, on both. The subnet runs it once more first.

#### What a winner is checked for

Using every control of a large app in every browser takes over half an hour, too long for each winner of an hourly round ([D92](decisions/0092-winners-checked-by-change.md)). So the subnet checks a winner by its change (`changed_by` in [`local/winner.py`](../subnet/harness/src/openware_harness/local/winner.py)):

| Controls and shortcuts | Where they are used |
|---|---|
| Of each feature whose folder the change touches, or which the change newly meets a criterion or fixes a bug of | Chromium, Firefox, WebKit and the phone |
| All others, when the change touches anything outside the features' folders, such as `src/model` or `src/app` | Chromium |
| All others, when it touches only features' folders | Nowhere |

Whether the tool fits a phone, follows the language and opens accessibly is always checked. Main runs only the tests that have a problem on the winner. The tests main was last seen to fail are left out for the winner too: they say nothing about it, and each failure takes far longer than a success. The list is in `cache/known-failures/<project>.json`, and the daily whole check makes it anew. What main passes and the winner does not then runs once more on the winner, so that a slow moment of the server refuses nobody.

Once a day, before a scheduled promotion, each tool that changed has the whole check, on the staging build that is to go to production ([subnet.md](subnet.md#the-staging-review)).

## Spec drafts

On the sim's owner pages, Drafts takes a feature request or a bug in the owner's words. Build with Claude starts a Claude Code session in a copy of the owner's files, which writes the spec entries, commands, controls, state fields and validation tests, and checks them as this page says. Of the sim's commands the session may run one, the coverage check of its own copy, with a data folder of the draft's own; a session that runs over an hour is ended with everything it started. The sim then checks the draft itself: every spec it touches loads, every criterion and bug has one validation test, and the tests typecheck and lint. The owner can edit any of the draft's files, send notes back to the same session, and push it live. Pushing merges the draft into the working tree, each file three-way against the copy the draft started from, and queues the owner update. Drafts are kept in `product/drafts/`, which the owner update never copies to staging.
