import math
from collections.abc import Collection
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.schemas import load_validated


@dataclass(frozen=True, slots=True)
class Criterion:
    id: str
    given: str
    when: str
    then: str


@dataclass(frozen=True, slots=True)
class Control:
    """A control the acceptance tests drive: an ARIA role and an accessible name."""

    role: str
    name: str
    note: str = ""


@dataclass(frozen=True, slots=True)
class Feature:
    id: str
    rank: int
    directory: str
    summary: str
    criteria: tuple[Criterion, ...]
    weight: float | None = None
    controls: tuple[Control, ...] = ()

    def value(self, feature_base: float) -> float:
        """What completing the feature is worth. Its criteria only say when it is complete, so
        meeting some of them is worth nothing."""
        return self.weight if self.weight is not None else feature_base / math.sqrt(self.rank)

    def completed(self, met: Collection[str], before: Collection[str]) -> bool:
        """Every criterion is in `met`, and not every one was in `before`."""
        ids = [c.id for c in self.criteria]
        return all(i in met for i in ids) and not all(i in before for i in ids)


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

    def bug(self, bug_id: str) -> Bug | None:
        return next((b for b in self.bugs if b.id == bug_id), None)

    def perf_target(self, benchmark: str) -> PerfTarget | None:
        return next((t for t in self.perf_targets if t.benchmark == benchmark), None)


def _check(spec: Spec) -> list[str]:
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
    ranks = [f.rank for f in spec.features]
    if len(ranks) != len(set(ranks)):
        problems.append("feature ranks must be unique")
    directories = [f.directory for f in spec.features]
    if len(directories) != len(set(directories)):
        problems.append("feature directories must be unique")
    return problems


def parse_spec(data: Any) -> Spec:
    features = tuple(
        Feature(
            id=f["id"],
            rank=f["rank"],
            directory=f["directory"],
            summary=f["summary"],
            weight=f.get("weight"),
            controls=tuple(
                Control(role=c["role"], name=c["name"], note=c.get("note", ""))
                for c in f.get("controls", [])
            ),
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
    )


def load_spec(root: Path, project: str) -> Spec:
    path = root / "product/spec" / f"{project}.yaml"
    if not path.is_file():
        return Spec(project=project, features=(), perf_targets=())
    spec = parse_spec(load_validated(path, root / "schemas", "spec.schema.json"))
    problems = _check(spec)
    if spec.project != project:
        problems.append(f"project is {spec.project}, expected {project}")
    if problems:
        raise HarnessError(ErrorCode.VALIDATOR_CONFIG, f"{path.name}: " + "; ".join(problems))
    return spec
