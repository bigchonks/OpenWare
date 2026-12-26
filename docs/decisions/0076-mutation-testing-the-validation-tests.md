# D76: The validation tests are measured with small bugs

Status: accepted. Builds on [D50](0050-validation-runs-code.md) and [D67](0067-checks-hold-against-cheating-and-escape.md).

## Context

The validation tests decide which miner is paid. Every criterion has a test, but nothing said how much of a tool a test really holds: a test can run a feature and check so little that the feature could be half broken and still pass. A miner could then be paid for it, or break it later without anyone noticing.

## Options considered

- **Count the lines the tests run.** It is quick. It says which code runs, and not whether a test checks what the code did.
- **An existing mutation tester, such as Stryker.** It is a new dependency, and it would have to reach into the separate, locked-down process the tool runs in. It has nothing for the native tools.
- **A small mutation tester of our own.** It uses the packages the repository has, the harness as it is, and the spec's features to spread its sample.

## Decision

- **One small bug at a time.** `tests/mutation/run.ts` takes a working tool, such as staging's, puts one small bug into it, such as `<` in place of `<=` or a call left out, and runs the validation tests that pass without the bug. A bug that no test notices is a survivor, and the report names its place, the change and the tests that ran.
- **Every bug is in one copy, behind a switch.** The copy is made once, and a run turns one bug on. With all of them off the copy has to pass the same tests as the tool itself, or the run stops.
- **Only the tests that reach a bug run for it.** The tool notes which switches each test file passes. A bug no test reaches is reported apart: often it is interface code beside a feature's logic, sometimes a gap in the tests.
- **A sample, spread evenly over the spec's features.** A tool has thousands of places for a bug, and trying one takes from seconds to minutes. The same seed picks the same sample, and the report says how many were left out.
- **A failure counts only when it comes twice**, as in validation, because the server has other work. A bug that makes a test too slow counts too, and is also given apart.
- **The owner runs it on demand, on this server.** It is no part of a submission's check, decides nothing by itself and never runs on submissions. The changes that let a run turn a bug on are made in the run's own copy of the test support, so the harness validators use stays as strict as it was.
- **A language is one small interface**, `Backend` in `tests/mutation/backend.ts`. Browser tools have a backend, and native tools have one that builds the headless binary once with every bug behind its switch. It reads the Rust with the `syn` crate that `vendor/` has already, and lets the compiler say which bugs do not fit the types.

## Consequences

- The share of bugs caught shows whether a project's tests get better or worse, and the survivors say which test to improve. A survivor is not always a gap: some changes make no difference a user could see.
- The copy needs the installed packages inside it. They are hard links, so they take almost no space, and the folder has to be on the same disk as the repository.
- The share is of a sample that favours small features, so it is for comparing runs and not a measure of all the code.
