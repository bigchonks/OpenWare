import hashlib
import json
import re
import shutil
import tempfile
import threading
from contextlib import suppress
from datetime import datetime
from pathlib import Path

from openware_harness.sandbox.docker import docker, image_exists
from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.repo import read_yaml

DOCKERFILE = Path(__file__).with_name("Dockerfile")
REPOSITORY = "openware-harness"
IMAGES_KEPT = 3
"""How many sandbox images stay. Each takes several gigabytes, and every change to a lockfile
makes a new one. More than the newest stay, because a round that began on an earlier main, or a
working tree beside it, still runs in its own."""
NATIVE_SDK = "packages/native-sdk"
VENDOR_PATCH = "scripts/native-vendor-patch.sh"
"""What makes the vendored crates compile for a browser."""
_BUILDING = threading.Lock()
"""Evaluations that start side by side on a new lockfile build its image once."""
_PYTHON_FILES = (
    "pyproject.toml",
    "uv.lock",
    *(f"{m}/pyproject.toml" for m in ("shared", "harness", "miner")),
)


def _versions(root: Path) -> dict[str, str]:
    manager = json.loads((root / "package.json").read_text())["packageManager"]
    lock = (root / "Cargo.lock").read_text()
    bindgen = re.search(r'name = "wasm-bindgen"\nversion = "([^"]+)"', lock)
    catalog = read_yaml(root / "pnpm-workspace.yaml")["catalog"]
    if bindgen is None:
        raise HarnessError(ErrorCode.VALIDATOR_CONFIG, "wasm-bindgen is missing from Cargo.lock")
    return {
        "PNPM_VERSION": manager.removeprefix("pnpm@"),
        "WASM_BINDGEN_VERSION": bindgen.group(1),
        "PLAYWRIGHT_VERSION": str(catalog["@playwright/test"]),
    }


def _context_files(root: Path) -> dict[str, Path]:
    files = {
        name: root / name
        for name in ("pnpm-lock.yaml", "pnpm-workspace.yaml", "rust-toolchain.toml", VENDOR_PATCH)
    }
    files |= {f"python/{name}": root / "subnet" / name for name in _PYTHON_FILES}
    # Native tools' manifests and lockfiles, whose crates the image vendors for offline builds.
    # With them, the owner's openware-native crate, which every native tool depends on by path.
    for manifest in sorted((*root.glob("tools/*/Cargo.toml"), root / NATIVE_SDK / "Cargo.toml")):
        for path in (manifest, manifest.with_name("Cargo.lock")):
            if path.is_file():
                files[f"native/{path.relative_to(root).as_posix()}"] = path
    files["Dockerfile"] = DOCKERFILE
    return files


def image_tag(root: Path) -> str:
    """Derived from every input of the image, so a dependency change produces a new image."""
    digest = hashlib.sha256()
    for name, path in sorted(_context_files(root).items()):
        digest.update(name.encode() + b"\0" + path.read_bytes() + b"\0")
    digest.update(json.dumps(_versions(root), sort_keys=True).encode())
    return f"{REPOSITORY}:{digest.hexdigest()[:16]}"


def prune_images(built: str) -> list[str]:
    """Removes the sandbox images beyond the newest IMAGES_KEPT, never `built`, and returns
    their tags. Docker refuses to remove one a container still uses, which leaves it for the
    next time; no failure here is worth failing the evaluation that built an image."""
    try:
        listed = docker("image", "ls", "--format", "{{.Tag}}", REPOSITORY).split()
        tags = [f"{REPOSITORY}:{tag}" for tag in listed if tag != "<none>"]
        if len(tags) <= IMAGES_KEPT:
            return []
        made = docker("image", "inspect", "--format", "{{.Created}}", *tags).split()
        newest_first = sorted(
            zip(map(datetime.fromisoformat, made), tags, strict=True), reverse=True
        )
    except (HarnessError, ValueError, TypeError):
        return []
    removed = []
    for _, tag in newest_first[IMAGES_KEPT:]:
        if tag == built:
            continue
        with suppress(HarnessError):
            docker("image", "rm", tag)
            removed.append(tag)
    return removed


def ensure_image(root: Path) -> str:
    """The sandbox image for the tree at `root`, built when Docker does not have it yet. A new
    image is the moment the oldest ones are removed (`prune_images`)."""
    tag = image_tag(root)
    with _BUILDING:
        if not image_exists(tag):
            _build(root, tag)
    return tag


def _build(root: Path, tag: str) -> None:
    with tempfile.TemporaryDirectory(prefix="openware-image-") as context:
        for name, path in _context_files(root).items():
            target = Path(context) / name
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, target)
        build_args = [
            arg
            for key, value in _versions(root).items()
            for arg in ("--build-arg", f"{key}={value}")
        ]
        docker("build", "--quiet", "--tag", tag, *build_args, context, timeout=7200)
    prune_images(tag)
