# D67: The checks hold against cheating and escape

Status: accepted. Builds on [D50](0050-validation-runs-code.md), [D58](0058-public-subnet-validates-with-code.md) and [D66](0066-ai-security-review-in-the-owner-checks.md).

## Context

A security review of the validator and the owner's checks found ways for a submission to win or harm without working honestly: tool code ran in the test's own process and could change its own results, hard-coded answers for the public fixtures passed every check, a native tool could start other programs, its winner check recorded nothing it did, and the AI review could be stalled or fooled by splitting a change.

## Decision

- **Sessions apart from the tests.** A browser tool's validation session runs in a Node process of its own under Node's permission model, one per test file, with none of the validator's environment. The security scan also counts `global` as the global object and flags the text `"constructor"`.
- **Seeds.** Tests whose result could be prepared in advance build their inputs from a seed. Validation uses the public seed, so it stays deterministic and visible to miners. The winner check reruns the winner's newly passing tests with a fresh seed; a test that then fails is a medium issue.
- **Native tools start no program.** `tools/clippy.toml` bans `std::process::Command` and the socket types by resolved name, and no change may add a Clippy config of its own.
- **The native winner check watches.** The tool runs under strace; each connection attempt and program start is a high issue, and a session that cannot watch counts as a check that could not run.
- **The AI review reads more and cannot be stalled.** It reads each changed file whole, leaves out the tool's own tests, and a change that keeps the model from answering while a known clean change gets an answer is a critical finding. The rubric makes code that behaves differently under test a high finding.
- **The dev sim's checks write only their own folders.** Each command sees the work folder read-only apart from its own tree and output folders, and finished bases, dependencies, crates and cache entries belong to root.

## Consequences

- Validation of a browser project takes about half a second longer per test file, for loading the tool in its own process.
- The winner check runs part of the validation tests a second time, only for a winner that passed everything before it.
- A native winner check needs strace beside the session's other packages.
- Tests keep fixtures where their result does not depend on the input, or where the tests cannot make the file, such as MP3.
