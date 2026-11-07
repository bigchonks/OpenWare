"""The acceptance tests cover the PDF toolkit spec exactly: one test per criterion and bug, titled
with its id. Collected with `playwright test --list`, so no browser or server runs."""

from pathlib import Path

import pytest

from devsim.tests.sim_fixture import ROOT
from suite_harness.local.browser import acceptance_dir, coverage_problems, list_titles
from suite_shared.spec import load_spec


def test_acceptance_titles_cover_the_spec(tmp_path: Path) -> None:
    folder = ROOT / acceptance_dir(ROOT, "pdf-toolkit")
    if not folder.is_dir():
        pytest.skip("No acceptance tests yet")
    spec = load_spec(ROOT, "pdf-toolkit")
    files = sorted(str(p.relative_to(ROOT)) for p in folder.rglob("*.spec.ts"))
    titles = list_titles(ROOT, files, tmp_path)
    ids = [c.id for f in spec.features for c in f.criteria] + [b.id for b in spec.bugs]
    assert coverage_problems(ids, titles) == []
