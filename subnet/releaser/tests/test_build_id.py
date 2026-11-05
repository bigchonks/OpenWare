from pathlib import Path

import pytest

from suite_releaser.build_id import FileDigest, build_id, digest_tree, is_build_path


def test_matches_the_shared_vector() -> None:
    # The same vector is checked by services/platform/test/formats.test.ts.
    digests = [
        FileDigest("index.html", "a" * 64, 1),
        FileDigest("assets/app.js", "b" * 64, 1),
    ]
    assert build_id(digests) == "e38c323ba2dc223b98864aac117bf9ec"


def test_digests_a_tree_with_relative_paths(tmp_path: Path) -> None:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<p>hi</p>")
    (tmp_path / "assets/app.js").write_text("1")
    digests = digest_tree(tmp_path)
    assert [d.path for d in digests] == ["assets/app.js", "index.html"]
    assert digests[1].size == 9
    (tmp_path / "index.html").write_text("<p>changed</p>")
    assert build_id(digest_tree(tmp_path)) != build_id(digests)


@pytest.mark.parametrize(
    ("path", "allowed"),
    [("index.html", True), ("assets/a-b_c.1.js", True), (".env", False), ("a/../b", False)],
)
def test_build_paths(path: str, allowed: bool) -> None:
    assert is_build_path(path) is allowed
