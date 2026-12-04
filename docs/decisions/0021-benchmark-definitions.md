# D21: Benchmark definitions

Status: accepted. [D46](0046-rust-benchmarks-count-fuel.md) replaces the Criterion runner with fuel.

## Context

A perf claim is valued by a benchmark. If the miner could change the benchmark in the same submission, it could measure less work and claim a speedup.

## Decision

Benchmarks are owner-defined YAML files, with any Playwright flows and Criterion sources they use, in `tools/<tool>/bench/`. The scope gate protects that directory. Each benchmark names the feature it measures, which sets what a perf claim may change. Three runners exist: Playwright timing through `measure()` and `recordSize()` from `@openware/e2e`, Criterion, and commands through Hyperfine.

## Consequences

Benchmarks run the same definition on base and candidate. Owners add a benchmark after the feature it measures exists, because a Playwright flow depends on the feature's interface. A benchmark that fails on main is skipped; one that fails only on the candidate is a regression.
