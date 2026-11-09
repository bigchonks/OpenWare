from pathlib import Path
from typing import Any

import pytest
import yaml

from suite_shared.errors import HarnessError
from suite_shared.repo import find_root
from suite_shared.spec import load_spec

ROOT = find_root(Path(__file__))


def feature(name: str, priority: int, depends_on: list[str] | None = None) -> dict[str, Any]:
    item: dict[str, Any] = {
        "id": f"demo.{name}",
        "priority": priority,
        "directory": name,
        "summary": name,
        "criteria": [{"id": f"demo.{name}.a", "given": "g", "when": "w", "then": "t"}],
    }
    if depends_on is not None:
        item["depends_on"] = depends_on
    return item


def write(tmp_path: Path, features: list[dict[str, Any]]) -> Path:
    (tmp_path / "schemas").symlink_to(ROOT / "schemas")
    (tmp_path / "product/spec").mkdir(parents=True)
    spec = {"project": "demo", "features": features}
    (tmp_path / "product/spec/demo.yaml").write_text(yaml.safe_dump(spec))
    return tmp_path


def test_features_share_priority_groups_and_wait_on_their_dependencies(tmp_path: Path) -> None:
    spec = load_spec(
        write(
            tmp_path,
            [
                feature("menu", 1),
                feature("reverb", 2, ["demo.menu"]),
                feature("echo", 1, ["demo.menu"]),
            ],
        ),
        "demo",
    )
    assert [f.id for f in spec.by_priority()] == ["demo.menu", "demo.echo", "demo.reverb"]
    reverb = spec.feature("demo.reverb")
    assert reverb is not None and reverb.value(100) == 50
    assert spec.waiting_on(reverb, {"demo.reverb.a"}) == ["demo.menu"]
    assert not spec.counts(reverb, {"demo.reverb.a"}, set())
    assert spec.counts(reverb, {"demo.reverb.a", "demo.menu.a"}, set())


@pytest.mark.parametrize(
    ("features", "problem"),
    [
        ([feature("reverb", 1, ["demo.menu"])], "depends on unknown feature demo.menu"),
        (
            [feature("a", 1, ["demo.c"]), feature("b", 1, ["demo.a"]), feature("c", 1, ["demo.b"])],
            "in a loop: demo.a -> demo.c -> demo.b -> demo.a",
        ),
        ([feature("a", 1, ["demo.a"])], "in a loop: demo.a -> demo.a"),
    ],
)
def test_unknown_dependencies_and_loops_are_rejected(
    tmp_path: Path, features: list[dict[str, Any]], problem: str
) -> None:
    with pytest.raises(HarnessError, match=problem):
        load_spec(write(tmp_path, features), "demo")


def test_the_pdf_toolkit_spec_loads_with_its_dependencies() -> None:
    spec = load_spec(ROOT, "pdf-toolkit")
    history, watermark = spec.feature("pdf.history"), spec.feature("pdf.watermark")
    assert history is not None and history.depends_on == ("pdf.workspace", "pdf.delete")
    assert watermark is not None and "pdf.reverse" in watermark.depends_on
    assert {f.priority for f in spec.features} == {1, 2, 3}
