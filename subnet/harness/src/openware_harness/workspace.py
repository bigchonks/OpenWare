import shutil
from dataclasses import dataclass
from pathlib import Path

from openware_harness.git import GitError, changed_files, run_git
from openware_harness.patch import check_paths, check_text
from openware_shared.errors import ErrorCode, HarnessError

RECENT_BASES = 50


@dataclass(frozen=True, slots=True)
class Candidate:
    repo: Path
    main_commit: str
    base_commit: str
    commit: str
    diff: str
    changed: tuple[str, ...] = ()
    """The files the commit changes, as git lists them."""


def resolve_main(repo: Path, main_ref: str) -> str:
    return run_git(repo, "rev-parse", "--verify", f"{main_ref}^{{commit}}").strip()


def clone(source: Path, target: Path, commit: str) -> Path:
    """A private clone of `source` checked out at `commit`. The source repository is not changed."""
    if target.exists():
        shutil.rmtree(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    run_git(target.parent, "clone", "--quiet", "--no-checkout", str(source), target.name)
    run_git(target, "checkout", "--quiet", "--detach", commit)
    return target


def _resolve_base(repo: Path, main_commit: str, base: str) -> str:
    recent = run_git(repo, "rev-list", f"--max-count={RECENT_BASES}", main_commit).split()
    matches = [commit for commit in recent if commit.startswith(base)]
    if len(matches) != 1:
        raise HarnessError(
            ErrorCode.MINER_BASE_UNKNOWN,
            f"Base commit {base} is not one of the last {RECENT_BASES} commits on main",
        )
    return matches[0]


def build_candidate(
    source: Path, target: Path, main_commit: str, base: str, patch: str
) -> Candidate:
    """Applies the patch on its base commit, then rebases it onto main. Refuses a patch that could
    grow when applied, and file names that a later stage could read as something else."""
    check_text(patch)
    base_commit = _resolve_base(source, main_commit, base)
    repo = clone(source, target, base_commit)
    patch_file = target.parent / f"{target.name}.patch"
    patch_file.write_text(patch, encoding="utf-8", newline="\n")
    try:
        run_git(repo, "apply", "--index", "--whitespace=nowarn", str(patch_file))
    except GitError as error:
        raise HarnessError(
            ErrorCode.MINER_PATCH_INVALID, f"The patch does not apply to {base}: {error.output}"
        ) from error
    run_git(repo, "commit", "--quiet", "--allow-empty", "-m", "submission")
    if base_commit != main_commit:
        try:
            run_git(repo, "rebase", "--quiet", "--onto", main_commit, base_commit)
        except GitError as error:
            run_git(repo, "rebase", "--abort", check=False)
            raise HarnessError(
                ErrorCode.MINER_REBASE_CONFLICT, f"The patch conflicts with main: {error.output}"
            ) from error
    commit = run_git(repo, "rev-parse", "HEAD").strip()
    changed = changed_files(repo, main_commit, commit)
    check_paths(changed)
    diff = run_git(repo, "diff", "--no-renames", "--full-index", main_commit, commit)
    return Candidate(repo, main_commit, base_commit, commit, diff, tuple(changed))
