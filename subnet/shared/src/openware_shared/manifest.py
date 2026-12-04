from dataclasses import dataclass
from typing import Any

from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.schemas import problems


@dataclass(frozen=True, slots=True)
class Manifest:
    """What a submission says about itself: its project and the main commit it was written on.
    It claims nothing; the validation tests decide what the change adds."""

    project: str
    base_commit: str


def parse_manifest(data: Any, schema_dir: Any) -> Manifest:
    found = problems(schema_dir, "manifest.schema.json", data)
    if found:
        raise HarnessError(
            ErrorCode.MINER_MANIFEST_INVALID, "manifest.yaml is invalid:\n" + "\n".join(found)
        )
    return Manifest(project=data["project"], base_commit=data["base_commit"])
