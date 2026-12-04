"""The validation tests cover each sim project's spec exactly: one test per criterion and bug,
titled with its id, and one bad-input test per command. Collected with `vitest list`, so no test
runs."""

from pathlib import Path

import pytest

from devsim.tests.sim_fixture import ROOT
from openware_harness.local.validation import coverage_problems, list_titles, validation_files
from openware_shared.projects import load_projects
from openware_shared.spec import load_spec


@pytest.mark.parametrize("name", ["pdf-toolkit", "audio-editor", "audio-editor-native"])
def test_validation_titles_cover_the_spec(tmp_path: Path, name: str) -> None:
    project = load_projects(ROOT)[name]
    if not validation_files(ROOT, project):
        pytest.skip("No validation tests yet")
    titles = list_titles(ROOT, project, tmp_path)
    spec = load_spec(ROOT, name)
    assert coverage_problems(spec.items(), titles, spec.commands()) == []
