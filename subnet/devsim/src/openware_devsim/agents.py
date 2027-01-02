"""What an AI agent, or any program, is told about a tool: each command of its spec with its
arguments, and the options of saving. Written to product/agents/<project>.json, which a tool's
command line and MCP server are built from (docs/agents.md), so neither is written by hand."""

import json
import re
from pathlib import Path
from typing import Any

import yaml

from openware_shared.projects import Project, load_projects
from openware_shared.spec import Arg, Command, Spec, load_spec

FOLDER = "product/agents"
HEADLESS = "packages/tool-sdk/src/headless"
MEMBER = re.compile(r"/\*\*(?P<doc>.*?)\*/\s*readonly\s+(?P<name>\w+)\??:\s*(?P<type>[^;]+);", re.S)
TYPES = {"string": "string", "number": "number", "boolean": "boolean"}
FILES = "files"
"""The argument that holds files, by the specs' convention: a list of paths for an agent."""
COMMON = "common.yaml"
"""The tips and the everyday commands of each app, which its file has for the assistant."""


def _kind(arg: Arg) -> str | None:
    """What kind of value the argument takes, where the spec says enough to tell."""
    if arg.name == FILES:
        return "files"
    if isinstance(arg.default, bool) or arg.about.startswith("true or false"):
        return "boolean"
    if isinstance(arg.default, int | float) or arg.min is not None:
        return "number"
    return "string" if arg.options or isinstance(arg.default, str) else None


def _arg(arg: Arg) -> dict[str, Any]:
    found: dict[str, Any] = {"name": arg.name, "about": arg.about}
    if (kind := _kind(arg)) is not None:
        found["type"] = kind
    if arg.default is not None:
        found["default"] = arg.default
    if arg.min is not None and arg.max is not None:
        found |= {"min": arg.min, "max": arg.max}
    if arg.options:
        found["options"] = list(arg.options)
    return found


def _command(feature: str, command: Command) -> dict[str, Any]:
    found: dict[str, Any] = {"id": command.id, "feature": feature, "summary": command.summary}
    if command.args:
        found["args"] = [_arg(arg) for arg in command.args]
    if command.result:
        found["result"] = command.result
    if command.shortcut:
        found["shortcut"] = list(command.shortcut)
    return found


def _state_file(root: Path, project: Project) -> Path | None:
    """The module of the tool SDK that describes the project's state and save options: the one
    named after the project, or after the first of its validation folders."""
    names = [project.id, *(Path(folder).name for folder in project.validation)]
    files = [root / HEADLESS / f"{name}.ts" for name in names]
    return next((file for file in files if file.is_file()), None)


def _plain(doc: str) -> str:
    lines = [line.strip().removeprefix("*").strip() for line in doc.splitlines()]
    return " ".join(line for line in lines if line)


def save_options(source: str) -> list[dict[str, Any]]:
    """The options of save(), from every `interface <Name>SaveOptions` of the module's source:
    each member's name, its doc comment and its type where it is a plain one."""
    found: dict[str, dict[str, Any]] = {}
    for block in re.finditer(r"interface \w+SaveOptions \{(.*?)\n\}", source, re.S):
        for member in MEMBER.finditer(block.group(1)):
            option: dict[str, Any] = {"name": member["name"], "about": _plain(member["doc"])}
            if (kind := TYPES.get(member["type"].strip())) is not None:
                option["type"] = kind
            found.setdefault(member["name"], option)
    return list(found.values())


def _common(root: Path, project: str, commands: list[dict[str, Any]]) -> dict[str, Any]:
    """The project's tips and everyday commands, none for a project without any. Raises ValueError
    for a command its spec does not have."""
    path = root / FOLDER / COMMON
    written = yaml.safe_load(path.read_text(encoding="utf-8")) if path.is_file() else {}
    found = written.get(project)
    if found is None:
        return {}
    unknown = sorted(set(found["commands"]) - {command["id"] for command in commands})
    if unknown:
        raise ValueError(f"{FOLDER}/{COMMON}: {project} has no command {', '.join(unknown)}")
    return {"tips": found["tips"], "common": found["commands"]}


def catalog(root: Path, project: Project, spec: Spec) -> dict[str, Any]:
    state = _state_file(root, project)
    commands = [
        _command(feature.id, command) for feature in spec.features for command in feature.commands
    ]
    return {
        "project": project.id,
        "about": spec.interface[0] if spec.interface else "",
        "commands": commands,
        "save": save_options(state.read_text(encoding="utf-8")) if state else [],
        **_common(root, project.id, commands),
    }


def _text(root: Path, project: Project) -> str:
    found = catalog(root, project, load_spec(root, project.id))
    return json.dumps(found, indent="\t", ensure_ascii=False) + "\n"


def stale(root: Path) -> list[str]:
    """The projects whose file is not what `write` would write."""
    return [
        name
        for name, project in sorted(load_projects(root).items())
        if not (path := root / FOLDER / f"{name}.json").is_file()
        or path.read_text(encoding="utf-8") != _text(root, project)
    ]


def write(root: Path) -> list[Path]:
    """Writes every project's file and returns their paths."""
    (root / FOLDER).mkdir(parents=True, exist_ok=True)
    paths = []
    for name, project in sorted(load_projects(root).items()):
        path = root / FOLDER / f"{name}.json"
        path.write_text(_text(root, project), encoding="utf-8")
        paths.append(path)
    return paths
