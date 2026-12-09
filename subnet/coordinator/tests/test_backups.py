import io
import subprocess
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import BinaryIO

import pytest

from openware_coordinator.backups import back_up

NOW = datetime(2026, 12, 9, 3, 30, tzinfo=UTC)


class MemoryBucket:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, datetime]] = {}

    def put(self, key: str, data: BinaryIO, length: int) -> None:
        body = data.read()
        assert len(body) == length
        self.objects[key] = (body, NOW)

    def listed(self, prefix: str) -> list[tuple[str, datetime]]:
        return [(key, at) for key, (_, at) in self.objects.items() if key.startswith(prefix)]

    def remove(self, key: str) -> None:
        del self.objects[key]


def main_repo(tmp_path: Path) -> Path:
    work = tmp_path / "work"
    work.mkdir()
    git = ["git", "-c", "user.name=t", "-c", "user.email=t@t"]
    subprocess.run([*git, "init", "--quiet", "--initial-branch=main"], cwd=work, check=True)
    (work / "README").write_text("main")
    subprocess.run([*git, "add", "."], cwd=work, check=True)
    subprocess.run([*git, "commit", "--quiet", "-m", "one"], cwd=work, check=True)
    bare = tmp_path / "main.git"
    subprocess.run(["git", "clone", "--quiet", "--bare", str(work), str(bare)], check=True)
    return bare


def test_stores_the_dump_and_a_bundle_of_main_and_drops_backups_past_their_days(
    tmp_path: Path,
) -> None:
    bucket = MemoryBucket()
    old, recent = NOW - timedelta(days=31), NOW - timedelta(days=29)
    bucket.objects = {
        "postgres/2026-11-08.sql.gz": (b"old", old),
        "main/2026-11-08.bundle": (b"old", old),
        "postgres/2026-11-10.sql.gz": (b"recent", recent),
        "other/2026-01-01": (b"not ours", old),
    }

    stored = back_up(bucket, io.BytesIO(b"dump"), main_repo(tmp_path), 30, NOW)

    assert stored == ["postgres/2026-12-09.sql.gz", "main/2026-12-09.bundle"]
    assert sorted(bucket.objects) == [
        "main/2026-12-09.bundle",
        "other/2026-01-01",
        "postgres/2026-11-10.sql.gz",
        "postgres/2026-12-09.sql.gz",
    ]
    assert bucket.objects["postgres/2026-12-09.sql.gz"][0] == b"dump"
    bundle = tmp_path / "check.bundle"
    bundle.write_bytes(bucket.objects["main/2026-12-09.bundle"][0])
    heads = subprocess.run(
        ["git", "bundle", "list-heads", str(bundle)], capture_output=True, text=True, check=True
    )
    assert "refs/heads/main" in heads.stdout


def test_an_empty_dump_is_refused_and_nothing_is_removed(tmp_path: Path) -> None:
    bucket = MemoryBucket()
    bucket.objects = {"postgres/2026-01-01.sql.gz": (b"old", NOW - timedelta(days=300))}
    with pytest.raises(ValueError, match="empty"):
        back_up(bucket, io.BytesIO(b""), main_repo(tmp_path), 30, NOW)
    assert list(bucket.objects) == ["postgres/2026-01-01.sql.gz"]
