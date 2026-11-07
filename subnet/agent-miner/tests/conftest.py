"""Fixtures: the stub model endpoint on port 4179 and a small repository shaped like the monorepo."""

from collections.abc import Iterator
from pathlib import Path

import pytest
from agent_fixture import STUB_PORT, StubModel, git, serving

from suite_harness.local.serve import port_in_use


@pytest.fixture
def stub() -> Iterator[StubModel]:
    if port_in_use(STUB_PORT):
        pytest.skip(f"port {STUB_PORT} is in use")
    with serving(STUB_PORT) as model:
        yield model


@pytest.fixture
def clone(tmp_path: Path) -> Path:
    """A repository with a tool directory, docs and an ignored work folder."""
    repo = tmp_path / "repo"
    (repo / "tools/pdf-toolkit/src").mkdir(parents=True)
    (repo / "tools/pdf-toolkit/tests/e2e/merge").mkdir(parents=True)
    (repo / "docs").mkdir()
    (repo / "tools/pdf-toolkit/src/main.tsx").write_text(
        "const a = 1;\nconst b = 2;\nconst a2 = 1;\n"
    )
    (repo / "tools/pdf-toolkit/tests/e2e/merge/merge.spec.ts").write_text("test();\n")
    (repo / "docs/guide.md").write_text("# Guide\nUse var(--suite-space).\n")
    (repo / ".gitignore").write_text("node_modules/\n.env\n")
    (repo / ".env").write_text("SECRET=1\n")
    git(tmp_path, "init", "-q", "-b", "main", str(repo))
    git(repo, "add", "-A")
    git(repo, "commit", "-qm", "base")
    return repo
