import json
from functools import cache
from pathlib import Path
from typing import Any

import yaml
from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.repo import read_yaml

SCHEMA_BASE = "https://schemas.saas-subnet.dev/"


@cache
def _registry_of(schema_dir: Path, files: tuple[tuple[str, int, int], ...]) -> Registry:
    del files  # part of the cache key only
    resources = []
    for path in sorted(schema_dir.glob("*.schema.json")):
        resource = Resource.from_contents(json.loads(path.read_text(encoding="utf-8")))
        resources += [(path.name, resource), (SCHEMA_BASE + path.name, resource)]
    return Registry().with_resources(resources)


def _registry(schema_dir: Path) -> Registry:
    """The schemas in `schema_dir`, read again whenever one of them changes. A miner's clone
    keeps its path while staging brings new schemas, so the folder alone cannot be the key."""
    files = tuple(
        (path.name, stat.st_mtime_ns, stat.st_size)
        for path in sorted(schema_dir.glob("*.schema.json"))
        for stat in (path.stat(),)
    )
    return _registry_of(schema_dir, files)


def problems(schema_dir: Path, schema: str, data: Any) -> list[str]:
    """Every way `data` breaks `schema` (a file name in schemas/), as readable lines."""
    registry = _registry(schema_dir.resolve())
    validator = Draft202012Validator(
        registry.contents(schema), registry=registry, format_checker=FormatChecker()
    )
    errors = sorted(validator.iter_errors(data), key=lambda error: list(error.absolute_path))
    return [f"{_location(error.absolute_path)}: {error.message}" for error in errors]


def _location(path: Any) -> str:
    parts = [str(part) for part in path]
    return "/" + "/".join(parts) if parts else "(root)"


def load_validated(
    path: Path, schema_dir: Path, schema: str, code: ErrorCode = ErrorCode.VALIDATOR_CONFIG
) -> Any:
    """Reads a YAML or JSON file and raises HarnessError with `code` if it breaks the schema."""
    try:
        data = read_yaml(path)
    except (OSError, yaml.YAMLError) as error:
        raise HarnessError(code, f"{path.name}: {error}") from error
    found = problems(schema_dir, schema, data)
    if found:
        raise HarnessError(code, f"{path.name} is invalid:\n" + "\n".join(found))
    return data
