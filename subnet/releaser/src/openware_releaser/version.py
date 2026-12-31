"""A tool's version at a commit: `major.minor` from its manifest, then how many commits on the
first-parent line changed the files its build is made from."""

import json
import re
import tomllib
from collections.abc import Iterable
from pathlib import Path

from openware_harness.git import run_git
from openware_harness.local.base import commands_file

VERSION = re.compile(r"^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$")
VERSION_FILE = "version.txt"
"""Where packaging a desktop tool records the version it compiled in, in its build output."""
_MANIFESTS = ("Cargo.toml", "package.json")


def _manifest_version(repo: Path, commit: str, tool_dir: str) -> str:
    for name in _MANIFESTS:
        text = run_git(repo, "show", f"{commit}:{tool_dir}/{name}", check=False)
        if not text:
            continue
        if name == "Cargo.toml":
            return str(tomllib.loads(text).get("package", {}).get("version", ""))
        return str(json.loads(text).get("version", ""))
    return ""


def tool_version(repo: Path, commit: str, tool_dir: str, inputs: Iterable[str] = ()) -> str:
    """The version of the tool in `tool_dir` at `commit`. `inputs` are path prefixes outside the
    tool's folder that its build also reads, so a change to them is a new version too, as one to the
    description of its commands is."""
    parts = _manifest_version(repo, commit, tool_dir).split(".")
    major, minor = (int(part) if part.isdigit() else 0 for part in (*parts, "0", "0")[:2])
    paths = [f"{prefix}*" for prefix in (f"{tool_dir}/", commands_file(tool_dir), *inputs)]
    count = run_git(repo, "rev-list", "--count", "--first-parent", commit, "--", *paths).strip()
    return f"{major}.{minor}.{count}"


def packaged_version(dist: Path) -> str | None:
    """The version a desktop tool's build output says it holds, if it says one."""
    recorded = dist / VERSION_FILE
    if not recorded.is_file():
        return None
    version = recorded.read_text(encoding="utf-8").strip()
    return version if VERSION.fullmatch(version) else None
