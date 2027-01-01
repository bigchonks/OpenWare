from dataclasses import dataclass
from typing import Any

from openware_shared.claims import claimed
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.schemas import problems


@dataclass(frozen=True, slots=True)
class Manifest:
    """What a submission says about itself: its project, the main commit it was written on and the
    score its miner's own check gave. The score only decides when it is tested; what the change
    adds is what the validation tests find."""

    project: str
    base_commit: str
    score: float = 0.0


def parse_manifest(data: Any, schema_dir: Any) -> Manifest:
    found = problems(schema_dir, "manifest.schema.json", data)
    if found:
        raise HarnessError(
            ErrorCode.MINER_MANIFEST_INVALID, "manifest.yaml is invalid:\n" + "\n".join(found)
        )
    return Manifest(data["project"], data["base_commit"], claimed(data))
