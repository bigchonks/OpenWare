from dataclasses import dataclass
from typing import Any

from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.schemas import problems


@dataclass(frozen=True, slots=True)
class FeatureClaim:
    criteria: tuple[str, ...]
    tests: tuple[str, ...]
    type: str = "feature"


@dataclass(frozen=True, slots=True)
class BugClaim:
    issue: int
    tests: tuple[str, ...]
    type: str = "bug"


@dataclass(frozen=True, slots=True)
class PerfClaim:
    benchmark: str
    claimed_speedup: float
    type: str = "perf"


@dataclass(frozen=True, slots=True)
class MaintenanceClaim:
    duplicated_lines_removed: int = 0
    baseline_entries_cleared: int = 0
    type: str = "maintenance"


Claim = FeatureClaim | BugClaim | PerfClaim | MaintenanceClaim


@dataclass(frozen=True, slots=True)
class Manifest:
    project: str
    base_commit: str
    claims: tuple[Claim, ...]

    @property
    def criteria(self) -> list[str]:
        return [
            c for claim in self.claims if isinstance(claim, FeatureClaim) for c in claim.criteria
        ]

    @property
    def tests(self) -> list[str]:
        return [
            t
            for claim in self.claims
            if isinstance(claim, FeatureClaim | BugClaim)
            for t in claim.tests
        ]


def _claim(item: dict[str, Any]) -> Claim:
    kind = item["type"]
    if kind == "feature":
        return FeatureClaim(criteria=tuple(item["criteria"]), tests=tuple(item["tests"]))
    if kind == "bug":
        return BugClaim(issue=item["issue"], tests=tuple(item["tests"]))
    if kind == "perf":
        return PerfClaim(benchmark=item["benchmark"], claimed_speedup=item["claimed_speedup"])
    return MaintenanceClaim(
        duplicated_lines_removed=item.get("duplicated_lines_removed", 0),
        baseline_entries_cleared=item.get("baseline_entries_cleared", 0),
    )


def parse_manifest(data: Any, schema_dir: Any) -> Manifest:
    found = problems(schema_dir, "manifest.schema.json", data)
    if found:
        raise HarnessError(
            ErrorCode.MINER_MANIFEST_INVALID, "manifest.yaml is invalid:\n" + "\n".join(found)
        )
    return Manifest(
        project=data["project"],
        base_commit=data["base_commit"],
        claims=tuple(_claim(item) for item in data["claims"]),
    )
