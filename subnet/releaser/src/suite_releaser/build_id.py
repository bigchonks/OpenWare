"""Build ids, computed exactly as services/platform/src/build-id.ts computes them."""

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path

_SEGMENT = re.compile(r"^[A-Za-z0-9_-][A-Za-z0-9._-]*$")
MAX_PATH_LENGTH = 200


@dataclass(frozen=True, slots=True)
class FileDigest:
    path: str
    sha256: str
    size: int


def is_build_path(path: str) -> bool:
    return len(path) <= MAX_PATH_LENGTH and all(_SEGMENT.match(part) for part in path.split("/"))


def tree_files(root: Path) -> list[Path]:
    return sorted(path for path in root.rglob("*") if path.is_file())


def digest_tree(root: Path) -> list[FileDigest]:
    digests = []
    for path in tree_files(root):
        relative = path.relative_to(root).as_posix()
        if not is_build_path(relative):
            raise ValueError(f"{relative} is not an allowed build path")
        data = path.read_bytes()
        digests.append(FileDigest(relative, hashlib.sha256(data).hexdigest(), len(data)))
    return sorted(digests, key=lambda digest: digest.path)


def build_id(digests: list[FileDigest]) -> str:
    """SHA-256 over one "<file sha256> <path>" line per file, sorted by path, cut to 32 characters."""
    listing = "".join(f"{d.sha256} {d.path}\n" for d in sorted(digests, key=lambda d: d.path))
    return hashlib.sha256(listing.encode()).hexdigest()[:32]
