import hashlib
import shutil
import uuid
from pathlib import Path

SUBNET_SOURCE = Path(__file__).resolve().parents[4]
PACKAGES = ("shared/src", "harness/src")


def harness_source(cache: Path) -> Path:
    """The harness's Python packages, copied under the cache so the Docker daemon can mount them.

    Inside a validator container the installed code is not on the host, but the cache is.
    """
    files = sorted(
        path
        for package in PACKAGES
        for path in (SUBNET_SOURCE / package).rglob("*.py")
        if "__pycache__" not in path.parts
    )
    digest = hashlib.sha256()
    for path in files:
        digest.update(str(path.relative_to(SUBNET_SOURCE)).encode() + b"\0" + path.read_bytes())
    target = cache / "harness-source" / digest.hexdigest()[:16]
    if not (target / "ready").is_file():
        staging = target.with_name(f"{target.name}.{uuid.uuid4().hex[:8]}")
        for path in files:
            destination = staging / path.relative_to(SUBNET_SOURCE)
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, destination)
        (staging / "ready").write_text("")
        try:
            staging.rename(target)
        except OSError:
            shutil.rmtree(staging)
    return target
