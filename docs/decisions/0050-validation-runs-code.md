# D50: Validation runs code tests; the winner check runs the browser

Status: accepted. Replaces the acceptance tests of [D42](0042-development-sim.md) and [D49](0049-native-tools.md), and amends [D13](0013-bugs.md).

## Context

Each criterion and bug had one Playwright test that clicked through the tool in a browser, or through a native tool's accessibility tree. Every submission ran them, and every base ran them in three browsers: about 5 seconds a test, with about 640 tests across the projects, most for features no one has built yet. Validation only has to decide, with fair confidence, that the functionality is there and nothing broke. Checking that the interface works can wait until a round has a winner, and run on the owner's server.

## Decision

- **Validation tests are code.** Each criterion and bug has one Vitest test, titled with its id, in the project's validation folders (`product/projects.yaml`, default `tests/validation/<project>`). It opens files in the tool's headless session, runs the commands the spec lists and checks the state and the saved file. A whole project's tests take seconds. Projects with the same criteria share tests: the two audio editors share `tests/validation/audio`.
- **The headless session.** A browser tool exports `createSession` from `src/headless.ts`, which runs in Node without a DOM; a native tool builds a `headless` binary that answers the same calls as lines of JSON. The contract and each tool's state type are in `packages/tool-sdk/src/headless/`. The interface shows the session's state and runs every command through it.
- **The spec says how.** Features list their `commands`, with arguments and shortcuts; controls name the `command` they run, their `menu` path and their `dialog`; `ui_check` sets the tool up for the winner check.
- **The check.** Static steps, the build (a native tool's headless binary), the ratchet, then the validation tests. Every test that passes on the base must still pass; one that fails runs once more first. Bases run the same steps and tests, so a base takes minutes, not an hour.
- **The winner check.** The best submission of a round goes through the interface check (each control and shortcut, for every command the build implements), the tool's own browser tests and the accessibility spec, in Chromium, Firefox and WebKit or the native session, compared with the same run on staging. New issues have a severity: high for security, medium for something that stopped working, low for a new accessibility violation. A winner with an issue is not merged and loses `winner_check.penalty` for its worst issue from its score, which can fall below 0; the next best goes through the check. The promotion test runs the interface check on staging, where every failure counts.
- **Quality.** Accessibility leaves the validation score, as it needs a browser. The tests component counts the miner's own unit tests in a completed feature's directory.
- **Drafts.** The owner writes requests on the sim's owner pages; a Claude Code session turns each into spec entries and validation tests, and the owner pushes it live ([docs/validation.md](../validation.md)).

## Consequences

A submission's check no longer needs a browser, a display or audio devices, so miners check on any computer, native tools included once their headless binary builds. Tools must keep their logic apart from their interface, behind the headless session. Staging's tools have no session yet, so every criterion is open until miners add one and wire each feature into it.

A winner's check takes as long as its browser runs, once per round, and staging's run is kept per commit. The penalty is for a fault the winner's own change brings, found before it merges, so it is the miner's; D13's rule stands for bugs found later, whose cause is unclear.

This covers the development sim's check, which its validator and miners share. The public subnet's Docker pipeline (`pipeline.py`) still runs the earlier claim checks with browser tests, and is not changed here.
