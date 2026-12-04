# D46: Rust benchmarks count fuel

Status: accepted.

## Context

Rust benchmarks ran through Criterion: 30 timed runs on main and on the candidate, alternating, with a Mann-Whitney test. Timing is noisy, so each validator measured a slightly different speedup, a gain under 5% could not be told from noise, and the runs took time on every submission. A speedup needs a measure that every validator reproduces exactly from one run, so re-running it is the proof and nothing else has to be trusted. Proofs of execution, such as ZK proofs, cost far more than the run they prove. Running the measurement on a service the miner pays for would let the miner control the result.

## Decision

A Rust benchmark counts fuel: the number of WebAssembly instructions its program runs.

- **The program.** The owner writes a plain Rust program in `tools/<tool>/bench/`, a `[[bench]]` target of the crate with `harness = false`. It reads its inputs from the paths it gets as arguments, does its setup, returns when `OPENWARE_SETUP_ONLY` is set, then runs the work and prints what must stay the same.
- **The count.** The harness builds the program for `wasm32-wasip1` in the release profile and runs it under wasmtime with fuel metering, once with `OPENWARE_SETUP_ONLY` and once without. The difference is the fuel of the work. WASI's random numbers and clocks are fixed, so a count is the same on every machine and every run.
- **Copies count by size.** wasmtime charges one unit of fuel for a bulk memory copy or fill of any size, so a change that turned loops into copies would look almost free. Binaryen's `wasm-opt` turns them back into loops before the count.
- **Functionality.** The program's output must be the same on main and on the candidate. A benchmark whose output changes is a regression.
- **Scoring.** A count has no noise, so one run per side is enough and any difference is significant. Speedup is main's fuel divided by the candidate's, with the same `min_speedup` and `regression_tolerance` as timed benchmarks.
- Browser benchmarks keep Playwright timing, and command benchmarks keep Hyperfine timing. Criterion is no longer a dependency.

This replaces the Criterion runner in [D21](0021-benchmark-definitions.md).

## Consequences

Validators agree exactly on a Rust benchmark, and its regression check never fails by chance. Fuel counts instructions, not time: it does not see cache misses, memory use or the cost of each kind of instruction, and copies counted as loops cost more than they do on real hardware, so a change that only replaces a loop with a copy shows little gain. Only code that compiles to `wasm32-wasip1` can be measured, which covers a crate's computation but not code that calls the browser or the operating system. The sandbox image adds the `wasm32-wasip1` target, wasmtime for Python and binaryen.
