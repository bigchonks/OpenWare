import io
import json
import zipfile
from pathlib import Path

import pytest

from suite_harness.agent.inspect_file import describe, describe_path
from suite_harness.bench.inputs import choose_inputs
from suite_harness.gates.playwright_report import annotations, file_outcomes
from suite_harness.gates.ratchet import check_ratchet
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.repo import find_root
from suite_shared.scoring import RatchetSettings

FIXTURES = find_root(Path(__file__)) / "product/fixtures/pdf-toolkit"


def report(*specs: tuple[str, list[str]]) -> str:
    return json.dumps(
        {
            "suites": [
                {
                    "suites": [
                        {
                            "specs": [
                                {
                                    "file": f,
                                    "tests": [
                                        {
                                            "status": s,
                                            "projectName": "chromium",
                                            "results": [
                                                {
                                                    "annotations": [
                                                        {
                                                            "type": "suite-measure",
                                                            "description": '{"name": "m", "ms": 5}',
                                                        }
                                                    ]
                                                }
                                            ],
                                        }
                                        for s in statuses
                                    ],
                                }
                                for f, statuses in specs
                            ]
                        }
                    ]
                }
            ]
        }
    )


def test_file_outcomes() -> None:
    text = report(
        ("tools/t/tests/e2e/a/a.spec.ts", ["expected", "skipped"]),
        ("tools/t/tests/e2e/b/b.spec.ts", ["expected", "unexpected"]),
    )
    files = [
        "tools/t/tests/e2e/a/a.spec.ts",
        "tools/t/tests/e2e/b/b.spec.ts",
        "tools/t/tests/e2e/c/c.spec.ts",
    ]
    assert file_outcomes(text, files) == dict(
        zip(files, ["passed", "failed", "failed"], strict=True)
    )
    assert file_outcomes(None, files[:1]) == {files[0]: "failed"}
    assert annotations(text, "suite-measure")[0] == ("chromium", {"name": "m", "ms": 5})


def test_ratchet() -> None:
    settings = RatchetSettings(gated=("import_cycles", "duplicated_lines"))
    check_ratchet(
        {"import_cycles": 1, "largest_file_lines": 10},
        {"import_cycles": 1, "largest_file_lines": 99},
        settings,
    )
    with pytest.raises(HarnessError) as error:
        check_ratchet({"import_cycles": 0}, {"import_cycles": 1}, settings)
    assert error.value.code is ErrorCode.MINER_RATCHET


def test_inputs_are_deterministic_and_rotate_with_the_seed() -> None:
    first = choose_inputs(FIXTURES, "commit-a", 3)
    assert first == choose_inputs(FIXTURES, "commit-a", 3) and len(first) == 3
    seeds = {tuple(choose_inputs(FIXTURES, f"commit-{i}", 2)) for i in range(10)}
    assert len(seeds) > 1


def test_describes_pdfs_zips_images_and_text() -> None:
    alpha = describe_path(FIXTURES / "alpha.pdf")
    assert (
        alpha["page_count"] == 3
        and alpha["title"] == "Alpha"
        and alpha["author"] == "Suite Fixtures"
    )
    assert [b["title"] for b in alpha["bookmarks"]] == ["Alpha 1", "Alpha 2", "Alpha 3"]
    assert alpha["pages"][2]["text"] == "Alpha page 3" and alpha["pages"][0]["rotation"] == 0
    assert "error" in describe_path(FIXTURES / "broken.pdf")
    assert describe_path(FIXTURES / "photo.png") | {"bytes": 0} == {
        "name": "photo.png",
        "bytes": 0,
        "type": "png",
        "width": 400,
        "height": 300,
    }
    assert describe(b"plain words", "n.txt")["text"] == "plain words"
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("alpha-1.pdf", (FIXTURES / "gamma.pdf").read_bytes())
    entries = describe(buffer.getvalue(), "pages.zip")["entries"]
    assert entries[0]["name"] == "alpha-1.pdf" and entries[0]["page_count"] == 1
