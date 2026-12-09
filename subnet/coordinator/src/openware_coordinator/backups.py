"""Daily backups to an S3-compatible bucket: a Postgres dump read from standard input and a git
bundle of main, kept for a number of days (docs/guides/operations.md#backups)."""

import io
import logging
import subprocess
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import BinaryIO, Protocol

from minio import Minio

log = logging.getLogger("openware.backups")

DUMP_PREFIX = "postgres/"
MAIN_PREFIX = "main/"


class Bucket(Protocol):
    def put(self, key: str, data: BinaryIO, length: int) -> None: ...
    def listed(self, prefix: str) -> list[tuple[str, datetime]]: ...
    def remove(self, key: str) -> None: ...


class S3Bucket:
    def __init__(self, client: Minio, bucket: str) -> None:
        self.client = client
        self.bucket = bucket

    def put(self, key: str, data: BinaryIO, length: int) -> None:
        self.client.put_object(self.bucket, key, data, length)

    def listed(self, prefix: str) -> list[tuple[str, datetime]]:
        objects = self.client.list_objects(self.bucket, prefix=prefix, recursive=True)
        return [(o.object_name, o.last_modified) for o in objects if o.last_modified]

    def remove(self, key: str) -> None:
        self.client.remove_object(self.bucket, key)


def back_up(bucket: Bucket, dump: BinaryIO, repo: Path, keep_days: int, now: datetime) -> list[str]:
    """Stores the dump and a bundle of every branch of `repo` under today's date, then removes
    backups older than `keep_days`. Refuses an empty dump, which a failed pg_dump leaves.
    Returns the keys stored."""
    data = dump.read()
    if not data:
        raise ValueError("The dump is empty: nothing was backed up")
    stamp = now.strftime("%Y-%m-%d")
    stored = [f"{DUMP_PREFIX}{stamp}.sql.gz", f"{MAIN_PREFIX}{stamp}.bundle"]
    bucket.put(stored[0], io.BytesIO(data), len(data))
    with tempfile.TemporaryDirectory() as scratch:
        bundle = Path(scratch) / "main.bundle"
        subprocess.run(
            ["git", "-C", str(repo), "bundle", "create", str(bundle), "--branches"],
            check=True, capture_output=True,
        )  # fmt: skip
        with bundle.open("rb") as file:
            bucket.put(stored[1], file, bundle.stat().st_size)
    cutoff = now - timedelta(days=keep_days)
    for prefix in (DUMP_PREFIX, MAIN_PREFIX):
        for key, modified in bucket.listed(prefix):
            if modified < cutoff and key not in stored:
                bucket.remove(key)
                log.info("Removed %s, older than %d days", key, keep_days)
    log.info("Backed up %s", ", ".join(stored))
    return stored


def utc_now() -> datetime:
    return datetime.now(UTC)
