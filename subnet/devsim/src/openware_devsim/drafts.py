"""Spec drafts: the owner writes a feature request or a bug in their own words, a Claude Code session
turns it into spec entries, commands, controls and validation tests, still as a draft, and the
owner pushes it live from the owner page.

A draft lives in the owner's working tree under product/drafts/<project>/<id>/, which owner updates
never copy to staging, so miners never see it. The session works in a scratch copy of the owner's
files in the sim's cache, never in the working tree and never with miners' code. Pushing a draft
live merges its files into the working tree, each file three-way against the copy the draft started
from, so drafts and other edits made since are kept, and then the owner update applies it.
"""

import hashlib
import json
import logging
import os
import queue
import re
import secrets
import shutil
import subprocess
import threading
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from openware_harness.local.run import command_env, run_command
from openware_harness.local.validation import coverage_problems, list_titles
from openware_shared.errors import HarnessError
from openware_shared.projects import load_projects
from openware_shared.spec import load_spec

log = logging.getLogger("openware_devsim.drafts")

DRAFTS = "product/drafts"
OWNED = (
    "product/spec/",
    "tests/validation/",
    "packages/tool-sdk/src/headless/",
    "product/fixtures/",
)
"""Where a draft's changes may go. Anything else the session changes is left out."""
COPIED = (
    "product", "schemas", "tests", "packages", "docs", "tsconfig.base.json", "package.json",
    "biome.json", "llms.txt", ".gitignore",
)  # fmt: skip
"""What the session's copy holds: the owner's files, without any tool's code."""
LEFT_OUT = {"node_modules", "test-results", "drafts", ".turbo", "dist"}
SESSION_SECONDS = 3600
KINDS = ("feature", "bug")
TOOLS = (
    "Read,Edit,Write,Glob,Grep,Bash(node:*),Bash(node_modules/.bin/biome:*),Bash(ls:*),Bash(cat:*),"
    "Bash(head:*),Bash(grep:*)"
)
"""What a session may use besides its coverage check. This keeps a session to its task; it is no
sandbox, since node runs any script."""
SAVING = "The draft's checks are still running"


def check_command(source: Path, data: Path, project: str) -> str:
    """The coverage check a session runs on its copy, with the sim's code from the owner's
    working tree. It names a data folder of the draft's own, so it reads and writes nothing of
    the running sim's."""
    return (
        f"uv run --project {source / 'subnet'} openware-devsim --data {data} --source . "
        f"acceptance check --project {project}"
    )


def allowed_tools(check: str) -> str:
    """The session's tools. The coverage check is allowed as it is written and with nothing after
    it: any other sim command would work on the running sim's data."""
    return f"{TOOLS},Bash({check})"


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


@dataclass
class Draft:
    id: str
    project: str
    kind: str
    title: str
    request: str
    status: str = "written"
    """written, building, built, failed or live."""
    created_at: str = field(default_factory=now)
    updated_at: str = field(default_factory=now)
    notes: list[str] = field(default_factory=list)
    """Revision notes the owner sent to the session, oldest first."""
    session_id: str | None = None
    message: str = ""
    """The session's last words, or why the draft failed or could not go live."""
    problems: list[str] = field(default_factory=list)
    """What the sim's own checks found wrong with the draft's files."""
    changed: list[str] = field(default_factory=list)
    """The repository paths the draft adds or changes."""
    ignored: list[str] = field(default_factory=list)
    """Paths the session changed outside where a draft may change anything."""


class Drafts:
    def __init__(self, source: Path, cache: Path, command: tuple[str, ...] = ("claude",)) -> None:
        self.source = source
        self.cache = cache / "drafts"
        self.command = command
        self.jobs: queue.Queue[tuple[str, str | None, str]] = queue.Queue()
        self.lock = threading.RLock()
        """Held for each change of a draft, and by a request from reading a draft to changing
        it, so that no change is made on a copy another one has replaced."""
        self.saving: set[str] = set()
        """The drafts whose saved file is being checked, which takes minutes and holds no lock:
        until it is done nothing else changes the draft. Read and changed under `lock`."""
        self.checking = threading.Lock()
        """Held while a draft's checks run: an owner's save and the session thread can both ask
        for them, and they share the draft's logs and the machine's CPUs."""
        self.thread = threading.Thread(target=self._loop, name="devsim-drafts", daemon=True)

    def start(self) -> None:
        for draft in self.all():
            if draft.status == "building":
                draft.status, draft.message = "failed", "The sim restarted while it was building"
                self._save(draft)
        self.thread.start()

    # Storage

    def folder(self, draft: Draft) -> Path:
        return self.source / DRAFTS / draft.project / draft.id

    def all(self, project: str | None = None) -> list[Draft]:
        found = []
        for path in sorted((self.source / DRAFTS).glob("*/*/draft.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            if project is None or data["project"] == project:
                found.append(Draft(**data))
        return sorted(found, key=lambda d: d.created_at, reverse=True)

    def get(self, draft_id: str) -> Draft | None:
        if not re.fullmatch(r"[a-z0-9-]{1,80}", draft_id):
            return None
        return next((d for d in self.all() if d.id == draft_id), None)

    def _save(self, draft: Draft) -> None:
        with self.lock:
            draft.updated_at = now()
            folder = self.folder(draft)
            folder.mkdir(parents=True, exist_ok=True)
            # Moved into place whole: pages read drafts while a session saves them.
            scratch = folder / ".draft.json.new"
            scratch.write_text(json.dumps(asdict(draft), indent=1) + "\n")
            scratch.replace(folder / "draft.json")

    def create(self, project: str, kind: str, title: str, request: str) -> Draft:
        if kind not in KINDS:
            raise ValueError(f"A draft is a feature or a bug, not {kind}")
        slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")[:40] or "draft"
        draft = Draft(
            f"{slug}-{secrets.token_hex(3)}", project, kind, title.strip(), request.strip()
        )
        self._save(draft)
        return draft

    def _free(self, draft: Draft) -> None:
        """Refuses a change to a draft whose saved file is being checked. Called under `lock`."""
        if draft.id in self.saving:
            raise ValueError(SAVING)

    def edit(self, draft: Draft, title: str, request: str) -> None:
        with self.lock:
            self._free(draft)
            draft.title, draft.request = title.strip(), request.strip()
            self._save(draft)

    def delete(self, draft: Draft) -> None:
        with self.lock:
            self._free(draft)
            if draft.status == "building":
                raise ValueError("The draft is being built")
            shutil.rmtree(self.folder(draft), ignore_errors=True)
            shutil.rmtree(self.cache / draft.id, ignore_errors=True)

    def files(self, draft: Draft) -> dict[str, tuple[str | None, str | None]]:
        """Each changed path's text before and in the draft; None for a file that is not text."""
        folder = self.folder(draft)
        found = {}
        for path in draft.changed:
            before, after = folder / "base" / path, folder / "files" / path
            found[path] = (_text(before) if before.is_file() else "", _text(after))
        return found

    def save_file(self, draft: Draft, path: str, text: str) -> None:
        """The owner's own edit of one of the draft's files. Its checks run beside other
        requests, so the draft is read again here, and once more for what they found."""
        with self.lock:
            current = self.get(draft.id)
            if (
                current is None
                or path not in current.changed
                or current.status in ("building", "live")
            ):
                raise ValueError(f"{path} is not one of the draft's files")
            self._free(current)
            self.saving.add(current.id)
        try:
            target = self.folder(current) / "files" / path
            target.write_text(text.replace("\r\n", "\n"), encoding="utf-8")
            work = self.cache / current.id / "work" / path
            if work.parent.is_dir():
                work.write_text(text.replace("\r\n", "\n"), encoding="utf-8")
            problems = self._checks(current, self.cache / current.id / "work")
            with self.lock:
                checked = self.get(current.id)
                if checked is not None and checked.status == current.status:
                    checked.problems = problems
                    self._save(checked)
        finally:
            with self.lock:
                self.saving.discard(current.id)

    # Building

    def build(self, draft: Draft, notes: str | None = None) -> None:
        with self.lock:
            self._free(draft)
            if draft.status in ("building", "live"):
                raise ValueError(f"The draft is {draft.status}")
            if notes is not None and not notes.strip():
                raise ValueError("Write what the session should change")
            draft.status, draft.message = "building", ""
            if notes is not None:
                draft.notes.append(notes.strip())
            self._save(draft)
            self.jobs.put((draft.id, notes, "build"))

    def check(self, draft: Draft) -> None:
        """Runs the sim's own checks of the draft again, without a session."""
        with self.lock:
            self._free(draft)
            if draft.status in ("building", "live", "written"):
                raise ValueError(f"The draft is {draft.status}")
            previous, draft.status = draft.status, "building"
            self._save(draft)
            self.jobs.put((draft.id, previous, "check"))

    def _loop(self) -> None:
        while True:
            draft_id, notes, kind = self.jobs.get()
            draft = self.get(draft_id)
            if draft is None:
                continue
            try:
                if kind == "check":
                    draft.problems = self._checks(draft, self.cache / draft.id / "work")
                    draft.status = "built" if self._session_ok(draft) else (notes or "failed")
                    self._save(draft)
                else:
                    self._build(draft, notes)
            except Exception as error:
                log.exception("Building draft %s failed", draft_id)
                draft.status, draft.message = "failed", f"{type(error).__name__}: {error}"[:4000]
                self._save(draft)

    def _session_ok(self, draft: Draft) -> bool:
        """Whether the draft's last session finished without an error."""
        events = read_events(self.session_log(draft))
        result = next((e for e in reversed(events) if e.get("type") == "result"), None)
        return result is not None and not result.get("is_error")

    def session_log(self, draft: Draft) -> Path:
        return self.cache / draft.id / "session.jsonl"

    def _workspace(self, draft: Draft) -> Path:
        """The session's copy of the owner's files, with the draft's files laid over it."""
        root = self.cache / draft.id
        work = root / "work"
        if work.is_dir():
            return work
        shutil.rmtree(root / "base", ignore_errors=True)
        work.mkdir(parents=True)
        for name in COPIED:
            source = self.source / name
            if source.is_dir():
                shutil.copytree(
                    source, work / name, symlinks=True,
                    ignore=lambda _d, names: [n for n in names if n in LEFT_OUT],
                )  # fmt: skip
            elif source.is_file():
                shutil.copy2(source, work / name)
        for linked in ("node_modules", "tests/node_modules", *(
            f"packages/{p.name}/node_modules" for p in (self.source / "packages").iterdir()
            if (p / "node_modules").is_dir()
        )):  # fmt: skip
            (work / linked).symlink_to(self.source / linked, target_is_directory=True)
        (root / "hashes.json").write_text(json.dumps(_hashes(work)))
        shutil.copytree(work, root / "base", symlinks=True, ignore=_only_owned(work))
        folder = self.folder(draft) / "files"
        for path in draft.changed:
            if (folder / path).is_file():
                (work / path).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(folder / path, work / path)
        return work

    def _build(self, draft: Draft, notes: str | None) -> None:
        work = self._workspace(draft)
        check = check_command(self.source, self.cache / draft.id / "sim", draft.project)
        prompt = (
            notes_prompt(notes)
            if notes is not None and draft.session_id
            else build_prompt(draft, self.source, check)
        )
        argv = [
            *self.command, "-p", prompt, "--output-format", "stream-json", "--verbose",
            "--permission-mode", "acceptEdits", "--allowedTools", allowed_tools(check),
            "--disallowedTools", "WebFetch,WebSearch,Agent",
        ]  # fmt: skip
        if notes is not None and draft.session_id:
            argv += ["--resume", draft.session_id]
        logfile = self.session_log(draft)
        logfile.parent.mkdir(parents=True, exist_ok=True)
        with logfile.open("a", encoding="utf-8") as out:
            out.write(
                json.dumps({"type": "owner", "text": notes or draft.request, "at": now()}) + "\n"
            )
        # In a process group of its own, so a session over its time ends with everything it
        # started, and a stop of the sim ends it too.
        ran = run_command(argv, work, command_env(), SESSION_SECONDS, logfile)
        events = read_events(logfile)
        result = next((e for e in reversed(events) if e.get("type") == "result"), None)
        draft.session_id = next(
            (e["session_id"] for e in reversed(events) if e.get("session_id")), draft.session_id
        )
        self._collect(draft, work)
        draft.problems = self._checks(draft, work)
        if ran.timed_out:
            draft.status = "failed"
            draft.message = f"The session was stopped after {SESSION_SECONDS // 60} minutes"
        elif result is None or result.get("is_error") or not ran.ok:
            draft.status = "failed"
            draft.message = str(
                (result or {}).get("result") or f"Claude Code exited with {ran.exit_code}"
            )[:6000]
        else:
            draft.status, draft.message = "built", str(result.get("result", ""))[:6000]
        self._save(draft)

    def _collect(self, draft: Draft, work: Path) -> None:
        """Copies what the session added or changed where a draft may change things into the
        draft's folder, with the file as it was before beside it."""
        root = self.cache / draft.id
        before: dict[str, str] = json.loads((root / "hashes.json").read_text())
        after = _hashes(work)
        changed = sorted(p for p, h in after.items() if before.get(p) != h)
        draft.changed = [p for p in changed if p.startswith(OWNED)]
        draft.ignored = [p for p in changed if not p.startswith(OWNED)]
        folder = self.folder(draft)
        shutil.rmtree(folder / "files", ignore_errors=True)
        shutil.rmtree(folder / "base", ignore_errors=True)
        for path in draft.changed:
            (folder / "files" / path).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(work / path, folder / "files" / path)
            if (root / "base" / path).is_file():
                (folder / "base" / path).parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(root / "base" / path, folder / "base" / path)

    def _checks(self, draft: Draft, work: Path) -> list[str]:
        """The sim's own checks of the draft in its copy: every spec it touches loads, every
        criterion and bug has exactly one validation test, and the tests typecheck and lint."""
        if not work.is_dir():
            return ["The session's copy is gone; build the draft again"]
        try:
            with self.checking:
                return self._check_copy(draft, work)
        except (HarnessError, OSError, ValueError) as error:
            message = error.message if isinstance(error, HarnessError) else str(error)
            return [f"The checks could not run: {message[:2000]}"]

    def _check_copy(self, draft: Draft, work: Path) -> list[str]:
        if not (work / ".gitignore").exists() and (self.source / ".gitignore").is_file():
            shutil.copy2(self.source / ".gitignore", work / ".gitignore")
        problems: list[str] = []
        known = load_projects(work)
        touched = {
            name
            for name, project in known.items()
            for path in draft.changed
            if path == f"product/spec/{name}.yaml"
            or path.startswith(tuple(f"{d}/" for d in project.validation))
        } | {draft.project}
        for name in sorted(touched):
            if not (work / "product/spec" / f"{name}.yaml").is_file():
                continue
            try:
                spec = load_spec(work, name)
                titles = list_titles(work, known[name], self.cache / draft.id / "list" / name)
            except HarnessError as error:
                problems.append(f"{name}: {error.message[:2000]}")
                continue
            problems += [
                f"{name}: {p}" for p in coverage_problems(spec.items(), titles, spec.commands())
            ]
        typecheck = run_command(
            ("node", "node_modules/typescript/bin/tsc", "--noEmit", "-p", "tests"), work,
            command_env(), 600, self.cache / draft.id / "typecheck.log",
        )  # fmt: skip
        if not typecheck.ok:
            problems.append(f"The tests do not typecheck:\n{typecheck.output[-3000:]}")
        scripts = [p for p in draft.changed if p.endswith(".ts")]
        if scripts:
            lint = run_command(
                (str(work / "node_modules/.bin/biome"), "check", "--vcs-enabled=false", *scripts),
                work, command_env(), 300,
                self.cache / draft.id / "lint.log",
            )  # fmt: skip
            if not lint.ok:
                problems.append(f"Lint:\n{lint.output[-3000:]}")
        return problems

    # Going live

    def push(self, draft: Draft) -> list[str]:
        """Merges the draft's files into the working tree. Returns what stopped it, if anything:
        then nothing is written."""
        with self.lock:
            if draft.id in self.saving:
                return [SAVING]
            if draft.status != "built":
                return [f"Only a built draft can go live; this one is {draft.status}"]
            if draft.problems:
                return ["Fix the draft's problems first", *draft.problems]
            return self._merge(draft)

    def _merge(self, draft: Draft) -> list[str]:
        folder = self.folder(draft)
        merged: dict[str, bytes] = {}
        problems: list[str] = []
        for path in draft.changed:
            current, ours = self.source / path, folder / "files" / path
            base = folder / "base" / path
            if not current.is_file():
                merged[path] = ours.read_bytes()
            elif not base.is_file():
                if current.read_bytes() != ours.read_bytes():
                    problems.append(f"{path} was added in the working tree since the draft started")
            elif current.read_bytes() == base.read_bytes():
                merged[path] = ours.read_bytes()
            else:
                result = subprocess.run(
                    ["git", "merge-file", "-p", str(current), str(base), str(ours)],
                    capture_output=True, check=False,
                )  # fmt: skip
                if result.returncode != 0:
                    problems.append(
                        f"{path} changed in the working tree in the same place as the draft; "
                        "build the draft again"
                    )
                else:
                    merged[path] = result.stdout
        if problems:
            return problems
        for path, content in merged.items():
            (self.source / path).parent.mkdir(parents=True, exist_ok=True)
            (self.source / path).write_bytes(content)
        draft.status, draft.message = "live", f"Went live at {now()}"
        self._save(draft)
        shutil.rmtree(self.cache / draft.id, ignore_errors=True)
        return []


def _text(path: Path) -> str | None:
    try:
        return path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        return None


def _hashes(work: Path) -> dict[str, str]:
    found = {}
    for directory, folders, names in os.walk(work):
        folders[:] = [f for f in folders if f not in LEFT_OUT]
        for name in names:
            path = Path(directory) / name
            if not path.is_symlink() and path.is_file():
                found[path.relative_to(work).as_posix()] = digest(path)
    return found


def _only_owned(work: Path) -> Any:
    """A copytree filter that keeps only the places a draft may change."""

    def ignore(directory: str, names: list[str]) -> list[str]:
        relative = Path(directory).relative_to(work).as_posix()
        relative = "" if relative == "." else f"{relative}/"
        kept = []
        for name in names:
            path = f"{relative}{name}"
            if name in LEFT_OUT or (work / path).is_symlink():
                continue
            if path.startswith(OWNED) or any(owned.startswith(f"{path}/") for owned in OWNED):
                kept.append(name)
        return [n for n in names if n not in kept]

    return ignore


def read_events(path: Path) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    if not path.is_file():
        return events
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            events.append(json.loads(line))
        except ValueError:
            events.append({"type": "text", "text": line})
    return events


def build_prompt(draft: Draft, source: Path, check: str) -> str:
    """The session's first prompt. `check` is the coverage check it may run, as `check_command`
    writes it."""
    known = load_projects(source)
    project = known[draft.project]
    shared = sorted(
        name
        for name, other in known.items()
        if name != draft.project and set(other.validation) & set(project.validation)
    )
    sibling = (
        f" {', '.join(shared)} shares validation tests with it in "
        f"{', '.join(sorted(set(project.validation) & set(known[shared[0]].validation)))}: give "
        f"the same entries to product/spec/{shared[0]}.yaml too, with the controls of its own "
        "interface, unless the request is only about one of them."
        if shared
        else ""
    )
    return f"""You are turning the owner's {draft.kind} request for the {draft.project} project into a
finished spec entry with validation tests. This folder is a copy of the owner's files; edit it in
place. Do not write any tool code: miners build the tools.

The owner's request, in their words:
---
{draft.title}

{draft.request}
---

Read first: docs/validation.md (how validation tests and the headless contract work, and the
conventions for commands, state and controls), product/spec/{draft.project}.yaml,
schemas/spec.schema.json, packages/tool-sdk/src/headless/ and the tests in
{", ".join(f"{d}/" for d in project.validation)}, including support.ts. Follow how the existing
entries and tests are written.

Make:
1. In product/spec/{draft.project}.yaml, a {"new feature with its criteria (given, when, then), its commands and its controls" if draft.kind == "feature" else "new bug under bugs: with its id, feature, severity, summary, given, when and then, and any command it needs"}. If the request fits an existing feature better, add criteria to that feature instead. Ids follow the existing pattern. Plain language, no em dashes.{sibling}
   Write each setting of a dialog as an argument with its default and its range or options, and
   give a feature with settings a <feature>.settings criterion with its line in settings.test.ts,
   as docs/validation.md describes under Settings.
2. Any state fields or result types the tests need, in packages/tool-sdk/src/headless/, as the
   existing features add theirs.
3. One validation test per new criterion or bug, titled with its id only, in the project's
   validation folder, in a file named after the feature. Any new input file goes in
   product/fixtures/<project>/ and is described in the spec's header comment.

Then check your work and fix whatever fails:
- node node_modules/typescript/bin/tsc --noEmit -p tests
- node_modules/.bin/biome check --write <the test files you wrote>
- {check}

Run the last command exactly as it is written, with nothing added to it: no other form of it is
allowed. Finish with two or three sentences on what you added and anything the owner should decide."""


def notes_prompt(notes: str | None) -> str:
    return f"""The owner reviewed the draft and asks for these changes:
---
{notes}
---
Make them in this folder, run the same three checks again and fix whatever fails. Finish with two
or three sentences on what changed."""
