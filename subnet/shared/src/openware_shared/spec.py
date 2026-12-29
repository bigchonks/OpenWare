from collections.abc import Collection
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.schemas import load_validated

BUILT_IN_COMMANDS = ("open", "save")
"""Every tool's session opens and saves; a control can name these without a feature listing them."""


@dataclass(frozen=True, slots=True)
class Criterion:
    id: str
    given: str
    when: str
    then: str


@dataclass(frozen=True, slots=True)
class Control:
    """A control in the tool's interface: an ARIA role and an accessible name, the command it runs,
    and where it is: the menus that hold a menu item, the dialog it is in or the one it opens."""

    role: str
    name: str
    note: str = ""
    command: str | None = None
    menu: tuple[str, ...] = ()
    dialog: str | None = None
    opens: str | None = None
    sounds: str | None = None
    """The criterion that says using the control plays audio, which the interface check then
    expects to hear on the playback device."""


@dataclass(frozen=True, slots=True)
class Arg:
    """An argument of a command. A setting of the command's dialog also has the value the dialog
    opens with, and the range of a number or the options of a choice."""

    name: str
    about: str
    default: float | str | bool | None = None
    min: float | None = None
    max: float | None = None
    options: tuple[str, ...] = ()

    @property
    def setting(self) -> bool:
        return self.default is not None

    def facts(self) -> dict[str, Any]:
        """A setting's default, with its range or options when it has them."""
        facts: dict[str, Any] = {"default": self.default}
        if self.min is not None and self.max is not None:
            facts |= {"min": self.min, "max": self.max}
        if self.options:
            facts["options"] = list(self.options)
        return facts

    def text(self) -> str:
        """The argument in a line of text, with a setting's default and range or options."""
        if not self.setting:
            return f"{self.name}: {self.about}"
        facts = [f"default {_plain(self.default)}"]
        if self.min is not None and self.max is not None:
            facts.append(f"{_plain(self.min)} to {_plain(self.max)}")
        if self.options:
            facts.append("one of " + ", ".join(self.options))
        return f"{self.name}: {self.about} ({'; '.join(facts)})"


def _plain(value: float | str | bool | None) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    return f"{value:g}" if isinstance(value, float) else str(value)


@dataclass(frozen=True, slots=True)
class Command:
    """A command of the tool's headless session, which the validation tests run."""

    id: str
    summary: str
    args: tuple[Arg, ...] = ()
    presets: tuple[str, ...] = ()
    """The factory presets the command's dialog offers."""
    result: str | None = None
    shortcut: tuple[str, ...] = ()
    focus: tuple[str, str] | None = None
    """(role, name) of the control that must have the focus for the shortcut to work."""


@dataclass(frozen=True, slots=True)
class SetupStep:
    command: str
    args: tuple[tuple[str, object], ...] = ()


@dataclass(frozen=True, slots=True)
class UiCheck:
    """How the interface check sets the tool up before it checks each control."""

    open: tuple[str, ...] = ()
    setup: tuple[SetupStep, ...] = ()
    focus: tuple[str, str] | None = None
    """(role, name) of the control that holds the focus while a shortcut is pressed."""
    workspace: tuple[str, str] | None = None
    """(role, name) of the part that holds the work, which gets half of an upright phone."""


@dataclass(frozen=True, slots=True)
class Feature:
    id: str
    priority: int
    directory: str
    summary: str
    criteria: tuple[Criterion, ...]
    weight: float | None = None
    controls: tuple[Control, ...] = ()
    depends_on: tuple[str, ...] = ()
    commands: tuple[Command, ...] = ()

    def value(self, feature_base: float) -> float:
        """What completing the feature is worth. Its criteria only say when it is complete, so
        meeting some of them is worth nothing."""
        return self.weight if self.weight is not None else feature_base / self.priority

    def complete(self, met: Collection[str]) -> bool:
        return all(c.id in met for c in self.criteria)

    def completed(self, met: Collection[str], before: Collection[str]) -> bool:
        """Every criterion is in `met`, and not every one was in `before`."""
        return self.complete(met) and not self.complete(before)


@dataclass(frozen=True, slots=True)
class Bug:
    id: str
    feature: str
    severity: str
    summary: str
    given: str
    when: str
    then: str


@dataclass(frozen=True, slots=True)
class PerfTarget:
    benchmark: str
    usage_weight: float


@dataclass(frozen=True, slots=True)
class Spec:
    project: str
    features: tuple[Feature, ...]
    perf_targets: tuple[PerfTarget, ...]
    bugs: tuple[Bug, ...] = ()
    interface: tuple[str, ...] = ()
    """How the tool fits together: its layout and the rules every feature follows."""
    ui_check: UiCheck = UiCheck()

    def commands(self) -> dict[str, Command]:
        return {command.id: command for feature in self.features for command in feature.commands}

    def items(self) -> list[str]:
        """Every criterion and bug id, each a task with one validation test."""
        return [c.id for f in self.features for c in f.criteria] + [b.id for b in self.bugs]

    def feature_of(self, criterion_id: str) -> Feature | None:
        return next(
            (f for f in self.features if any(c.id == criterion_id for c in f.criteria)), None
        )

    def criterion(self, criterion_id: str) -> Criterion | None:
        feature = self.feature_of(criterion_id)
        return (
            next((c for c in feature.criteria if c.id == criterion_id), None) if feature else None
        )

    def feature(self, feature_id: str) -> Feature | None:
        return next((f for f in self.features if f.id == feature_id), None)

    def settings(self) -> dict[str, list[dict[str, Any]]]:
        """For each feature with settings: its commands' settings and factory presets, as the
        validation tests read them to check a feature's settings criterion."""
        found: dict[str, list[dict[str, Any]]] = {}
        for feature in self.features:
            commands = [
                {
                    "command": command.id,
                    "settings": {arg.name: arg.facts() for arg in command.args if arg.setting},
                    "presets": list(command.presets),
                }
                for command in feature.commands
                if command.presets or any(arg.setting for arg in command.args)
            ]
            if commands:
                found[feature.id] = commands
        return found

    def by_priority(self) -> list[Feature]:
        """The features by priority group, in spec order within a group."""
        return sorted(self.features, key=lambda f: f.priority)

    def waiting_on(self, feature: Feature, met: Collection[str]) -> list[str]:
        """The features `feature` depends on that are not complete with the criteria in `met`."""
        return [
            d for d in feature.depends_on if not ((dep := self.feature(d)) and dep.complete(met))
        ]

    def counts(self, feature: Feature, met: Collection[str], before: Collection[str]) -> bool:
        """The feature is newly complete and everything it depends on is complete, so it is worth
        its value. A feature completed before its dependencies is worth nothing."""
        return feature.completed(met, before) and not self.waiting_on(feature, met)

    def bug(self, bug_id: str) -> Bug | None:
        return next((b for b in self.bugs if b.id == bug_id), None)

    def perf_target(self, benchmark: str) -> PerfTarget | None:
        return next((t for t in self.perf_targets if t.benchmark == benchmark), None)


def check_spec(spec: Spec) -> list[str]:
    problems: list[str] = []
    seen: set[str] = set()
    for feature in spec.features:
        for item in (feature.id, *(c.id for c in feature.criteria)):
            if item in seen:
                problems.append(f"duplicate id {item}")
            seen.add(item)
        problems += [
            f"criterion {c.id} must start with {feature.id}."
            for c in feature.criteria
            if not c.id.startswith(feature.id + ".")
        ]
    for bug in spec.bugs:
        if bug.id in seen:
            problems.append(f"duplicate id {bug.id}")
        seen.add(bug.id)
        if spec.feature(bug.feature) is None:
            problems.append(f"bug {bug.id} names unknown feature {bug.feature}")
    problems += _dependency_problems(spec)
    problems += _command_problems(spec)
    directories = [f.directory for f in spec.features]
    if len(directories) != len(set(directories)):
        problems.append("feature directories must be unique")
    return problems


def _setting_problems(command: Command) -> list[str]:
    """A setting's default is a value the setting can take."""
    problems = []
    for arg in command.args:
        where = f"setting {arg.name} of {command.id}"
        number = isinstance(arg.default, int | float) and not isinstance(arg.default, bool)
        if (arg.min is None) != (arg.max is None):
            problems.append(f"{where} needs both min and max")
        elif arg.min is not None and arg.max is not None:
            if not number or arg.options or arg.min >= arg.max:
                problems.append(f"{where} has a range that does not fit it")
            elif not arg.min <= float(arg.default or 0) <= arg.max:
                problems.append(f"{where} has a default outside its range")
        if arg.options and arg.default not in arg.options:
            problems.append(f"{where} has a default that is not one of its options")
    return problems


def _command_problems(spec: Spec) -> list[str]:
    problems: list[str] = []
    seen: set[str] = set()
    for feature in spec.features:
        for command in feature.commands:
            if command.id in seen:
                problems.append(f"duplicate command {command.id}")
            seen.add(command.id)
            problems += _setting_problems(command)
    for feature in spec.features:
        problems += [
            f"control {c.name} in {feature.id} names unknown criterion {c.sounds}"
            for c in feature.controls
            if c.sounds is not None and spec.criterion(c.sounds) is None
        ]
        problems += [
            f"control {c.name} in {feature.id} runs unknown command {c.command}"
            for c in feature.controls
            if c.command is not None
            and c.command not in seen
            and c.command not in BUILT_IN_COMMANDS
        ]
    problems += [
        f"ui_check runs unknown command {step.command}"
        for step in spec.ui_check.setup
        if step.command not in seen
    ]
    return problems


def _dependency_problems(spec: Spec) -> list[str]:
    known = {f.id for f in spec.features}
    problems = [
        f"feature {f.id} depends on unknown feature {d}"
        for f in spec.features
        for d in f.depends_on
        if d not in known
    ]
    graph = {f.id: [d for d in f.depends_on if d in known] for f in spec.features}
    done: set[str] = set()

    def visit(node: str, path: list[str]) -> str | None:
        if node in path:
            return " -> ".join([*path[path.index(node) :], node])
        if node in done:
            return None
        for dep in graph[node]:
            if loop := visit(dep, [*path, node]):
                return loop
        done.add(node)
        return None

    for feature in spec.features:
        if loop := visit(feature.id, []):
            return [*problems, f"features depend on each other in a loop: {loop}"]
    return problems


def parse_spec(data: Any) -> Spec:
    features = tuple(
        Feature(
            id=f["id"],
            priority=f["priority"],
            depends_on=tuple(f.get("depends_on", [])),
            directory=f["directory"],
            summary=f["summary"],
            weight=f.get("weight"),
            controls=tuple(_control(c) for c in f.get("controls", [])),
            commands=tuple(_command(c) for c in f.get("commands", [])),
            criteria=tuple(
                Criterion(id=c["id"], given=c["given"], when=c["when"], then=c["then"])
                for c in f["criteria"]
            ),
        )
        for f in data["features"]
    )
    targets = tuple(
        PerfTarget(benchmark=t["benchmark"], usage_weight=t["usage_weight"])
        for t in data.get("perf_targets", [])
    )
    bugs = tuple(
        Bug(
            id=b["id"],
            feature=b["feature"],
            severity=b["severity"],
            summary=b["summary"],
            given=b["given"],
            when=b["when"],
            then=b["then"],
        )
        for b in data.get("bugs", [])
    )
    return Spec(
        project=str(data["project"]),
        features=features,
        perf_targets=targets,
        bugs=bugs,
        interface=tuple(str(line) for line in data.get("interface", [])),
        ui_check=_ui_check(data.get("ui_check") or {}),
    )


def _control(data: dict[str, Any]) -> Control:
    return Control(
        role=data["role"],
        name=data["name"],
        note=data.get("note", ""),
        command=data.get("command"),
        menu=tuple(data.get("menu", [])),
        dialog=data.get("dialog"),
        opens=data.get("opens"),
        sounds=data.get("sounds"),
    )


def _command(data: dict[str, Any]) -> Command:
    return Command(
        id=data["id"],
        summary=data["summary"],
        args=tuple(_arg(str(k), v) for k, v in (data.get("args") or {}).items()),
        presets=tuple(data.get("presets", [])),
        result=data.get("result"),
        shortcut=tuple(data.get("shortcut", [])),
        focus=_focus(data.get("focus")),
    )


def _arg(name: str, data: Any) -> Arg:
    if not isinstance(data, dict):
        return Arg(name, str(data))
    return Arg(
        name,
        str(data["about"]),
        default=data["default"],
        min=data.get("min"),
        max=data.get("max"),
        options=tuple(data.get("options", [])),
    )


def _focus(data: dict[str, Any] | None) -> tuple[str, str] | None:
    return (str(data["role"]), str(data["name"])) if data else None


def _ui_check(data: dict[str, Any]) -> UiCheck:
    return UiCheck(
        open=tuple(data.get("open", [])),
        setup=tuple(
            SetupStep(step["command"], tuple((step.get("args") or {}).items()))
            for step in data.get("setup", [])
        ),
        focus=_focus(data.get("focus")),
        workspace=_focus(data.get("workspace")),
    )


def load_spec(root: Path, project: str) -> Spec:
    path = root / "product/spec" / f"{project}.yaml"
    if not path.is_file():
        return Spec(project=project, features=(), perf_targets=())
    spec = parse_spec(load_validated(path, root / "schemas", "spec.schema.json"))
    problems = check_spec(spec)
    if spec.project != project:
        problems.append(f"project is {spec.project}, expected {project}")
    if problems:
        raise HarnessError(ErrorCode.VALIDATOR_CONFIG, f"{path.name}: " + "; ".join(problems))
    return spec
