# D78: The speed of every command is measured in the validation tests

Status: accepted. Builds on [D50](0050-validation-runs-code.md) and [D58](0058-public-subnet-validates-with-code.md). [D21](0021-benchmark-definitions.md) and [D46](0046-rust-benchmarks-count-fuel.md) still hold for the benchmarks a tool has.

## Context

A speedup counted only on a benchmark the owner had written and named in the spec. No product had one, so making a feature faster was worth nothing and making it slower went unnoticed. The validation tests already run every command on main and on the change.

## Options considered

- **Write benchmarks for every feature.** Exact, but each needs its own file, and a new tool starts without any.
- **Compare how long each validation test takes.** Nothing to write. On a busy machine the same test took between half and twice as long from one run to the next, and most of its time is the tool's start.
- **Compare the processor time of each command.** It leaves out the start, the waiting and the other work on the machine. The test fixtures are small, so most commands finish too fast to compare.

## Decision

- **Processor time by command, read from outside the tool's process** (`tests/harness/speed.ts`), so the tool cannot change the reading.
- **Speed tests on large files** (`tests/speed/<project>.test.ts`) beside the validation tests, so that the commands that do real work take long enough.
- **One run each raises a suspicion, repeated runs decide.** Only the tests that show the difference best run again, on main and on the change in turns, and most suspicions end after two runs.
- **A command must be 1.25 times faster to count.** Smaller differences are close to the noise of a busy machine.
- **A slower command is reported and fails nothing.** Completing a feature or making it safer can take more work, and the harness cannot tell that from carelessness. A slowdown the owner minds becomes a bug in the spec.
- **Worth by the feature's priority, once per feature.** Work that only moved to another command or to the tool's start is no speedup.

## Consequences

- The speed tests add up to half a minute to an evaluation, and a difference that has to be confirmed a few minutes, at most `max_seconds`.
- Work spread over several threads finishes sooner and takes the same processor time, so it does not count.
- A command no test gives enough work is not compared.
- Readings need Linux, as the validators' sandbox has. The development sim does not compare speed.
