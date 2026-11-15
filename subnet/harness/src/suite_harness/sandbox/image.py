import hashlib
import json
import re
import shutil
import tempfile
from pathlib import Path

from suite_harness.sandbox.docker import docker, image_exists
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.repo import read_yaml

DOCKERFILE = Path(__file__).with_name("Dockerfile")
NATIVE_SDK = "packages/native-sdk"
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
        for name in ("pnpm-lock.yaml", "pnpm-workspace.yaml", "rust-toolchain.toml")
    }
    files |= {f"python/{name}": root / "subnet" / name for name in _PYTHON_FILES}
    # Native tools' manifests and lockfiles, whose crates the image vendors for offline builds.
    # With them, the owner's suite-native crate, which every native tool depends on by path.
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
    return f"suite-harness:{digest.hexdigest()[:16]}"


def ensure_image(root: Path) -> str:
    tag = image_tag(root)
    if image_exists(tag):
        return tag
    with tempfile.TemporaryDirectory(prefix="suite-image-") as context:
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
    return tag
