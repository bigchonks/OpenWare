import os
from collections.abc import Callable
from pathlib import Path

import pytest

from openware_releaser.build_id import FileDigest, build_id, digest_tree, is_build_path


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


def link_to_a_file(root: Path, outside: Path) -> None:
    (root / "assets/env.txt").symlink_to(outside / "secret")


def link_to_a_folder(root: Path, outside: Path) -> None:
    (root / "more").symlink_to(outside, target_is_directory=True)


def named_pipe(root: Path, outside: Path) -> None:
    os.mkfifo(root / "assets/pipe")


@pytest.mark.parametrize(
    ("plant", "message"),
    [
        (link_to_a_file, "assets/env.txt is a link"),
        (link_to_a_folder, "more is a link"),
        (named_pipe, "assets/pipe is not a regular file"),
    ],
)
def test_build_output_with_a_link_or_a_special_file_is_refused(
    tmp_path: Path, plant: Callable[[Path, Path], None], message: str
) -> None:
    """Build-time code writes the output; whatever a link in it points to must not be published."""
    outside, root = tmp_path / "outside", tmp_path / "dist"
    (root / "assets").mkdir(parents=True)
    outside.mkdir()
    (outside / "secret").write_text("token")
    (root / "index.html").write_text("<p>hi</p>")
    plant(root, outside)
    with pytest.raises(ValueError, match=message):
        digest_tree(root)


def test_build_output_that_is_itself_a_link_is_refused(tmp_path: Path) -> None:
    (tmp_path / "outside").mkdir()
    (tmp_path / "outside/secret").write_text("token")
    (tmp_path / "dist").symlink_to(tmp_path / "outside", target_is_directory=True)
    with pytest.raises(ValueError, match="dist is a link"):
        digest_tree(tmp_path / "dist")


@pytest.mark.parametrize(
    ("path", "allowed"),
    [("index.html", True), ("assets/a-b_c.1.js", True), (".env", False), ("a/../b", False)],
)
def test_build_paths(path: str, allowed: bool) -> None:
    assert is_build_path(path) is allowed
