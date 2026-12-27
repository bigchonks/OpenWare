import re
from collections.abc import Iterable
from dataclasses import dataclass, field

from openware_shared.errors import ErrorCode, HarnessError

_HUNK = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@")
_EXPANDS = re.compile(
    r"^(?:(?:copy|rename) (?:from|to|old|new) |GIT binary patch|Binary files )", re.MULTILINE
)
"""Lines that let a small patch make a large change. A line of file content starts with a space, a
plus or a minus, so none of these is content."""
SAFE_PATH = re.compile(r"[A-Za-z0-9@._/-]+")
_UNSAFE_MODES = {"120000": "a symlink", "160000": "a submodule"}


@dataclass
class FileChange:
    path: str
    old_path: str | None
    status: str
    added: list[tuple[int, str]] = field(default_factory=list)
    deleted: int = 0
    mode: str | None = None
    binary: bool = False

    @property
    def paths(self) -> list[str]:
        return [p for p in (self.old_path, self.path) if p is not None and p != "/dev/null"]


@dataclass
class Patch:
    files: list[FileChange]

    @property
    def added_lines(self) -> int:
        return sum(len(f.added) for f in self.files)

    @property
    def deleted_lines(self) -> int:
        return sum(f.deleted for f in self.files)

    @property
    def changed_lines(self) -> int:
        return self.added_lines + self.deleted_lines

    @property
    def touched_paths(self) -> list[str]:
        return sorted({p for f in self.files for p in f.paths})

    def file(self, path: str) -> FileChange | None:
        return next((f for f in self.files if f.path == path), None)

    def added_by_file(self) -> dict[str, list[tuple[int, str]]]:
        return {f.path: f.added for f in self.files if f.added}


def _strip_prefix(path: str) -> str:
    path = path.strip()
    if path.startswith('"'):
        raise HarnessError(ErrorCode.MINER_PATCH_UNSAFE, f"Quoted path {path} is not allowed")
    return path[2:] if path[:2] in ("a/", "b/") else path


def _start(line: str) -> FileChange:
    parts = line.removeprefix("diff --git ").split(" b/", 1)
    if len(parts) != 2:
        raise HarnessError(ErrorCode.MINER_PATCH_INVALID, f"Cannot read file header: {line}")
    old, new = _strip_prefix(parts[0]), parts[1].strip()
    return FileChange(path=new, old_path=old if old != new else None, status="modified")


def _header(change: FileChange, line: str) -> None:
    for prefix, status in (("new file mode ", "added"), ("deleted file mode ", "deleted")):
        if line.startswith(prefix):
            change.status = status
            change.mode = line.removeprefix(prefix).strip()
    if line.startswith(("new mode ", "old mode ")):
        change.mode = line.rsplit(maxsplit=1)[-1]
    if line.startswith("rename from "):
        change.status = "renamed"
        change.old_path = line.removeprefix("rename from ").strip()
    if line.startswith(("GIT binary patch", "Binary files ")):
        change.binary = True


def patch_lines(text: str) -> list[str]:
    """The lines of a patch as git wrote them. Only a line feed ends one: file content may hold
    any other separator, such as a form feed or a lone carriage return, and what follows it is
    still the same line of the file, never a header of the patch."""
    lines = text.split("\n")
    if lines[-1] == "":
        lines.pop()
    return lines


def parse_patch(text: str) -> Patch:
    """Reads a `git diff` patch: the files it touches and the lines it adds."""
    files: list[FileChange] = []
    current: FileChange | None = None
    next_line = 0
    in_hunk = False
    for line in patch_lines(text):
        if line.startswith("diff --git "):
            current = _start(line)
            files.append(current)
            in_hunk = False
            continue
        if current is None:
            continue
        hunk = _HUNK.match(line)
        if hunk:
            next_line, in_hunk = int(hunk.group(1)), True
        elif not in_hunk:
            _header(current, line)
        elif line.startswith("+"):
            current.added.append((next_line, line[1:].removesuffix("\r")))
            next_line += 1
        elif line.startswith("-"):
            current.deleted += 1
        elif line.startswith(" ") or line in ("", "\r"):
            next_line += 1
    if not files and text.strip():
        raise HarnessError(ErrorCode.MINER_PATCH_INVALID, "The patch has no `diff --git` headers")
    return Patch(files=files)


def check_text(text: str) -> None:
    """Rejects copies, renames and binary data before git reads the patch: git would write out what
    they stand for, gigabytes from a few hundred kilobytes, before any gate has seen it."""
    found = _EXPANDS.search(text)
    if found:
        raise HarnessError(
            ErrorCode.MINER_PATCH_UNSAFE,
            f"The patch holds a line starting {found.group(0).strip()!r}. Make it with "
            "`git diff --no-renames`, without binary files; use the fixtures in product/fixtures/.",
        )


def check_paths(paths: Iterable[str]) -> None:
    """Rejects file names with characters that a patch header, a build or a URL reads differently."""
    unsafe = [path for path in paths if not SAFE_PATH.fullmatch(path)]
    if unsafe:
        raise HarnessError(
            ErrorCode.MINER_PATCH_UNSAFE,
            f"{', '.join(map(repr, unsafe[:5]))}: a file name may hold only letters, digits, "
            "dots, hyphens, underscores and @",
        )


def check_safety(patch: Patch) -> None:
    """Rejects symlinks, submodules, executable bits and binary files, which tool code never needs."""
    for change in patch.files:
        if change.binary:
            raise HarnessError(
                ErrorCode.MINER_PATCH_UNSAFE,
                f"{change.path} is a binary change. Use the fixtures in product/fixtures/.",
            )
        if change.mode in _UNSAFE_MODES:
            raise HarnessError(
                ErrorCode.MINER_PATCH_UNSAFE, f"{change.path} is {_UNSAFE_MODES[change.mode]}"
            )
        if change.mode not in (None, "100644"):
            raise HarnessError(
                ErrorCode.MINER_PATCH_UNSAFE, f"{change.path} has mode {change.mode}; use 100644"
            )
