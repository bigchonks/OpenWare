"""What the spec loader does not look at: whether the features of an app's spec fit together.

A new app's spec is written in parts: HEAD.yaml, with everything above the features, and
parts/*.yaml, each a list of features (docs/guides/new-app.md). `join` makes them one file."""

import re
from collections import defaultdict
from collections.abc import Iterator
from pathlib import Path

from openware_shared.projects import Project
from openware_shared.repo import parse_yaml
from openware_shared.schemas import problems
from openware_shared.spec import Control, Spec, check_spec, parse_spec

HEAD = "HEAD.yaml"
LISTED = re.compile(r"^#   (\S+\.\w+)\s", re.MULTILINE)
"""A line of the header comment that describes an input file."""
LOST_TEXT = re.compile(r"""^\s*(?:- )?\w+: (?!["'\[{>|]).* #""")
"""An unquoted value with a # in it, which YAML reads as the start of a comment."""
SINGLE_ROLES = ("button", "combobox", "toolbar", "spinbutton")


def join(folder: Path) -> str:
    parts = sorted((folder / "parts").glob("*.yaml"))
    texts = [(folder / HEAD).read_text("utf-8"), *(part.read_text("utf-8") for part in parts)]
    return "".join(text.strip("\n") + "\n" for text in texts)


def _repeated(kind: str, places: dict[str, list[str]]) -> Iterator[str]:
    for name, where in places.items():
        if len(where) > 1:
            yield f"{kind} {name} is in {' and '.join(where)}"


def _features(spec: Spec) -> Iterator[str]:
    priority = {feature.id: feature.priority for feature in spec.features}
    for feature in spec.features:
        for other in feature.depends_on:
            if priority.get(other, 0) > feature.priority:
                yield f"{feature.id} depends on {other}, which has a less important priority"
        settings = any(arg.default is not None for c in feature.commands for arg in c.args)
        if settings and f"{feature.id}.settings" not in {c.id for c in feature.criteria}:
            yield f"{feature.id} has settings and no criterion {feature.id}.settings"


def _shortcuts(spec: Spec) -> Iterator[str]:
    places: dict[str, list[str]] = defaultdict(list)
    for feature in spec.features:
        for command in feature.commands:
            focus = command.focus or spec.ui_check.focus
            for shortcut in command.shortcut:
                *modifiers, key = shortcut.split("+")
                where = f" with the focus on {focus[1]}" if focus else ""
                places["+".join([*sorted(modifiers), key]) + where].append(command.id)
    yield from _repeated("shortcut", places)


def _in_frame(control: Control) -> bool:
    """Whether it is always on the screen, where two controls may not share a name."""
    return not control.menu and not control.dialog and control.role in SINGLE_ROLES


def _controls(spec: Spec) -> Iterator[str]:
    items: dict[str, list[str]] = defaultdict(list)
    frame: dict[str, list[str]] = defaultdict(list)
    controls = [(feature.id, control) for feature in spec.features for control in feature.controls]
    for feature_id, control in controls:
        if control.menu:
            items[" > ".join([*control.menu, control.name])].append(feature_id)
        elif _in_frame(control) and control.name and "<" not in control.name:
            frame[f"{control.role} {control.name}"].append(feature_id)
    yield from _repeated("menu item", items)
    yield from _repeated("the", frame)
    windows = {c.name for _, c in controls if c.role in ("dialog", "region")}
    windows |= {c.dialog for _, c in controls if c.dialog}
    for feature_id, control in controls:
        if control.opens and control.opens not in windows:
            yield f"{feature_id} opens {control.opens}, which no feature describes"


def _files(text: str) -> Iterator[str]:
    """Input files the features name and the header does not describe."""
    listed = set(LISTED.findall(text))
    if not listed:
        return
    kinds = "|".join(sorted({re.escape(name.rsplit(".", 1)[1]) for name in listed}))
    features = text.partition("\nfeatures:")[2]
    opened = re.findall(rf"\b(?:opens?|given:) ([\w-]+\.(?:{kinds}))\b", features)
    yield from (f"{name} is opened and not described" for name in sorted(set(opened) - listed))


TOGETHER = {"together": ("both", "undo", "gone"), "others": ()}
"""The features on working together that every browser app has, with the criteria they need at least."""
TOGETHER_CAPABILITIES = ("session.state", "session.live")


def together_problems(spec: Spec, project: Project | None) -> list[str]:
    """What a browser app's spec lacks for people to work in one document at the same time
    (docs/writing-specs.md, With other people). `project` is None before the project is set up."""
    if project is not None and project.native:
        return []
    found: list[str] = []
    features = {feature.directory: feature for feature in spec.features}
    for directory, needed in TOGETHER.items():
        feature = features.get(directory)
        if feature is None:
            found.append(f"no feature has the directory {directory}, which every browser app needs")
            continue
        criteria = {criterion.id for criterion in feature.criteria}
        found += [
            f"{feature.id} has no criterion {feature.id}.{name}"
            for name in needed
            if f"{feature.id}.{name}" not in criteria
        ]
    if project is not None:
        found += [
            f"{project.id} does not allow {capability} in product/projects.yaml"
            for capability in TOGETHER_CAPABILITIES
            if capability not in project.allowed_capabilities
        ]
    return found


def spec_problems(text: str, schemas: Path) -> list[str]:
    """Everything wrong with a spec, given as the text of its file."""
    lost = [
        f"line {number} loses its text after #: put the value in quotes"
        for number, line in enumerate(text.splitlines(), 1)
        if LOST_TEXT.match(line)
    ]
    data = parse_yaml(text)
    if found := problems(schemas, "spec.schema.json", data):
        return [*lost, *found]
    spec = parse_spec(data)
    checks = (check_spec(spec), _features(spec), _shortcuts(spec), _controls(spec), _files(text))
    return [*lost, *(problem for check in checks for problem in check)]
