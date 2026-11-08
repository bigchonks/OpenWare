# D45: A claim may change any of the tool's code

Status: accepted.

## Context

A feature claim could change only its own feature's directory and the tool-wide `src/app/`, `src/model/` and `src/shared/`. A feature that needs another feature's code to change, such as page dragging extending the workspace's page grid, failed the scope gate, and so did a fix or speed-up in code another miner wrote. The gates already measure what such a change could break: every browser test on main must still pass, accessibility and the gated ratchet metrics must not get worse, no benchmark may slow down by more than 5%, and each claim must show a measured gain.

## Decision

An improvement counts whoever wrote the code it changes. A feature, bug or performance claim may change any of the tool's source: `src/`, crate sources and `tool.yaml`. A feature's browser tests in `tests/e2e/<feature>/` still change only with a claim on that feature, or a maintenance claim: main's tests are how the harness checks that a change loses nothing, so they are not rewritten along the way. This replaces the scope rule in [D32](0032-bugs-in-the-spec.md) and [D44](0044-tools-are-one-application.md).

## Consequences

A feature can be built into every part of the application it touches, and a fix or speed-up can go wherever the problem is. Behaviour that no browser test covers can change without the harness noticing, as it already could in shared code; the test that proved each met criterion stays on main and keeps that criterion covered. Wider changes make submissions in one round conflict more often; a carried-over submission that conflicts fails the rebase and is resubmitted on the new base. The 1,500-line diff limit still bounds each change.
