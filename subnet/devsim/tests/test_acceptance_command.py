"""`openware-devsim acceptance` on a commit, with the prepared base and the test listing stood in for:
neither a build nor a test run."""

import pytest

from openware_devsim import cli, gitrepo
from openware_devsim.settings import Settings
from openware_harness.local.base import BaseResults, BaseTree, ProjectRun
from openware_harness.local.validation import CODE

PDF = "pdf-toolkit"
FILE = "tests/validation/pdf-toolkit/merge.test.ts"


def test_check_on_a_commit_checks_the_coverage_of_that_commits_spec_too(
    settings: Settings, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    commit = gitrepo.head(settings.repo, "staging")
    outcomes = {
        (FILE, "pdf.merge.output", CODE): "passed",
        (FILE, "pdf.merge.remove", CODE): "failed",
    }
    results = BaseResults(commit, {}, {PDF: ProjectRun(dict(outcomes), [])})
    asked: list[object] = []
    titles = [(FILE, "pdf.merge.output"), (FILE, "pdf.merge.remove"), (FILE, "pdf.merge.typo")]

    def listed(tree: object, project: object, out: object) -> list[tuple[str, str]]:
        asked.append(tree)
        return titles

    monkeypatch.setattr(cli, "prepare_base", lambda *_: BaseTree(commit, settings.source, results))
    monkeypatch.setattr(cli, "list_titles", listed)

    def run(command: str) -> tuple[int, str]:
        argv = ["acceptance", command, "--project", PDF, "--commit", "staging"]
        code = cli.acceptance(settings, cli.parser().parse_args(argv))
        return code, capsys.readouterr().out

    code, printed = run("check")
    assert code == 1 and asked == [settings.source], "the commit's own tree"
    assert "pdf.merge.bug-empty has no validation test" in printed
    assert f"pdf.merge.typo ({FILE}) is not a criterion or bug id" in printed
    assert "passed   pdf.merge.output" in printed

    titles[2] = (FILE, "pdf.merge.bug-empty")
    assert run("check") == (0, "passed   pdf.merge.output\nfailed   pdf.merge.remove\n")

    results.projects[PDF].tests[(FILE, "pdf.merge.bug-empty", CODE)] = "passed"
    code, printed = run("check")
    assert code == 1 and "pdf.merge.bug-empty passes on" in printed

    titles[2] = (FILE, "pdf.merge.typo")
    assert run("run")[0] == 0, "`run` only prints the outcomes"
