"""The agent's prompt: rules, docs, the spec with met and open criteria, commands, the task, then
the round's facts. Stable parts come first, so providers can cache them."""

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from openware_harness.local.summary import summary
from openware_shared.devsim import DevsimSettings
from openware_shared.scoring import Scoring
from openware_shared.spec import Bug, Feature, Spec

DOCS = (
    ("docs/structure.md", "the file layout and every structure rule, with examples"),
    ("docs/styling.md", "theme tokens, style rules and layout patterns"),
    ("packages/tool-sdk/README.md", "the only way a tool reaches the platform"),
    ("tests/example/", "a reference tool that follows every rule"),
)
NATIVE_DOCS = (
    ("docs/structure.md", "the file layout and every structure rule; see Native tools"),
    (
        "docs/styling.md",
        "theme tokens and layout patterns; see Native tools for the controls and accessibility",
    ),
    (
        "packages/e2e/src/native/",
        "how the owner's interface check finds controls and drives the app",
    ),
    (
        "packages/native-sdk/README.md",
        "the openware-native crate: Openware's controls and theme (`openware_native::ui`), its icons, "
        "the tool's version, its in-app updates, and its command line and MCP server",
    ),
)
HEADLESS = (
    "packages/tool-sdk/src/headless/",
    "the headless session the validation tests drive, and the tool's state type",
)


@dataclass(frozen=True, slots=True)
class PromptFacts:
    project: str
    tool_dir: str
    spec: Spec
    met: frozenset[str]
    """Criterion and bug ids whose validation test passes on the base."""
    validation: tuple[str, ...]
    """The folders of the project's validation tests."""
    round: int
    base_commit: str
    deadline: datetime | None
    """When the agent stops work; None when it has no time limit."""
    check: str
    """How to run the check: a tool call in API mode, a command in CLI mode."""
    scoring: Scoring
    devsim: DevsimSettings
    files: str = ""
    """How to run a few test files quickly."""
    check_minutes: int = 10
    """How long the last full check took, rounded up."""
    native: bool = False
    """A native desktop tool in Rust and egui, rather than a browser tool."""
    closes_at: datetime | None = None
    """When the round closes, if work that passes later goes into the project's next round."""
    test_files: dict[str, str] | None = None
    """The validation test file of each criterion and bug id."""
    look: str = ""
    """How to open the tool as built and get pictures of its window; empty when the agent cannot."""
    direct: bool = False
    """The work is merged into staging directly, after every run, with no round."""
    rejected: tuple[str, ...] = ()
    """What the owner's check found in the miner's last winner for the project, which was not
    merged for it."""

    def test_file(self, item: str) -> str:
        return (self.test_files or {}).get(item, f"{self.validation[0]}/")


def _rules(f: PromptFacts) -> str:
    return f"""You are a coding agent working for a miner. You improve the
{f.project} tool in this repository so that more of its spec is met, with professional,
maintainable code.

## Rules

- Change only files under `{f.tool_dir}/`. Everything else is submitted unchanged.
- Add no binary files.
- Files in `{f.tool_dir}/tests/e2e/` record how the tool behaves. When your change makes one wrong,
  correct or delete it.
{_dependency_rule(f)}
- Follow the structure and style rules exactly: they are hard gates.

## How a change is judged

No person and no AI judges the change: fixed checks do. A change scores zero if any of these
fail: {_gates(f)}. Every test that passed before must still pass, and every test
in a file you add or rewrite must pass. Duplicated code that was not there before fails the
architecture ratchet.

The score counts the features your change completes and the bugs it fixes. Validation runs code
tests only, with no browser: one test per spec criterion and bug, titled with its id, in
{_folders(f)}. Each opens files in the tool's headless session, runs the commands the spec lists
for the feature and checks the session's state and saved output. {_headless(f)} A feature is
complete when the validation test of every one of its criteria passes; only then does it count,
with the worth shown below, which is higher for a more important priority group (1 is the most
important). A feature with only some of its criteria met counts for nothing, so finish each
feature you start. A feature that depends on others counts only once they are complete, already
or in the same change, so build what it depends on first. A bug counts when its validation test
passes. The same folders hold one bad-input test per command, titled `<command> takes bad
input`: it sends the command arguments no careful caller would, such as a number far too large,
nothing, or the wrong kind of value, and fails when the tool stops answering or its process
ends. Every command you add or change answers such input with a problem and changes nothing;
bound what a number can make the tool allocate or loop over. A bad-input test that failed
before your change is not yours to fix. A file is input too, and people open broken ones: a file
cut short, changed, of another type or claiming to be enormous opens as far as it makes sense, or
gets a problem and changes nothing. Check each length, count and reference a file gives before you
allocate, loop or follow it. `tests/damaged/{f.project}.test.ts` gives the tool such files, and the
owner runs it on a round's winner before merging. The value is then scaled by quality: few of the functions you add or change above
cognitive complexity {f.devsim.complexity_limit:g}. Tests you write for your own code decide
nothing: write them where they help you. The validation tests are fixed; meet each criterion as
written, not just its test. Write code a maintainer can read: one statement on a line, plain names, a function for
each step. Never compress code to make a change shorter.

If your change wins its round, the owner checks the interface before merging it: each control
the spec gives a command must be in the interface and run that command, each shortcut must run
its command, and the accessibility spec must pass{_where(f)}.{_phone(f)}
A winner that breaks any of this, or that reaches anything outside the platform, is not merged
and loses score: the most for a security issue, less for something that stopped working, least
for a new accessibility violation."""


def _phone(f: PromptFacts) -> str:
    """What the winner check asks of a browser tool on a phone."""
    if f.native:
        return ""
    return (
        " It does the same with a finger on a phone, 390 pixels wide, where nothing may run off "
        "the side, every dialog fits and the work has half of the height: docs/styling.md, "
        "Phones, says how."
    )


def _folders(f: PromptFacts) -> str:
    return " and ".join(f"`{folder}/`" for folder in f.validation)


def _headless(f: PromptFacts) -> str:
    if f.native:
        return (
            f"The session is the `headless` binary built from `{f.tool_dir}/src/bin/headless.rs`, "
            "which speaks the line protocol in `packages/tool-sdk/src/headless/index.ts`. The app "
            "opens the files on its command line, runs the commands in OPENWARE_SETUP and records "
            "each command it runs in the file OPENWARE_COMMAND_LOG names, as that file describes."
        )
    return (
        f"The session comes from `createSession` in `{f.tool_dir}/src/headless.ts`, which runs in "
        "Node without a DOM; `packages/tool-sdk/src/headless/` has the contract and the state "
        "type. The interface shows the session's state and runs every command through it, with "
        "the session made by `trackSession`."
    )


def _where(f: PromptFacts) -> str:
    return " in the native session" if f.native else " in Chromium, Firefox and WebKit"


def _dependency_rule(f: PromptFacts) -> str:
    if f.native:
        return (
            "- Use only crates the tool's Cargo.toml already lists. Do not change Cargo.toml,\n"
            "  Cargo.lock or .cargo/config.toml.\n"
            "- The tool is also built for Windows. A crate that Cargo.toml lists for Linux only,\n"
            '  such as livi, is used only behind `#[cfg(target_os = "linux")]`.\n'
            "- The interface is built from Openware's controls, `openware_native::ui`: the theme\n"
            "  (`ui::install`), menus, toolbars, buttons, icon buttons, dialogs, forms, number\n"
            "  fields, sliders, dropdowns, checkboxes, tabs and notices. Its guide lists them. Never\n"
            "  build one of these from egui's widgets or from code of the tool's own, and never set\n"
            "  a colour, a size or a font yourself: paint the tool's own parts, such as a waveform,\n"
            "  in `ui::color`'s tokens. When you work on a part of the tool that still has a control\n"
            "  or an icon of its own where the library has one, replace it with the library's.\n"
            "- The tool runs on the desktop and in a browser from the same code. It reaches the computer\n"
            "  only through `openware_native`: `files` for files and their dialogs, `audio` for sound,\n"
            "  `store` for settings, `clock` for the time, `task` for long work and `app` for the\n"
            "  window (the crate's guide, Reaching the computer). Never use `std::fs`, `std::thread`,\n"
            "  `std::time::Instant`, `rfd` or `cpal`: the structure check refuses them. Never wait for\n"
            "  an answer: ask, and take it on a later frame. What a browser cannot do is behind\n"
            '  `#[cfg(not(target_arch = "wasm32"))]` and shows as unavailable there.\n'
            "- Icons are `openware_native::icons`, shown with `ui::icon_button`. Never paint an icon.\n"
            "- The tool's command line and MCP server are `openware_native::agent` (the crate's guide,\n"
            "  Command line and MCP server): the program and the headless binary call `agent::run`\n"
            "  first thing, and the window pumps `agent::Live` in every frame. Never write a\n"
            "  command line, a server or a connection of the tool's own.\n"
            "- Text the interface shows comes from the tool's catalogs through `openware_native::text`\n"
            "  (docs/languages.md): once the tool has a `locales` folder, never write a name or a\n"
            "  label into the source. Give each new text a key in `locales/en.json`, show it with\n"
            '  `t("key")`, and add its translation to every other catalog in the same change.\n'
            "- A control is as wide as its text: lay controls out with egui's layouts and\n"
            "  `ui::form`, never in a rectangle of a width you worked out.\n"
            "- Nothing slow runs while a frame is drawn. Mixing, resampling, decoding and effects run\n"
            "  on another thread or in pieces, and playback starts at once whatever the sample rates.\n"
            "- The version the tool shows is `openware_native::version()`, and it checks for, downloads\n"
            "  and installs updates only through `openware_native::updates`. Never write a version\n"
            "  number, a network request or code that replaces the binary yourself."
        )
    return (
        "- Import only packages the tool already depends on. Do not change any package.json or lockfile.\n"
        f"- Declare in `{f.tool_dir}/tool.yaml` only the capabilities the tool uses.\n"
        "- Text the interface shows comes from the tool's catalogs through `t` of `src/text.ts`\n"
        "  (docs/languages.md): once the tool has a `locales` folder, never write a word between\n"
        "  tags or into a label. Give each new text a key in `locales/en.json`, show it with\n"
        '  `t("key")` where it is rendered, and add its translation to every other catalog in\n'
        "  the same change."
    )


def _gates(f: PromptFacts) -> str:
    if f.native:
        return (
            "the scope rules above, the structure rules, Rust lints (clippy with warnings as errors,\n"
            "and rustfmt), that it compiles for a browser (wasm32), unit tests (cargo test), the offline headless build, the architecture\n"
            "ratchet, and the validation tests"
        )
    return (
        "the scope rules above, lint (Biome), the structure and style rules, import rules, unused\n"
        "code, the static security scan, type checks, unit tests, the build, the\n"
        "architecture ratchet, and the validation tests"
    )


def _docs(native: bool = False) -> str:
    lines = [f"- `{path}`: {why}" for path, why in (*(NATIVE_DOCS if native else DOCS), HEADLESS)]
    return "## Read these first\n\n" + "\n".join(lines)


FOCUS_COUNT = 5
"""How many open features the prompt gives in full when the agent chooses its own task."""


def _open(f: PromptFacts) -> list[Feature]:
    return [x for x in f.spec.by_priority() if not x.complete(f.met)]


def _with_dependencies(f: PromptFacts, feature: Feature) -> set[str]:
    """The feature and every feature it waits on, directly or through another."""
    found = {feature.id}
    for waiting in f.spec.waiting_on(feature, f.met):
        dependency = f.spec.feature(waiting)
        if dependency is not None and dependency.id not in found:
            found |= _with_dependencies(f, dependency)
    return found


def focus(f: PromptFacts, task: str | None) -> frozenset[str]:
    """The open features the prompt gives in full: the picked task's feature with what it waits
    on, or else the first few open features, those that wait on nothing first. The rest get one
    line each, so the prompt stays the size of the work and not of the whole spec."""
    if task is not None:
        bug = f.spec.bug(task)
        picked = f.spec.feature(bug.feature if bug else task)
        return frozenset(_with_dependencies(f, picked)) if picked else frozenset()
    ready = [x for x in _open(f) if not f.spec.waiting_on(x, f.met)]
    waiting = [x for x in _open(f) if f.spec.waiting_on(x, f.met)]
    return frozenset(x.id for x in [*ready, *waiting][:FOCUS_COUNT])


def _listed(feature: Feature, f: PromptFacts) -> str:
    """An open feature outside the focus, in one line."""
    worth = feature.value(f.scoring.value.feature_base)
    waiting = f.spec.waiting_on(feature, f.met)
    after = f", after {', '.join(waiting)}" if waiting else ""
    return (
        f"### Priority {feature.priority}: {feature.id} ({feature.summary}): OPEN, worth "
        f"{worth:.2f}{after}; in the spec file"
    )


def _feature(feature: Feature, f: PromptFacts) -> list[str]:
    met = f.met
    done = all(c.id in met for c in feature.criteria)
    head = f"### Priority {feature.priority}: {feature.id} ({feature.summary})"
    if done:
        return [f"{head}: complete"]
    worth = feature.value(f.scoring.value.feature_base)
    files = sorted({f.test_file(c.id) for c in feature.criteria})
    lines = [f"{head}: OPEN, worth {worth:.2f} once every criterion below is met", *_depends(feature, f), f"Code in `{f.tool_dir}/src/features/{feature.directory}/`, validation "
             f"tests in {', '.join(f'`{file}`' for file in files)}."]  # fmt: skip
    if feature.commands:
        lines.append("Commands of the headless session, which the validation tests run:")
        for command in feature.commands:
            args = ", ".join(arg.text() for arg in command.args)
            keys = f"; shortcut {', '.join(command.shortcut)}" if command.shortcut else ""
            result = f"; resolves with {command.result}" if command.result else ""
            if command.presets:
                result += f"; factory presets {', '.join(command.presets)}"
            lines.append(
                f"- {command.id}: {command.summary}"
                + (f" ({args})" if args else "")
                + keys
                + result
            )
    if feature.controls:
        lines.append("Controls in the interface, by ARIA role and accessible name:")
        for control in feature.controls:
            where = " > ".join(control.menu)
            parts = [
                *([f"runs {control.command}"] if control.command else []),
                *([f"in the {where} menu"] if where else []),
                *([f"in the {control.dialog} dialog"] if control.dialog else []),
                *([f"opens the {control.opens} dialog"] if control.opens else []),
                *([control.note] if control.note else []),
            ]
            note = f" ({'; '.join(parts)})" if parts else ""
            lines.append(f'- {control.role} "{control.name}"{note}')
    for criterion in feature.criteria:
        state = "met" if criterion.id in met else "open"
        lines.append(
            f"- [{state}] {criterion.id}: given {criterion.given}, when {criterion.when}, "
            f"then {criterion.then}"
        )
    return lines


def _depends(feature: Feature, f: PromptFacts) -> list[str]:
    if not feature.depends_on:
        return []
    waiting = f.spec.waiting_on(feature, f.met)
    line = f"Depends on {', '.join(feature.depends_on)}"
    if not waiting:
        return [f"{line}, all complete."]
    return [f"{line}. Not complete yet: {', '.join(waiting)}. Until then this feature is worth "
            "nothing, so complete those first or in the same change."]  # fmt: skip


def _spec(f: PromptFacts, task: str | None = None) -> str:
    lines = [f"## The spec (product/spec/{f.project}.yaml)", ""]
    full = focus(f, task)
    if any(x.id not in full for x in _open(f)):
        lines += ["The open features to work on now are given in full. The others are marked "
                  '"in the spec file": before you start one, read its commands, controls and '
                  f"criteria under its id in `product/spec/{f.project}.yaml`.", ""]  # fmt: skip
    if f.spec.interface:
        lines += ["### How the tool fits together", "",
                  "Every feature is part of one piece of software. Build each one into this "
                  "interface, not as a separate panel:"]  # fmt: skip
        lines += [*(f"- {line}" for line in f.spec.interface), ""]
    for feature in f.spec.by_priority():
        if feature.complete(f.met) or feature.id in full:
            lines += [*_feature(feature, f), ""]
        else:
            lines += [_listed(feature, f), ""]
    bugs = [b for b in f.spec.bugs if b.id not in f.met]
    if bugs:
        files = sorted({f.test_file(b.id) for b in bugs})
        lines.append(f"### Open bugs (validation tests in {', '.join(f'`{x}`' for x in files)})")
        lines += [
            f"- [OPEN, worth {f.scoring.value.bug_severity[b.severity]:.2f}] {b.id} ({b.severity}, "
            f"{b.feature}): {b.summary}. Given {b.given}, when {b.when}, then {b.then}"
            for b in bugs
        ]
    return "\n".join(lines).rstrip()


def _commands(f: PromptFacts) -> str:
    tool = f.tool_dir.removeprefix("tools/")
    quick = (
        f"\n- To run a few test files quickly, such as one validation test file or one of the tool's "
        f"browser tests: {f.files}. It runs only those tests; the full check still decides."
        if f.files
        else ""
    )
    quicker = (
        f"`cargo clippy --config {f.tool_dir}/.cargo/config.toml --offline --locked --manifest-path\n"
        f"  {f.tool_dir}/Cargo.toml`, the same with `test`, `cargo fmt --manifest-path {f.tool_dir}/Cargo.toml`,\n"
        f"  `pnpm structure check {f.tool_dir}`"
        if f.native
        else f"`pnpm --filter @tools/{tool} typecheck`, `pnpm --filter @tools/{tool}\n"
        f"  test`, `pnpm exec biome check {f.tool_dir}`, `pnpm structure check {f.tool_dir}`"
    )
    return f"""## Commands

- The full check, exactly as the validator runs it: {f.check}. It lists failing gates with
  their output, newly passing validation tests and the score. The last one took about
  {f.check_minutes} minutes. If you run it as a shell command, allow it at least
  {max(30, 3 * f.check_minutes)} minutes, or run it in the background and wait for its result.{quick}
- Quicker while you work: {quicker}.{_look(f)}"""


def _look(f: PromptFacts) -> str:
    """The step no test stands in for: opening the tool and looking at it."""
    if not f.look:
        return ""
    phone = "" if f.native else ", and one\n  of the tool on a phone, with what does not fit there"
    return f"""
- To see what you built: {f.look}. It builds the tool as it is, opens it with a file a person
  would open (a three-minute song for an audio tool; `--files` names another sample, a fixture or
  a path), runs the session commands you give after `--run`, such as `--run transport.play`, and
  prints where it saved pictures of the window, by default 1 and 4 seconds after the commands{phone}.
  Open the pictures and look at them."""


def _seen(f: PromptFacts) -> str:
    """What the task asks of an agent that can look at the tool."""
    if not f.look:
        return ""
    return (
        " Before the full check, look at the tool with your work in it, as Commands describes, the "
        "way its user would meet it: with a real file open, start what you built from its control "
        "or command. Fix what you see: a label cut off or broken across lines, a control outside "
        "the window, an icon that is not Openware's, a layout that does not hold together, a "
        "window that stops moving or answering after a command."
    )


def _task(f: PromptFacts) -> str:
    return f"""## Your task

Take one OPEN feature or bug: the one worth the most that you can finish well{" before the deadline" if f.deadline else ""}.
A feature counts only when all its criteria are met. Read its validation tests, so your
commands, state and behaviour match them, and build its controls into the interface as the spec
lists them.{_seen(f)} Run the full check, fix everything it reports, and finish once it passes. The miner then pushes your work and, while time is left, starts you again
on the next one, so never stop early to save time. One finished feature is worth more than
several unfinished ones."""


def _picked_feature(f: PromptFacts, feature: Feature) -> str:
    still = ", ".join(c.id for c in feature.criteria if c.id not in f.met)
    waiting = f.spec.waiting_on(feature, f.met)
    depends = (
        f" It depends on {', '.join(waiting)}, which are not complete yet, and counts only once\n"
        "they are, so complete them in the same change."
        if waiting
        else ""
    )
    return f"""## Your task

Complete {feature.id} ({feature.summary}): make every one of its criteria pass. Still open:
{still}.{depends} Read its validation tests in {_files_of(f, feature)}, so your commands,
state and behaviour match them, and build its controls into the interface as the spec lists them.
Work on this task only.{_seen(f)} Run the full check, fix everything it reports, and finish once
it passes."""


def _picked_bug(f: PromptFacts, bug: Bug) -> str:
    feature = next((x for x in f.spec.features if x.id == bug.feature), None)
    folder = feature.directory if feature else "<feature directory>"
    return f"""## Your task

Fix {bug.id} ({bug.summary}) in {bug.feature}: given {bug.given}, when {bug.when}, then
{bug.then}. Its validation test is in `{f.test_file(bug.id)}`, and its feature's code in
`{f.tool_dir}/src/features/{folder}/`. Work on this task only.{_seen(f)} Run the full check, fix
everything it reports, and finish once it passes."""


def _files_of(f: PromptFacts, feature: Feature) -> str:
    return ", ".join(f"`{file}`" for file in sorted({f.test_file(c.id) for c in feature.criteria}))


def picked_task(f: PromptFacts, task: str) -> str:
    """The task section for a feature or bug picked on the miner's page."""
    feature = next((x for x in f.spec.features if x.id == task), None)
    if feature is not None:
        return _picked_feature(f, feature)
    return _picked_bug(f, next(b for b in f.spec.bugs if b.id == task))


def _not_merged(f: PromptFacts) -> str:
    """What kept the last winner out, which comes before any new work."""
    issues = "\n".join(f"- {issue}" for issue in f.rejected)
    return f"""## Not merged: fix this first

Your last submission to this project won its round and was not merged, because the owner's
interface check found:

{issues}

Until these are fixed, nothing you push is merged, whatever it adds. If that work is still in the
tree, fix each one before anything else: make the control the spec lists appear where the spec says
and run its command. If you are starting again from the base, do not build them the same way."""


def _already_pushed(report: dict[str, Any]) -> str:
    score = report.get("score") or {}
    done = [item["id"] for item in [*score.get("features", []), *score.get("bugs", [])]]
    return f"""## Already pushed

Work already pushed is committed, worth {score.get("value", 0):.2f}: it completes
{", ".join(done) or "no feature yet"}. Keep it as it is. The check scores everything since the base,
so new work adds to the value."""


def task_prompt(
    f: PromptFacts, now: datetime, task: str | None = None, pushed: dict[str, Any] | None = None
) -> str:
    """The whole prompt. `task` is a feature or bug picked on the miner's page, which the agent
    works on alone; without one the agent chooses. `pushed` is the report of the work already
    pushed on this base."""
    facts = f"## This round\n\nRound {f.round}, base commit {f.base_commit}."
    if f.direct:
        facts = (
            f"## Direct merges\n\nBase commit {f.base_commit}. This project has no rounds for "
            "you: the miner pushes your work after every run, whether or not the check passes, "
            "and it is merged into staging at once if it builds. So leave the tool building at "
            "the end of every run, and still fix everything the check reports."
        )
    elif f.closes_at is not None:
        facts += (
            f" It closes at {f.closes_at:%H:%M} UTC. Work that passes the check after that goes "
            "into the project's next round, so take the time a feature needs to be done well."
        )
    if f.deadline is not None:
        minutes = max(0, int((f.deadline - now).total_seconds() // 60))
        facts += f" Stop work by {f.deadline:%Y-%m-%d %H:%M} UTC, {minutes} minutes from now."
    parts = [_rules(f), _docs(f.native), _spec(f, task), _commands(f)]
    if f.rejected:
        parts.append(_not_merged(f))
    parts.append(picked_task(f, task) if task else _task(f))
    if pushed is not None:
        parts.append(_already_pushed(pushed))
    return "\n\n".join([*parts, facts]) + "\n"


def _time_left(minutes_left: int | None) -> str:
    return f" About {minutes_left} minutes are left." if minutes_left is not None else ""


def next_prompt(report: dict[str, Any], minutes_left: int | None) -> str:
    """The follow-up after a push: what the pushed work completes, and to go on to the next item."""
    score = report.get("score") or {}
    done = [item["id"] for item in [*score.get("features", []), *score.get("bugs", [])]]
    out_of_time = " If time runs out first, the pushed work still counts." if minutes_left else ""
    return f"""## Next

Your work so far is committed and pushed, worth {score.get("value", 0):.2f}: it completes
{", ".join(done) or "no feature yet"}. Keep it as it is.{_time_left(minutes_left)}
Take the next OPEN feature or bug the same way: complete it, run the full
check and finish once it passes. The check scores everything since the base, so new work adds to
the value.{out_of_time}
"""


def fix_prompt(
    report: dict[str, Any] | None, undone: list[str], minutes_left: int | None, pushed: float = 0.0
) -> str:
    """The follow-up after a check: what failed, what was undone, and the time left, if limited.
    `pushed` is the value already pushed on this base."""
    lines = ["## Check result", ""]
    value = ((report or {}).get("score") or {}).get("value") or 0
    if report is None:
        lines.append("The working tree has no changes under the tool directory yet.")
    elif report["status"] == "passed" and pushed and value <= pushed:
        lines += [summary(report, short=True), "",
                  f"The check passes, but the change is worth {value:.2f}, no more than the "
                  f"{pushed:.2f} already pushed, so nothing new counts yet. Finish the feature you "
                  "started: every one of its criteria must pass."]  # fmt: skip
    elif report["status"] == "passed" and not value:
        lines += [summary(report, short=True), "",
                  "The check passes, but the change completes no feature and fixes no bug, so it "
                  "is worth nothing yet. Make every criterion of an OPEN feature pass, or fix an "
                  "OPEN bug."]  # fmt: skip
    else:
        lines += [summary(report, short=True), "", "Fix what the check reports and keep what "
                  "already passes."]  # fmt: skip
    if undone:
        lines += ["", "These changes outside the tool directory were undone, because only the "
                  "tool directory is submitted: " + ", ".join(undone[:20])]  # fmt: skip
    lines += [
        "",
        f"{_time_left(minutes_left).strip()} Run the full check again, then finish.".strip(),
    ]
    return "\n".join(lines) + "\n"


def acceptance_ids(results: dict[str, str]) -> frozenset[str]:
    return frozenset(title for title, outcome in results.items() if outcome == "passed")
