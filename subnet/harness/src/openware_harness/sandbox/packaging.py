"""Packaging desktop downloads in a container of their own: the tool's code is compiled with no
network, no secret and nothing of this machine but the repository and the folders packaging
writes. The release service signs the downloads afterwards (docs/platform.md#desktop-tools)."""

import hashlib
import os
import shlex
import shutil
import sys
import tempfile
from collections.abc import Callable, Sequence
from contextlib import suppress
from datetime import datetime
from pathlib import Path

from openware_harness.sandbox.docker import (
    Container,
    Limits,
    Mount,
    StepResult,
    docker,
    give_to_sandbox,
    image_exists,
    sandbox_user,
)
from openware_harness.sandbox.image import VENDOR_PATCH
from openware_shared.errors import ErrorCode, HarnessError

DOCKERFILE = Path(__file__).with_name("Packaging.Dockerfile")
REPOSITORY = "openware-packaging"
IMAGES_KEPT = 2
NATIVE_MANIFESTS = ("tools/*/Cargo.toml", "packages/native-sdk/Cargo.toml")
WINDOW_MANIFESTS = ("apps/window/Cargo.toml", "packages/native-sdk/Cargo.toml")


def _context_files(root: Path) -> dict[str, Path]:
    files = {name: root / name for name in ("rust-toolchain.toml", VENDOR_PATCH)}
    files["Dockerfile"] = DOCKERFILE
    for folder, patterns in (("native", NATIVE_MANIFESTS), ("window", WINDOW_MANIFESTS)):
        for manifest in sorted(path for pattern in patterns for path in root.glob(pattern)):
            for path in (manifest, manifest.with_name("Cargo.lock")):
                if path.is_file():
                    files[f"{folder}/{path.relative_to(root).as_posix()}"] = path
    return files


def packaging_tag(root: Path) -> str:
    """Derived from every input of the image, so a toolchain or lockfile change makes a new one."""
    digest = hashlib.sha256()
    for name, path in sorted(_context_files(root).items()):
        digest.update(name.encode() + b"\0" + path.read_bytes() + b"\0")
    return f"{REPOSITORY}:{digest.hexdigest()[:16]}"


def ensure_packaging_image(root: Path) -> str:
    """The packaging image for the tree at `root`, built when Docker does not have it yet."""
    tag = packaging_tag(root)
    if image_exists(tag):
        return tag
    with tempfile.TemporaryDirectory(prefix="openware-packaging-") as context:
        for name, path in _context_files(root).items():
            target = Path(context) / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, target)
        docker("build", "--quiet", "--tag", tag, context, timeout=7200)
    _prune(tag)
    return tag


def _prune(built: str) -> None:
    """Removes the packaging images beyond the newest IMAGES_KEPT, never `built`."""
    with suppress(HarnessError, ValueError):
        listed = docker("image", "ls", "--format", "{{.Tag}}", REPOSITORY).split()
        tags = [f"{REPOSITORY}:{tag}" for tag in listed if tag != "<none>"]
        if len(tags) <= IMAGES_KEPT:
            return
        made = docker("image", "inspect", "--format", "{{.Created}}", *tags).split()
        newest = sorted(zip(map(datetime.fromisoformat, made), tags, strict=True), reverse=True)
        for _, tag in newest[IMAGES_KEPT:]:
            if tag != built:
                with suppress(HarnessError):
                    docker("image", "rm", tag)


def packaging_limits() -> Limits:
    """Most of this machine: release builds of a desktop app take memory and every core."""
    if sys.platform == "win32":
        raise HarnessError(ErrorCode.VALIDATOR_DOCKER, "Packaging runs on Linux and macOS only")
    total_mb = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") // (1024 * 1024)
    return Limits(
        memory_mb=min(8192, total_mb * 3 // 4),
        disk_mb=0,
        cpus=float(os.cpu_count() or 1),
        pids=8192,
    )


def run_packaging(
    command: Sequence[str],
    repo: Path,
    env: dict[str, str],
    log: Path,
    timeout: float,
    writes: Sequence[Path] = (),
    reads: Sequence[Path] = (),
) -> StepResult:
    """Runs a packaging script in the packaging image for `repo`, with `env` as its only settings.
    The repository is mounted at /w/repo, each of `writes` outside it at /w/write-<n> and each
    of `reads`, read-only, at /w/read-<n>; this machine's paths in the command and in `env` are
    given as those. The repository and `writes` are given to the sandbox user, who writes them:
    build scripts write beside their own sources too. The output goes to `log`."""
    image = ensure_packaging_image(repo)
    (repo / "target").mkdir(exist_ok=True)
    _give(repo)
    for path in writes:
        path.mkdir(parents=True, exist_ok=True)
        give_to_sandbox(path)
    outside = [path for path in writes if not path.resolve().is_relative_to(repo.resolve())]
    places = [(repo, "/w/repo", False)]
    places += [(path, f"/w/write-{n}", False) for n, path in enumerate(outside)]
    places += [(path, f"/w/read-{n}", True) for n, path in enumerate(reads)]
    mounts = [Mount(path, inside, read_only) for path, inside, read_only in places]
    inside = _translator([(path, mounted) for path, mounted, _ in places])
    settings = {name: inside(value) for name, value in env.items()}
    settings["TMPDIR"] = "/w/repo/target/tmp"
    script = "mkdir -p /w/repo/target/tmp && cd /w/repo && " + shlex.join(map(inside, command))
    log.parent.mkdir(parents=True, exist_ok=True)
    with Container(image, packaging_limits(), mounts=mounts, env=settings) as container:
        result = container.run(script, timeout)
    log.write_text(result.output, encoding="utf-8")
    return result


def _translator(places: list[tuple[Path, str]]) -> Callable[[str], str]:
    """Gives a value with each of this machine's paths in `places`, as written or resolved,
    replaced by where it is mounted. The longest paths go first, so a folder inside another is
    not taken for it."""
    pairs = sorted(
        {(str(form), mounted) for path, mounted in places for form in (path, path.resolve())},
        key=lambda pair: len(pair[0]),
        reverse=True,
    )

    def inside(value: str) -> str:
        for host, mounted in pairs:
            if value == host or value.startswith(f"{host}/"):
                return mounted + value[len(host) :]
        return value

    return inside


def _give(path: Path) -> None:
    """Gives `path` to the sandbox user, unless it already is: what packaging writes in it later
    is the sandbox user's, so a tree given once needs no walk through its files again. `writes`,
    which this machine may have filled since, are given every time."""
    if path.stat().st_uid != sandbox_user()[0]:
        give_to_sandbox(path)
