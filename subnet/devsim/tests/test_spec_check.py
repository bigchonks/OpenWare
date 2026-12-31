"""The check of how a spec's features fit together, and of the parts a new spec is written in."""

from pathlib import Path

import pytest

from devsim.tests.sim_fixture import ROOT
from openware_devsim import cli
from openware_devsim.spec_check import spec_problems, together_problems
from openware_shared.projects import Project, load_projects
from openware_shared.repo import parse_yaml
from openware_shared.spec import load_spec, parse_spec

HEAD = """# Product spec for Notes. Input files are in product/fixtures/notes/:
#   list.txt    two lines
project: notes
ui_check:
  focus: {role: textbox, name: Note}
features:
"""

FEATURE = """  - id: notes.{name}
    priority: {priority}
    depends_on: [{needs}]
    directory: {name}
    summary: A feature
    commands:
      - {{id: note.{name}, summary: Does it, shortcut: [{key}]{args}}}
    controls:
      - {{role: menuitem, name: "{item}", menu: ["Edit"], command: note.{name}{opens}}}
    criteria:
      - {{id: notes.{name}.works, given: {given}, when: it runs, then: it is done}}
"""


def feature(name: str, **changes: str) -> str:
    values = {
        "priority": "1", "needs": "", "key": f"Ctrl+{name[0].upper()}", "args": "",
        "item": name, "opens": "", "given": "list.txt is open",
    }  # fmt: skip
    return FEATURE.format(name=name, **(values | changes))


CRITERION = (
    "      - {{id: notes.{name}, given: list.txt is open, when: it runs, then: it is done}}\n"
)
TOGETHER = (
    feature("together", key="Ctrl+T")
    + "".join(CRITERION.format(name=f"together.{name}") for name in ("both", "undo", "gone"))
    + feature("others", key="Ctrl+O")
)


def found(*features: str) -> list[str]:
    return spec_problems(HEAD + "".join(features), ROOT / "schemas")


def test_a_spec_that_fits_together_has_no_problems() -> None:
    assert found(feature("add"), feature("move", needs="notes.add")) == []


@pytest.mark.parametrize(
    ("changes", "problem"),
    [
        ({"key": "Ctrl+A"}, "shortcut Ctrl+A with the focus on Note is in note.add and note.move"),
        ({"item": "add"}, "menu item Edit > add is in notes.add and notes.move"),
        ({"opens": ", opens: Sort"}, "notes.move opens Sort, which no feature describes"),
        ({"given": "opens other.txt"}, "other.txt is opened and not described"),
        (
            {"args": ", args: {on: {about: true or false, default: true}}"},
            "notes.move has settings and no criterion notes.move.settings",
        ),
        ({"needs": "notes.gone"}, "feature notes.move depends on unknown feature notes.gone"),
    ],
)
def test_names_what_does_not_fit(changes: dict[str, str], problem: str) -> None:
    assert found(feature("add"), feature("move", **changes)) == [problem]


def test_a_feature_needs_only_features_as_important_as_itself() -> None:
    problems = found(feature("add", priority="2"), feature("move", needs="notes.add"))
    assert problems == ["notes.move depends on notes.add, which has a less important priority"]


def test_a_value_cut_short_by_a_comment_is_named_with_its_line() -> None:
    text = feature("add").replace("summary: A feature", "summary: Fills it with #0000FF")
    assert found(text) == ["line 11 loses its text after #: put the value in quotes"]


def test_a_browser_app_is_for_several_people_at_once() -> None:
    def lacks(*features: str) -> list[str]:
        return together_problems(parse_spec(parse_yaml(HEAD + "".join(features))), None)

    assert lacks(TOGETHER) == []
    assert lacks(feature("together"), feature("others")) == [
        f"notes.together has no criterion notes.together.{name}"
        for name in ("both", "undo", "gone")
    ]
    assert lacks(feature("add")) == [
        f"no feature has the directory {name}, which every browser app needs"
        for name in ("together", "others")
    ]


@pytest.mark.parametrize("project", load_projects(ROOT).values(), ids=lambda each: each.id)
def test_every_app_here_is_for_several_people_or_native(project: Project) -> None:
    assert together_problems(load_spec(ROOT, project.id), project) == []


def test_joins_the_parts_and_writes_them_only_when_they_fit(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    source, work = tmp_path / "source", tmp_path / "work"
    (source / "product/spec").mkdir(parents=True)
    (source / "schemas").symlink_to(ROOT / "schemas")
    (work / "parts").mkdir(parents=True)
    (work / "HEAD.yaml").write_text(HEAD)
    (work / "parts/B.yaml").write_text(feature("move", needs="notes.add"))
    base = ["--data", str(tmp_path / "data"), "--source", str(source), "spec", "--project", "notes"]
    command = [*base, "--parts", str(work), "--write"]
    written = source / "product/spec/notes.yaml"

    assert cli.main(command) == 1 and not written.exists()
    assert "unknown feature notes.add" in capsys.readouterr().out
    (work / "parts/A.yaml").write_text(feature("add"))
    assert cli.main(command) == 1 and not written.exists()
    assert "no feature has the directory together" in capsys.readouterr().out
    (work / "parts/C.yaml").write_text(TOGETHER)
    assert cli.main(command) == 0
    joined = HEAD + feature("add") + feature("move", needs="notes.add") + TOGETHER
    assert written.read_text() == joined
    assert cli.main(base) == 0
