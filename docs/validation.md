# Validation tests and the winner check

The validator decides each submission with code tests: one per spec criterion and bug, titled with its id, run in Node against the tool's headless session. Nothing runs in a browser and nothing is clicked, so a whole project's tests take seconds. The tests only need to be fairly sure the functionality is there and nothing broke.

The browser comes in only after validation, once per round, on the owner's server: the winner check runs on the round's best submission before it merges, and the promotion test runs the same check on staging before production. The decision is [D50](decisions/0050-validation-runs-code.md).

## The headless session

Every tool exposes its document, its commands and its output to code, through the session described in [`packages/tool-sdk/src/headless/index.ts`](../packages/tool-sdk/src/headless/index.ts):

| Call | What it does |
|---|---|
| `open(files)` | Opens files as the tool's Open does |
| `run(command, args)` | Runs a command the spec lists, with its arguments; resolves with its result, if it has one |
| `state()` | The tool's state as plain data, in the shape of its state type |
| `save(options)` | Saves or exports as the tool's Save or Export does, and returns the file |
| `commands()` | The ids of the commands this build implements |

A browser tool exports `createSession` from `tools/<tool>/src/headless.ts`. That module and everything it imports run in Node, without a DOM. A native tool builds a `headless` binary from `src/bin/headless.rs`, which answers the same calls as lines of JSON (`NativeRequest` in the same file). The test support in [`tests/harness/validation.ts`](../tests/harness/validation.ts) gives both the same shape, so one test serves a browser tool and a native tool with the same criteria.

The interface uses the same session. It shows the session's state and runs every command through it: a browser tool creates its session with `trackSession`, which records each command it runs for the winner check; a native tool records them in the file `SUITE_COMMAND_LOG` names, opens the files on its command line and runs the commands in `SUITE_SETUP` before it shows its window.

Each tool's state type is in `packages/tool-sdk/src/headless/<tool>.ts`, such as `PdfState` and `AudioState`. Miners implement it; the owner adds fields as features need them.

## The spec's part

| Field | Where | What it says |
|---|---|---|
| `commands` | each feature | The commands the feature adds: `id`, `summary`, `args` (each argument and what it holds), `result`, `shortcut` (default keys, such as `Ctrl+Shift+Z`), `focus` (the control that must have the keyboard focus for the shortcut, when not the tool's) |
| `command` | each control | The command the control runs |
| `menu` | a menu item | The menu bar button, then each submenu down to the one holding the item |
| `dialog`, `opens` | a control | The dialog the control is in, or the one it opens |
| `ui_check` | the top | Fixtures the winner check opens, commands it runs before it checks each control, and `focus`: the control that holds the keyboard focus while it presses a shortcut, such as the track area |

`open` and `save` are commands every tool has: they are the session's own open and save.

## Writing validation tests

Each project lists its test folders in [`product/projects.yaml`](../product/projects.yaml) (`validation`, by default `tests/validation/<project>`). The two audio editors share `tests/validation/audio`, with their own extra criteria in `tests/validation/audio-editor` and `tests/validation/audio-editor-native`.

- One `test("<id>", ...)` per criterion and bug, with the id as the only title, in a file named after its feature. `support.ts` in each folder holds the shared helpers.
- The criterion text is what counts. A test opens the fixtures, runs the commands for "given" and "when", then checks `state()` or the saved file. Keep it to what makes the criterion fairly sure.
- Input files are in `product/fixtures/<project>/`, described in the spec's header comment.
- `uv run suite-devsim acceptance check --project <project>` (from `subnet/`) lists the tests without running them and fails unless every criterion and bug has exactly one test and every title is a spec id.
- To run tests by hand against a tool: `SUITE_PROJECT=<project> SUITE_TOOL=<tool> SUITE_FILES=<files> node node_modules/vitest/vitest.mjs run -c tests/harness/vitest.validation.config.ts`, with `SUITE_HEADLESS=<binary>` for a native tool.

### Update sites for native tools

A native tool reads its version and its updates through the `suite-native` crate ([D52](decisions/0052-versions-and-in-app-updates.md)), so its update tests need a site to read. `updateSites` in [`tests/harness/updates.ts`](../tests/harness/updates.ts) starts a local site for each channel, with downloads signed by a key made for the test, and returns the environment for `session(env)`:

```ts
const sites = await updateSites("audio-editor-native", "1.4.2", { stable: { version: "1.5.0" } });
const tool = await session<AudioState>(sites.env);
```

The environment names the crate's test settings file: the installed version, the sites, the public key and a file that an installed update is written to in place of the running binary. Only debug builds read it, and the headless binary is one. A release can carry a fault, a wrong signature or a wrong file, and a channel can be `"unreachable"`.

The crate's `examples/headless.rs` is a reference session with only these commands, and the update tests pass against it ([`packages/native-sdk/README.md`](../packages/native-sdk/README.md#reference-session)).

### Conventions

- **Command ids** are `<area>.<action>`: the menu (`file`, `edit`, `select`, `effect`, `generate`, `analyze`, ...) or the thing acted on (`pages`, `track`, `clip`, `label`, `history`), then the item's name in lowercase with hyphens. One command per menu item or button. A toggle takes an optional `on`.
- **Targets.** A command acts on the selection, which tests set first with a selection command. Arguments are only for dialog settings (named after the label, in its unit), the item the mouse acts on (a 0-based index) and positions the mouse gives.
- **Files.** A command whose control opens a file chooser takes `files`. Every file the tool writes goes through `save`.
- **Problems** reject with the text the interface shows, change nothing and set `state().problem`. A command whose control is disabled is listed in `state().disabled`, and running it changes nothing.
- **Questions**, such as Save changes?, take the answer as an argument; without it the command rejects with the question.
- Time passes only through a command (such as `transport.wait`), so playback is checked without waiting.

### Controls the winner check can use

The winner check opens the `ui_check` fixtures, runs its setup, then for each control with a `command` of a feature the build has (one of its criteria or bugs passes validation, or the build implements one of its commands): opens the dialog through the control that `opens` it, follows the `menu` path, uses the control (a click; text typed into a text box; an arrow key on a slider or spin button; a choice from a combo box) and expects the command in the log. It also presses every listed shortcut, with the keyboard focus on the command's `focus`, or the tool's `ui_check` focus, or else in the tool's document. So give a control a `command` only where that works:

- not on a control that is absent after the setup, such as the Open button of an empty workspace;
- not on a text box that appears only while editing, or that needs a valid value;
- not on a control in a dialog whose opener is disabled after the setup.

A control that is present but disabled passes, and a setup command the build does not implement yet is left out. List a shortcut only when pressing it with that focus runs the command directly; a key that acts on one focused item, such as Alt and an arrow on a focused page, belongs in the command's summary instead. Once a tool meets any criterion, its interface must use the headless session (`trackSession`, or the native command log); before that, nothing in the interface check counts against it.

## The winner check

When a round closes, its submissions are validated and ranked. The best one goes through the winner check before it merges:

1. The tool is built: a browser tool's bundle, or a native tool's release binary.
2. In Chromium, Firefox and WebKit, or in the native session: the interface check (each control and shortcut above, for every command the build implements), the tool's own browser tests in `tools/<tool>/tests/e2e/` and, for a browser tool, the accessibility spec. A failure runs once more before it counts.
3. The same run on the staging commit it builds on, kept for every winner on that commit, says what is new.

Each new problem is an issue:

| Severity | Issue |
|---|---|
| high | A security issue: a request to an origin outside the platform, or a content policy violation |
| medium | Something stopped working or does not work: the build, an interface check, one of the tool's browser tests |
| low | A lesser fault: a new serious accessibility violation |

A winner with an issue is not merged. Its score loses the penalty for its worst issue (`winner_check.penalty` in [`product/scoring.yaml`](../product/scoring.yaml); the score can fall below 0), and the next best submission goes through the check. A check that cannot run, such as one whose browsers do not start, merges nothing that round and penalises no one.

## Spec drafts

On the sim's owner pages, Drafts takes a feature request or a bug in the owner's words. Build with Claude starts a Claude Code session in a copy of the owner's files, which writes the spec entries, commands, controls, state fields and validation tests, and checks them as this page says. The sim then checks the draft itself: every spec it touches loads, every criterion and bug has one validation test, and the tests typecheck and lint. The owner can edit any of the draft's files, send notes back to the same session, and push it live. Pushing merges the draft into the working tree, each file three-way against the copy the draft started from, and queues the owner update. Drafts are kept in `product/drafts/`, which the owner update never copies to staging.
