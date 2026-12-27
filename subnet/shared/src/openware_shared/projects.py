from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.schemas import load_validated


@dataclass(frozen=True, slots=True)
class Project:
    id: str
    paths: tuple[str, ...]
    emission_share: float
    allowed_capabilities: tuple[str, ...]
    allowed_packages: tuple[str, ...]
    kind: Literal["browser", "native"] = "browser"
    validation_dirs: tuple[str, ...] = ()
    description: str = ""

    @property
    def validation(self) -> tuple[str, ...]:
        """The folders of the project's validation tests."""
        return self.validation_dirs or (f"tests/validation/{self.id}",)

    @property
    def tool_dir(self) -> str:
        """`tools/pdf-toolkit/**` -> `tools/pdf-toolkit`."""
        return self.paths[0].removesuffix("/**")

    @property
    def native(self) -> bool:
        return self.kind == "native"


def load_projects(root: Path) -> dict[str, Project]:
    data = load_validated(root / "product/projects.yaml", root / "schemas", "projects.schema.json")
    return {
        item["id"]: Project(
            id=item["id"],
            paths=tuple(item["paths"]),
            emission_share=item["emission_share"],
            allowed_capabilities=tuple(item["allowed_capabilities"]),
            allowed_packages=tuple(item["allowed_packages"]),
            kind=item.get("kind", "browser"),
            validation_dirs=tuple(item.get("validation", [])),
            description=item.get("description", ""),
        )
        for item in data["projects"]
    }


def load_project(root: Path, project_id: str) -> Project:
    project = load_projects(root).get(project_id)
    if project is None:
        raise HarnessError(ErrorCode.MINER_MANIFEST_INVALID, f"Unknown project {project_id}")
    return project
