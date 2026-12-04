"""The development sim's bare repository: staging, production and one ref per miner and project."""

import io
import os
import re
import shutil
import subprocess
import sys
import tarfile
import threading
from dataclasses import dataclass
from pathlib import Path

from openware_harness.git import GitError, run_git

MINER_REF = re.compile(r"^refs/heads/miners/([a-z0-9][a-z0-9_-]{0,39})/([a-z][a-z0-9-]{0,39})$")
DIRECT_REF = re.compile(r"^refs/heads/direct/([a-z0-9][a-z0-9_-]{0,39})/([a-z][a-z0-9-]{0,39})$")
"""Where a miner the owner marked as direct pushes a change that merges without a round."""
DIRECT_REFS = "refs/heads/direct"
MAX_PUSH_KB = 64 * 1024
"""The most a git request may send to a sim's repository. The server holds a request in memory
before git reads it, so this guards the server; it is far more than a change to a tool's source."""
HOOK = """#!{python}
from openware_devsim.githook import main

raise SystemExit(main())
"""


@dataclass(frozen=True, slots=True)
class MinerRef:
    miner: str
    project: str
    commit: str


def create(repo: Path, work: Path, max_input_kb: int) -> str:
    """A bare repository with staging and production at the work tree's single commit."""
    repo.parent.mkdir(parents=True, exist_ok=True)
    run_git(repo.parent, "init", "--quiet", "--bare", "--initial-branch=staging", repo.name)
    commit = run_git(work, "rev-parse", "HEAD").strip()
    run_git(
        work,
        "push",
        "--quiet",
        str(repo),
        f"{commit}:refs/heads/staging",
        f"{commit}:refs/heads/production",
    )
    configure(repo, max_input_kb)
    install_hook(repo)
    return commit


def configure(repo: Path, max_input_kb: int) -> None:
    settings = [
        ("http.receivepack", "true"),
        ("receive.fsckObjects", "true"),
        ("receive.denyNonFastForwards", "false"),
        ("receive.maxInputSize", str(max_input_kb * 1024)),
        ("uploadpack.allowFilter", "true"),
    ]
    for key, value in settings:
        run_git(repo, "config", key, value)
    run_git(repo, "config", "--unset-all", "uploadpack.hideRefs", check=False)
    for hidden in ("refs/heads/miners", DIRECT_REFS, "refs/devsim"):
        run_git(repo, "config", "--add", "uploadpack.hideRefs", hidden)


def install_hook(repo: Path) -> None:
    hook = repo / "hooks/pre-receive"
    hook.parent.mkdir(exist_ok=True)
    hook.write_text(HOOK.format(python=sys.executable))
    hook.chmod(0o755)


def head(repo: Path, branch: str) -> str:
    return run_git(repo, "rev-parse", f"refs/heads/{branch}").strip()


def miner_refs(repo: Path) -> list[MinerRef]:
    output = run_git(
        repo, "for-each-ref", "--format=%(refname) %(objectname)", "refs/heads/miners/"
    )
    found = []
    for line in output.splitlines():
        name, commit = line.split()
        match = MINER_REF.match(name)
        if match:
            found.append(MinerRef(match[1], match[2], commit))
    return found


def direct_refs(repo: Path, miner: str | None = None) -> list[MinerRef]:
    """The commits miners pushed for a direct merge, one per miner and project."""
    output = run_git(repo, "for-each-ref", "--format=%(refname) %(objectname)", f"{DIRECT_REFS}/")
    found = []
    for line in output.splitlines():
        name, commit = line.split()
        match = DIRECT_REF.match(name)
        if match and miner in (None, match[1]):
            found.append(MinerRef(match[1], match[2], commit))
    return found


def frozen_refs(repo: Path, round_id: int) -> list[MinerRef]:
    """The refs a round's close moved to refs/devsim/rounds/<id>/."""
    prefix = f"refs/devsim/rounds/{round_id}/"
    output = run_git(repo, "for-each-ref", "--format=%(refname) %(objectname)", prefix)
    found = []
    for line in output.splitlines():
        name, commit = line.split()
        match = MINER_REF.match(f"refs/heads/miners/{name.removeprefix(prefix)}")
        if match:
            found.append(MinerRef(match[1], match[2], commit))
    return found


def freeze(repo: Path, round_id: int, project: str | None = None) -> list[MinerRef]:
    """Moves the project's miner refs, or every miner ref, to refs/devsim/rounds/<id>/ in one
    transaction, so the round's submissions are fixed and its next round starts with none. The
    round's id is unique across the sim; its number counts within its project.

    Returns the round's frozen refs as the repository now holds them, so a close that was cut
    short after this step finds the same refs when it runs again."""
    refs = [ref for ref in miner_refs(repo) if project is None or ref.project == project]
    if refs:
        lines = []
        for ref in refs:
            lines.append(
                f"create refs/devsim/rounds/{round_id}/{ref.miner}/{ref.project} {ref.commit}\n"
            )
            lines.append(f"delete refs/heads/miners/{ref.miner}/{ref.project} {ref.commit}\n")
        run_git(repo, "update-ref", "--stdin", stdin="start\n" + "".join(lines) + "commit\n")
    return [ref for ref in frozen_refs(repo, round_id) if project is None or ref.project == project]


def is_ancestor(repo: Path, commit: str, of: str) -> bool:
    """Whether `commit` is `of` or in its history. False too for a commit the repository lacks."""
    try:
        run_git(repo, "merge-base", "--is-ancestor", commit, of)
    except GitError:
        return False
    return True


def ahead(repo: Path, base: str, commit: str) -> int:
    """How many commits `commit` has that `base` lacks."""
    return int(run_git(repo, "rev-list", "--count", f"{base}..{commit}").strip())


def drop_ref(repo: Path, ref: str, commit: str) -> None:
    """Deletes `ref` if it still holds `commit`; a ref that moved on is left."""
    run_git(repo, "update-ref", "-d", ref, commit, check=False)


def tree_of(repo: Path, commit: str) -> str:
    return run_git(repo, "rev-parse", f"{commit}^{{tree}}").strip()


def merge_base(repo: Path, a: str, b: str) -> str | None:
    found = run_git(repo, "merge-base", a, b, check=False).strip()
    return found or None


def diff(repo: Path, start: str, end: str) -> str:
    return run_git(repo, "diff", "--full-index", "--no-renames", start, end)


def author(repo: Path, commit: str) -> str:
    return run_git(repo, "log", "-1", "--format=%an <%ae>", commit).strip()


def subject(repo: Path, commit: str) -> str:
    return run_git(repo, "log", "-1", "--format=%s", commit).strip()


def move_ref(repo: Path, ref: str, new: str, old: str) -> None:
    run_git(repo, "update-ref", ref, new, old)


def config_tree(repo: Path, commit: str, target: Path) -> Path:
    """The owner's product files and schemas at `commit`, unpacked once into `target`."""
    marker = target / ".complete"
    if marker.is_file():
        return target
    archive = subprocess.run(
        ["git", "archive", "--format=tar", commit, "product", "schemas"],
        cwd=repo, capture_output=True, check=True,
    ).stdout  # fmt: skip
    # Unpacked aside and moved into place, as the round clock and the worker can ask at once.
    scratch = target.with_name(f".{target.name}.{os.getpid()}.{threading.get_ident()}")
    shutil.rmtree(scratch, ignore_errors=True)
    scratch.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
        tar.extractall(scratch, filter="data")
    (scratch / ".complete").write_text(commit)
    if target.is_dir() and not marker.is_file():
        shutil.rmtree(target, ignore_errors=True)
    try:
        scratch.rename(target)
    except OSError:
        shutil.rmtree(scratch, ignore_errors=True)
    return target


def history(repo: Path, head: str, back_to: str | None, limit: int = 200) -> list[str]:
    """`head` and the commits before it on its first-parent line, newest first, down to and with
    `back_to`. Just `head` when `back_to` is not before it."""
    if back_to is None or back_to == head:
        return [head]
    if merge_base(repo, back_to, head) != back_to:
        return [head]
    found = run_git(
        repo, "rev-list", "--first-parent", f"--max-count={limit}", f"{back_to}..{head}"
    ).split()
    return [*found, back_to]


def changed_paths(repo: Path, old: str, new: str) -> list[str]:
    output = run_git(repo, "diff", "--name-only", "--no-renames", old, new)
    return [line for line in output.splitlines() if line]
