"""What the public API says about a spec: `summary` with the state of every task, `text` in full."""

from collections.abc import Collection
from dataclasses import asdict
from typing import Any

from openware_shared.projects import Project
from openware_shared.spec import Command, Control, Spec


def summary(
    project: Project, name: str, spec: Spec, done: Collection[str], feature_base: float
) -> dict[str, Any]:
    """The project's features and bugs. `done` holds the criteria met and the bugs fixed."""
    return {
        "name": name,
        "description": project.description,
        "emission_share": project.emission_share,
        "features": [
            {
                "id": f.id,
                "priority": f.priority,
                "value": round(f.value(feature_base), 2),
                "depends_on": list(f.depends_on),
                "summary": f.summary,
                "criteria": [{"id": c.id, "met": c.id in done} for c in f.criteria],
            }
            for f in spec.by_priority()
        ],
        "bugs": [asdict(b) | {"fixed": b.id in done} for b in spec.bugs],
    }


def text(spec: Spec) -> dict[str, Any]:
    """The words of the spec, which change only when main does."""
    return {
        "project": spec.project,
        "interface": list(spec.interface),
        "features": {
            f.id: {
                "criteria": [asdict(c) for c in f.criteria],
                "controls": [_control(c) for c in f.controls],
                "commands": [_command(c) for c in f.commands],
            }
            for f in spec.features
        },
    }


def _filled(fields: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in fields.items() if value not in (None, "", ())}


def _control(control: Control) -> dict[str, Any]:
    fields = _filled(asdict(control))
    return fields | {"name": control.name}


def _command(command: Command) -> dict[str, Any]:
    fields = _filled(asdict(command))
    fields.pop("focus", None)
    if command.args:
        fields["args"] = [
            {"name": a.name, "about": a.about} | (a.facts() if a.setting else {})
            for a in command.args
        ]
    return fields
