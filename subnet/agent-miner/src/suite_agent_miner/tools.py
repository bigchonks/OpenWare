"""The API-mode agent's tools, confined to the miner's clone. Writes go only to the tool directory."""

import fnmatch
import re
import subprocess
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path, PurePosixPath
from typing import Any

from suite_agent_miner.turns import ToolSpec
from suite_harness.local.run import command_env, run_command
from suite_shared.errors import HarnessError

RESULT_LIMIT = 20_000
READ_LINES = 2000
SEARCH_MATCHES = 200
LIST_ENTRIES = 500
COMMAND_SECONDS = 300
MAX_COMMAND_SECONDS = 1800
GIT_READ_ONLY = frozenset({"status", "diff", "log", "show"})
PNPM_REFUSED = frozenset(
    {"add", "remove", "rm", "install", "i", "update", "up", "dlx", "link", "unlink", "publish"}
)
WRITE_REFUSED = frozenset({"node_modules", "dist", ".git"})

PATH = {"type": "string", "description": "Repository path with forward slashes"}
SPECS = [
    ToolSpec(
        "read_file",
        "Read a text file with line numbers. offset is the first line (from 1), limit the count.",
        {"path": PATH, "offset": {"type": "integer"}, "limit": {"type": "integer"}},
        ("path",),
    ),
    ToolSpec(
        "write_file",
        "Write a whole file under the tool directory, creating folders as needed.",
        {"path": PATH, "content": {"type": "string"}},
        ("path", "content"),
    ),
    ToolSpec(
        "edit_file",
        "Replace exact text in a file under the tool directory. old must occur once unless "
        "replace_all is true.",
        {
            "path": PATH,
            "old": {"type": "string"},
            "new": {"type": "string"},
            "replace_all": {"type": "boolean"},
        },
        ("path", "old", "new"),
    ),
    ToolSpec(
        "list_files",
        "List the files git tracks or would track under a directory, to a depth (default 3).",
        {"path": PATH, "depth": {"type": "integer"}},
    ),
    ToolSpec(
        "search",
        "Search files for a Python regular expression. glob filters paths, such as *.tsx.",
        {"pattern": {"type": "string"}, "path": PATH, "glob": {"type": "string"}},
        ("pattern",),
    ),
    ToolSpec(
        "run_command",
        "Run pnpm, node, or git status, diff, log or show in the repository root, without a "
        "shell. argv is the program and its arguments. timeout is in seconds (default 300).",
        {"argv": {"type": "array", "items": {"type": "string"}}, "timeout": {"type": "integer"}},
        ("argv",),
    ),
    ToolSpec(
        "run_checks",
        "Run the full check the validator runs and get its summary. Changes outside the tool "
        "directory are undone first, because only the tool directory is submitted.",
        {},
    ),
    ToolSpec(
        "run_tests",
        "Run only the given test files: validation test files against the tool's headless session, "
        "or the tool's own browser tests against its build. Returns each test's result and first "
        "error. Much quicker than run_checks, which still decides.",
        {"files": {"type": "array", "items": PATH}},
        ("files",),
    ),
    ToolSpec(
        "finish",
        "End the work. summary says what changed, in one or two sentences.",
        {"summary": {"type": "string"}},
        ("summary",),
    ),
]


class ToolError(Exception):
    """A tool call that cannot run; the message goes back to the model."""


@dataclass(frozen=True, slots=True)
class ToolOutput:
    content: str
    is_error: bool = False
    finished: str | None = None


def clip(text: str, limit: int = RESULT_LIMIT) -> str:
    if len(text) <= limit:
        return text
    return f"{text[:limit]}\n[cut: {len(text) - limit} more characters]"


def _text(arguments: dict[str, Any], key: str, default: str | None = None) -> str:
    value = arguments.get(key, default)
    if not isinstance(value, str):
        raise ToolError(f"{key} must be a string")
    return value


def _number(arguments: dict[str, Any], key: str, default: int) -> int:
    value = arguments.get(key, default)
    if isinstance(value, bool) or not isinstance(value, int):
        raise ToolError(f"{key} must be an integer")
    return value


@dataclass
class RepoTools:
    repo: Path
    tool_dir: str
    checks: Callable[[], str]
    log: Path
    clock: Callable[[], float] = time.monotonic
    tests: Callable[[list[str]], str] | None = None

    def specs(self) -> list[ToolSpec]:
        return SPECS

    def call(self, name: str, arguments: dict[str, Any], deadline: float) -> ToolOutput:
        handlers: dict[str, Callable[[dict[str, Any], float], str]] = {
            "read_file": self._read,
            "write_file": self._write,
            "edit_file": self._edit,
            "list_files": self._list,
            "search": self._search,
            "run_command": self._command,
            "run_checks": lambda _a, _d: self.checks(),
            "run_tests": self._tests,
        }
        try:
            if "_invalid" in arguments:
                raise ToolError("The arguments were not valid JSON")
            if name == "finish":
                return ToolOutput("Finished.", finished=_text(arguments, "summary"))
            handler = handlers.get(name)
            if handler is None:
                raise ToolError(f"Unknown tool {name}")
            return ToolOutput(clip(handler(arguments, deadline)))
        except ToolError as error:
            return ToolOutput(str(error), is_error=True)

    def _path(self, value: str, *, writable: bool = False) -> tuple[Path, str]:
        relative = PurePosixPath(value.replace("\\", "/"))
        if not value.strip() or relative.is_absolute() or ".." in relative.parts:
            raise ToolError(f"{value}: give a path inside the repository, such as tools/x/src")
        root = self.repo.resolve()
        target = (root / relative).resolve()
        if not target.is_relative_to(root):
            raise ToolError(f"{value} is outside the repository")
        posix = target.relative_to(root).as_posix()
        parts = PurePosixPath(posix).parts
        if parts[:1] == (".git",):
            raise ToolError("The .git directory is not available")
        if target.name.startswith(".env") and target.name != ".env.example":
            raise ToolError("Environment files are not available")
        if writable and (
            not posix.startswith(f"{self.tool_dir}/") or WRITE_REFUSED.intersection(parts)
        ):
            raise ToolError(f"Only files under {self.tool_dir}/ can change (not dist or packages)")
        return target, posix

    def _read(self, arguments: dict[str, Any], _deadline: float) -> str:
        target, posix = self._path(_text(arguments, "path"))
        if not target.is_file():
            raise ToolError(f"{posix} is not a file")
        data = target.read_bytes()
        if b"\0" in data[:8192]:
            raise ToolError(f"{posix} is a binary file")
        lines = data.decode("utf-8", errors="replace").splitlines()
        offset = max(1, _number(arguments, "offset", 1))
        limit = max(1, _number(arguments, "limit", READ_LINES))
        shown = lines[offset - 1 : offset - 1 + limit]
        body = "\n".join(f"{offset + i:>6}\t{line}" for i, line in enumerate(shown))
        rest = len(lines) - (offset - 1 + len(shown))
        return body + (f"\n[{rest} more lines]" if rest > 0 else "") if shown else "(empty)"

    def _write(self, arguments: dict[str, Any], _deadline: float) -> str:
        target, posix = self._path(_text(arguments, "path"), writable=True)
        content = _text(arguments, "content")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content.encode("utf-8"))
        return f"Wrote {posix} ({len(content.splitlines())} lines)"

    def _edit(self, arguments: dict[str, Any], _deadline: float) -> str:
        target, posix = self._path(_text(arguments, "path"), writable=True)
        old, new = _text(arguments, "old"), _text(arguments, "new")
        replace_all = arguments.get("replace_all", False) is True
        if not target.is_file():
            raise ToolError(f"{posix} does not exist; use write_file")
        text = target.read_bytes().decode("utf-8")
        found = text.count(old) if old else 0
        if found == 0:
            raise ToolError(f"The old text is not in {posix}")
        if found > 1 and not replace_all:
            raise ToolError(f"The old text occurs {found} times; add context or set replace_all")
        target.write_bytes(text.replace(old, new).encode("utf-8"))
        return f"Replaced {found if replace_all else 1} occurrence(s) in {posix}"

    def _files(self, directory: str) -> list[str]:
        output = subprocess.run(
            ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", directory],
            cwd=self.repo, capture_output=True, check=False,
        ).stdout.decode("utf-8", errors="replace")  # fmt: skip
        return sorted(p for p in output.split("\0") if p and (self.repo / p).is_file())

    def _list(self, arguments: dict[str, Any], _deadline: float) -> str:
        _target, posix = self._path(_text(arguments, "path", "."))
        depth = max(1, _number(arguments, "depth", 3))
        prefix = "" if posix == "." else f"{posix}/"
        entries: dict[str, None] = {}
        for path in self._files(posix):
            parts = path.removeprefix(prefix).split("/")
            shown = "/".join(parts[:depth]) + ("/" if len(parts) > depth else "")
            entries[prefix + shown] = None
        listed = list(entries)
        more = f"\n[{len(listed) - LIST_ENTRIES} more]" if len(listed) > LIST_ENTRIES else ""
        return "\n".join(listed[:LIST_ENTRIES]) + more if listed else "(no files)"

    def _search(self, arguments: dict[str, Any], _deadline: float) -> str:
        try:
            pattern = re.compile(_text(arguments, "pattern"))
        except re.error as error:
            raise ToolError(f"Invalid pattern: {error}") from error
        _target, posix = self._path(_text(arguments, "path", "."))
        glob = _text(arguments, "glob", "*")
        found: list[str] = []
        for path in self._files(posix):
            if not fnmatch.fnmatch(path, glob) and not fnmatch.fnmatch(path.split("/")[-1], glob):
                continue
            data = (self.repo / path).read_bytes()
            if len(data) > 1_000_000 or b"\0" in data[:8192]:
                continue
            for number, line in enumerate(data.decode("utf-8", "replace").splitlines(), 1):
                if pattern.search(line):
                    found.append(f"{path}:{number}: {line.strip()[:300]}")
                    if len(found) >= SEARCH_MATCHES:
                        return "\n".join(found) + f"\n[stopped at {SEARCH_MATCHES} matches]"
        return "\n".join(found) or "No matches"

    def _tests(self, arguments: dict[str, Any], _deadline: float) -> str:
        files = arguments.get("files")
        if not isinstance(files, list) or not files or not all(isinstance(f, str) for f in files):
            raise ToolError("files must be a non-empty list of test file paths")
        if self.tests is None:
            raise ToolError("run_tests is not available here; use run_checks")
        try:
            return self.tests(files)
        except HarnessError as error:
            raise ToolError(error.message) from error

    def _command(self, arguments: dict[str, Any], deadline: float) -> str:
        argv = arguments.get("argv")
        if not isinstance(argv, list) or not argv or not all(isinstance(a, str) for a in argv):
            raise ToolError("argv must be a non-empty list of strings")
        program, verb = argv[0], argv[1] if len(argv) > 1 else ""
        if program == "git" and verb not in GIT_READ_ONLY:
            raise ToolError(f"Only git {', '.join(sorted(GIT_READ_ONLY))} can run")
        if program == "pnpm" and verb in PNPM_REFUSED:
            raise ToolError("Dependencies are fixed; pnpm cannot change them")
        if program not in ("pnpm", "node", "git"):
            raise ToolError("Only pnpm, node and read-only git commands can run")
        remaining = deadline - self.clock()
        if remaining < 5:
            raise ToolError("No time is left; finish now")
        limit = min(_number(arguments, "timeout", COMMAND_SECONDS), MAX_COMMAND_SECONDS, remaining)
        try:
            result = run_command(argv, self.repo, command_env(), max(1, limit), self.log)
        except HarnessError as error:
            raise ToolError(error.message) from error
        state = "timed out" if result.timed_out else f"exit code {result.exit_code}"
        return f"{state}\n{result.output}"
