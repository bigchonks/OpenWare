# D77: Damaged files are tried before a winner merges

Status: accepted. Builds on [D50](0050-validation-runs-code.md), [D58](0058-public-subnet-validates-with-code.md) and [D67](0067-checks-hold-against-cheating-and-escape.md).

## Context

People open files that were cut short by a failed download, changed on a bad disk or written by a careless program. Nothing tried that: the bad-input tests give a command odd arguments, and the few tests with a broken file have one that any reader refuses at its first byte. The native audio editor also reads and writes files with C libraries, where a wrong length can end the program. A first run over the five projects found hangs, crashes and a document replaced by a file the tool had refused.

## Options considered

- **A fuzzer such as libFuzzer or AFL, guided by coverage.** It finds the most, given hours. It needs a build of its own for each reader and works on one function, not on the tool a person uses, and the browser tools would need another one.
- **Bytes changed at random.** It is a few lines. Most files made so are refused by the first check, and for a Word file only the ZIP layer is ever tried.
- **Damage that knows the format, from a seed.** It changes what a reader trusts, puts the checksums right and works inside the parts of a ZIP. It needs some code for each format, which the owner keeps.
- **As part of validation.** Validation is minimal, pure checks of the spec, and a miner is paid by it. Damage says nothing about whether a feature is there.

## Decision

- **Damage that knows the format.** `tests/harness/damage.ts` makes damaged copies of a project's own fixtures from a seed, and `tests/harness/damaged.ts` gives them to the tool, one test for each fixture and way in. A project's list of ways in is in `tests/damaged/<project>.test.ts`.
- **A tool answers and keeps working.** A copy fails its test when it gets no answer in 60 seconds, ends the tool's process, or is refused although the open document changed. The limits are those of the bad-input tests, and a slow answer fails nothing. Nor does a tool that does not start with a good file open, or whose process the computer ended.
- **Memory is limited, not measured.** The tool's process can take 1.5 GB (`ulimit -d`), so an allocation of a claimed 4 GB fails at once, in the same way on every machine. macOS and Windows have no such limit, so there these tests find only hangs and crashes.
- **In the owner's winner check, after the rerun with a new seed and before the AI review,** in the sim and on the public subnet, by the same code (`damaged_issues` in `local/winner.py`). It uses the tests' public seed, so a miner can run the same files beforehand. Only a test that staging passes and the winner fails twice is an issue, of medium severity. Staging also passes by refusing a kind of file it cannot open yet, so a winner that adds one has to take its damaged files as well. A run without a result is the server's fault.
- **In the owner's full test, with a new seed each time,** so that new damage is tried over time. The seed is in the report.
- **Faults found in the tools become bugs in the spec,** which miners fix. `takesDamagedFiles` is their test.

## Consequences

- The winner check of a project takes one to two minutes longer. Staging runs the tests only when a winner fails one, and its result is kept with the commit.
- A fixture that staging fails already hides another fault of the same fixture and way in, until the first is fixed.
- While a tool has such a fault, the full test can fail for its project, depending on the seed.
- Files no fixture stands for are not tried: the audio editors' own project files, whose format is the miner's choice, and the native editor's plugins, which are programs.
