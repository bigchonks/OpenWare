# Review rubric

The quality review scores a submission's change against this rubric. It is a soft signal: the gates already enforce structure, tests and security.

Score each question from 0 to 1, where 1 means no problems.

1. **Fit to the spec.** The change does what the claimed criteria describe, for real users, not only for the tests. Inputs the criteria imply, such as several files or large files, are handled.
2. **Correctness.** Edge cases are handled: empty input, invalid files, cancelled dialogs, very large inputs. Errors reach the user as clear messages.
3. **Clarity.** Names say what things are. Functions do one thing. The code reads without comments that explain what it does.
4. **Layer choice.** Pure computation sits in `logic/`, UI in `ui/`, state in `state.ts`, code used by two or more features in `shared/`, heavy processing in a Rust crate. See `docs/structure.md`.
5. **Focus.** Every changed hunk serves a claim. Unrelated rewrites, reformatting and renames lower the score.
6. **Tests.** Tests check the behaviour the criteria describe, through the UI for features, and would fail if the feature broke.
7. **Accessibility and UX.** Controls have accessible names, work from the keyboard and show progress for slow work.

A hunk is related when removing it would break a claimed criterion, its tests, or code that the claim needs.
