"""What the build stage takes out of its container, and when: before the submission's own code
has run there. A stand-in container records what is asked of it."""

import io
import json
import tarfile
from pathlib import Path

import pytest

from openware_harness.gates import build
from openware_harness.gates.build import (
    DOCKER_PATHS,
    READS_ONLY,
    build_candidate_tree,
    candidate_steps,
)
from openware_harness.gates.record import GateLog
from openware_harness.gates.verify import serving_tree
from openware_harness.sandbox.base import BaseWorkspace
from openware_harness.sandbox.docker import StepResult
from openware_harness.sandbox.trees import Tree
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring

LIMITS = load_scoring(find_root(Path(__file__))).limits
HONEST = {"tools": {"t": {"duplicated_lines": 40}}}
FORGED = {"tools": {"t": {}}}


def archive(files: dict[str, bytes], link: tuple[str, str] | None = None) -> bytes:
    data = io.BytesIO()
    with tarfile.open(fileobj=data, mode="w") as tar:
        for name, content in files.items():
            member = tarfile.TarInfo(name)
            member.size = len(content)
            tar.addfile(member, io.BytesIO(content))
        if link is not None:
            member = tarfile.TarInfo(link[0])
            member.type, member.linkname = tarfile.SYMTYPE, link[1]
            tar.addfile(member)
    return data.getvalue()


class Box:
    """A container in which the submission's unit tests overwrite the metrics and the build."""

    def __init__(self, failing: str = "", link: tuple[str, str] | None = None) -> None:
        self.failing = failing
        self.link = link
        self.events: list[str] = []
        self.owner = ""
        self.metrics: object = HONEST
        self.dist = b"built from the source"

    def __call__(self, *_: object, owner: str = "", **__: object) -> "Box":
        self.owner = owner
        return self

    def __enter__(self) -> "Box":
        return self

    def __exit__(self, *_: object) -> None:
        self.events.append("stopped")

    def run(self, script: str, timeout: float) -> StepResult:
        if script.startswith("shopt"):
            return StepResult(0, "")
        if "ls -d" in script:
            self.events.append(script.split(" && ", 1)[1])
            return StepResult(0, "tools/t/dist\ntools/t/crates/core/pkg\n")
        name = next(step.name for step in (*STEPS, *NO_SHELL) if script.endswith(step.script))
        self.events.append(name)
        if name == "unit-tests":
            self.metrics, self.dist = FORGED, b"swapped by a test"
        return StepResult(1 if name == self.failing else 0, f"{name} output")

    def read_file(self, path: str) -> bytes:
        self.events.append(f"read {path}")
        return json.dumps(self.metrics).encode()

    def read_tree(self, paths: list[str], limit: int) -> bytes:
        self.events.append(f"read {' '.join(paths)}")
        return archive({"repo/tools/t/dist/index.html": self.dist}, self.link)


STEPS = candidate_steps("t", [], False, DOCKER_PATHS)
NO_SHELL = candidate_steps("t", [], False, DOCKER_PATHS, shell=False)
"""A submission's steps: it cannot change the shell, so they do not build it."""


def built(box: Box, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[build.BuildOutput, GateLog]:  # fmt: skip
    source = tmp_path / "source"
    for tool, manifest in (("t", "id: t\n"), ("other", "id: other\n")):
        (source / "tools" / tool).mkdir(parents=True, exist_ok=True)
        (source / "tools" / tool / "tool.yaml").write_text(manifest)
    monkeypatch.setattr(build, "Container", box)
    gates = GateLog()
    tree = Tree("repo", source, tmp_path / "node_modules", 64)
    output = build_candidate_tree(
        tree, "image", LIMITS, STEPS, gates, tmp_path / "artifacts", tool="t", owner="abc"
    )
    return output, gates


def test_metrics_and_build_leave_the_container_before_submitted_code_runs(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    box = Box()
    output, gates = built(box, tmp_path, monkeypatch)
    assert set(box.events[:6]) == READS_ONLY, "in any order, as they run side by side"
    assert box.events[6:] == [
        "build",
        "read /w/repo/.harness/metrics.json",
        "ls -d tools/t/dist tools/t/crates/*/pkg 2>/dev/null || true",
        "read repo/apps/shell/dist repo/tools/t/dist repo/tools/t/crates/core/pkg",
        "unused-code",
        "unit-tests",
        "stopped",
    ]
    assert [gate["name"] for gate in gates.entries] == [
        "lint", "structure", "imports", "security", "metrics", "typecheck", "build",
        "unused-code", "unit-tests",
    ]  # fmt: skip
    assert output.metrics == HONEST
    assert (output.artifacts / "tools/t/dist/index.html").read_bytes() == b"built from the source"
    assert box.owner == "abc"


def test_the_tool_manifest_comes_from_the_tree_the_container_was_filled_from(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    output, _ = built(Box(), tmp_path, monkeypatch)
    assert (output.artifacts / "tools/t/tool.yaml").read_text() == "id: t\n"
    assert not (output.artifacts / "tools/other").exists()


def test_failing_unit_tests_still_fail_the_submission(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    box = Box(failing="unit-tests")
    with pytest.raises(HarnessError) as error:
        built(box, tmp_path, monkeypatch)
    assert error.value.code is ErrorCode.MINER_UNIT_TESTS and error.value.gate == "unit-tests"
    assert box.events[-1] == "stopped"


def test_a_failed_static_check_stops_before_anything_is_read(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    box = Box(failing="structure")
    with pytest.raises(HarnessError) as error:
        built(box, tmp_path, monkeypatch)
    assert error.value.code is ErrorCode.MINER_STRUCTURE and error.value.gate == "structure"
    assert set(box.events[:-1]) == READS_ONLY and box.events[-1] == "stopped"


def test_of_steps_side_by_side_the_one_over_its_time_is_the_one_that_failed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    class Late(Box):
        """Its type check runs over its time, which ends the container under the other steps."""

        def run(self, script: str, timeout: float) -> StepResult:
            if script.endswith(" typecheck"):
                return StepResult(124, "Stopped", True, timeout)
            if "check:security" in script:
                raise HarnessError(ErrorCode.VALIDATOR_DOCKER, "stopped while a step ran in it")
            return super().run(script, timeout)

    with pytest.raises(HarnessError) as error:
        built(Late(), tmp_path, monkeypatch)
    assert error.value.code is ErrorCode.MINER_TIMEOUT and error.value.gate == "typecheck"


def test_build_output_that_cannot_be_unpacked_safely_fails_the_build(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    with pytest.raises(HarnessError) as error:
        built(Box(link=("repo/tools/t/dist/passwd", "/etc/passwd")), tmp_path, monkeypatch)
    assert error.value.code is ErrorCode.MINER_BUILD


def test_metrics_that_are_not_an_object_are_a_fault_of_the_harness(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    box = Box()
    box.metrics = ["not", "metrics"]
    with pytest.raises(HarnessError) as error:
        built(box, tmp_path, monkeypatch)
    assert error.value.code is ErrorCode.VALIDATOR_INTERNAL


def test_without_a_named_tool_every_build_is_taken(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    box = Box()
    monkeypatch.setattr(build, "Container", box)
    source = tmp_path / "source"
    for tool in ("t", "other"):
        (source / "tools" / tool).mkdir(parents=True)
        (source / "tools" / tool / "tool.yaml").write_text(f"id: {tool}\n")
    tree = Tree("repo", source, tmp_path / "node_modules", 64)
    steps = [step for step in STEPS if step.name in ("metrics", "build")]
    output = build_candidate_tree(tree, "image", LIMITS, steps, GateLog(), tmp_path / "artifacts")
    assert "ls -d tools/*/dist tools/*/crates/*/pkg 2>/dev/null || true" in box.events
    assert (output.artifacts / "tools/other/tool.yaml").read_text() == "id: other\n"
    assert output.metrics == HONEST


def test_the_shells_build_is_taken_only_when_a_step_builds_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    box = Box()
    monkeypatch.setattr(build, "Container", box)
    (tmp_path / "source").mkdir()
    tree = Tree("repo", tmp_path / "source", tmp_path / "node_modules", 64)
    steps = [step for step in NO_SHELL if step.name in ("metrics", "build")]
    assert build.SHELL_BUILD not in steps[-1].commands
    build_candidate_tree(tree, "image", LIMITS, steps, GateLog(), tmp_path / "artifacts", tool="t")
    assert "read repo/tools/t/dist repo/tools/t/crates/core/pkg" in box.events


def test_a_served_tree_keeps_mains_shell_under_a_candidates_tool_build(tmp_path: Path) -> None:
    repo, artifacts = tmp_path / "bases/main/repo", tmp_path / "artifacts"
    files = {
        repo / "apps/shell/dist/index.html": "main's shell",
        repo / "tools/t/dist/index.html": "main's tool",
        repo / "tools/t/tool.yaml": "id: t\n",
        artifacts / "tools/t/dist/index.html": "the candidate's tool",
        artifacts / "tools/t/tool.yaml": "id: t\ncapabilities: [files]\n",
    }
    for path, text in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
    base = BaseWorkspace("c" * 40, repo)

    tree = serving_tree(base, tmp_path / "serve", artifacts, {})
    assert (tree / "apps/shell/dist/index.html").read_text() == "main's shell"
    assert (tree / "tools/t/dist/index.html").read_text() == "the candidate's tool"
    assert "capabilities" in (tree / "tools/t/tool.yaml").read_text()

    (artifacts / "apps/shell/dist").mkdir(parents=True)
    (artifacts / "apps/shell/dist/index.html").write_text("a shell built with the tools")
    tree = serving_tree(base, tmp_path / "serve", artifacts, {})
    assert (tree / "apps/shell/dist/index.html").read_text() == "a shell built with the tools"
