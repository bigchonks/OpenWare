"""Looking at a tool as it stands in the working tree: builds it, opens it with files a person
would open, runs commands through it, and saves pictures of its window for the agent to look at.

A builder that never sees its work cannot tell that a label wraps, that a toolbar runs off the
window or that the window stops answering after Play. Nothing here decides anything: it is the
agent's own look at what it built, before it pushes."""

import hashlib
import json
import shutil
import sys
import tomllib
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from openware_agent_miner.checking import WorkTree
from openware_agent_miner.config import Config
from openware_agent_miner.samples import samples
from openware_harness.gates.build import native_app
from openware_harness.local.run import command_env, run_command
from openware_harness.local.serve import served
from openware_shared.projects import Project, load_project
from openware_shared.scoring import load_scoring
from openware_shared.spec import load_spec

DEFAULT_AFTER = (1.0, 4.0)
"""When pictures are taken unless the agent says otherwise: one soon after the commands, one a few
seconds later, so that two pictures show whether the window is moving on."""
NATIVE_SESSION = "tests/harness/native-session.sh"
LOOK_SPEC = "tests/harness/look.ts"
SESSION_TOOLS = ("Xvfb", "openbox", "import")
"""What a look at a native tool needs on Linux: a virtual display, a window manager and
ImageMagick's import, which takes the picture."""


@dataclass(frozen=True, slots=True)
class Request:
    project: str
    files: tuple[str, ...]
    run: tuple[tuple[str, dict[str, Any]], ...]
    after: tuple[float, ...]


@dataclass(frozen=True, slots=True)
class Seen:
    """What a look gave: the pictures taken, the commands that ran, and what went wrong."""

    shots: list[tuple[float, Path]]
    ran: list[str]
    problems: list[str]
    phone: Path | None = None
    """The picture of a browser tool on a phone."""


def parse_run(texts: list[str]) -> tuple[tuple[str, dict[str, Any]], ...]:
    """Each `command` or `command={"arg": value}` as a command of the tool's session and its
    arguments."""
    steps = []
    for text in texts:
        command, _, args = text.partition("=")
        try:
            parsed = json.loads(args) if args else {}
        except ValueError as error:
            raise ValueError(f"The arguments of {command} are not JSON: {error}") from error
        if not isinstance(parsed, dict):
            raise ValueError(f"The arguments of {command} are not a JSON object")
        steps.append((command, parsed))
    return tuple(steps)


def _files(config: Config, repo: Path, project: Project, names: tuple[str, ...]) -> list[Path]:
    """The files to open: each as a path, a file of the project's fixtures or one of its realistic
    samples; with none named, the first sample, or else nothing."""
    known = samples(config.cache, project.id)
    if not names:
        return known[:1]
    fixtures = repo / "product/fixtures" / project.id
    found = []
    for name in names:
        choices = [Path(name), fixtures / name, *(s for s in known if s.name == name)]
        match = next((c for c in choices if c.is_file()), None)
        if match is None:
            listed = ", ".join(s.name for s in known) or "none"
            raise ValueError(
                f"No file {name}: give a path, a file in {fixtures.as_posix()}, or a sample "
                f"({listed})"
            )
        found.append(match.resolve())
    return found


def _shots(out: Path, after: tuple[float, ...]) -> list[tuple[float, Path]]:
    for old in out.glob("*.png"):
        old.unlink()
    return [
        (seconds, out / f"{index + 1}-after-{seconds:g}s.png")
        for index, seconds in enumerate(sorted(after))
    ]


def _browser(
    repo: Path,
    tree: WorkTree,
    tool: str,
    files: list[Path],
    request: Request,
    out: Path,
    seconds: dict[str, int],
) -> Seen:
    built = run_command(
        ("pnpm", "--filter", f"@tools/{tool}", "build"),
        repo,
        command_env(),
        seconds["build"],
        out / "build.log",
    )
    if not built.ok:
        return Seen([], [], [f"The build failed:\n{built.output[-4000:]}"])
    shots = _shots(out, request.after)
    phone = out / "phone.png"
    workspace = load_spec(repo, request.project).ui_check.workspace
    plan = {
        "origin": f"http://app.localhost:{tree.ports[0]}",
        "tool": tool,
        "files": [str(path) for path in files],
        "run": [{"command": command, "args": args} for command, args in request.run],
        "shots": [{"after": after, "path": str(path)} for after, path in shots],
        "phone": {"after": max(request.after, default=1.0), "path": str(phone)},
        "workspace": {"role": workspace[0], "name": workspace[1]} if workspace else None,
        "result": str(out / "result.json"),
    }
    (out / "plan.json").write_text(json.dumps(plan), encoding="utf-8")
    (out / "result.json").unlink(missing_ok=True)
    with served(repo, tree.ports, out / "platform.log"):
        step = run_command(
            ("node", LOOK_SPEC), repo, command_env({"OPENWARE_LOOK": str(out / "plan.json")}),
            180 + 2 * int(max(request.after, default=0)), out / "look.log",
        )  # fmt: skip
    if not (out / "result.json").is_file():
        return Seen([], [], [f"The look did not run:\n{step.output[-3000:]}"])
    result = json.loads((out / "result.json").read_text(encoding="utf-8"))
    problems = list(result["problems"])
    if not result["session"]:
        problems.insert(0, "the interface registered no headless session, so no file was opened")
    seen = [shot for shot in shots if shot[1].is_file()]
    return Seen(seen, list(result["ran"]), problems, phone if phone.is_file() else None)


def _linux_script(shots: list[tuple[float, Path]]) -> str:
    """The script a desktop session runs: starts the app, waits for its window, takes the
    pictures and ends the app."""
    lines = [
        "#!/usr/bin/env bash",
        "set -u",
        'export HOME="$TMPDIR/home"',
        'mkdir -p "$HOME"',
        '[ -n "${OPENWARE_ALSA_CONFIG:-}" ] && cp "$OPENWARE_ALSA_CONFIG" "$HOME/.asoundrc"',
        '"$@" >"$LOOK_OUT/app.log" 2>&1 &',
        "app=$!",
        # A debug build with a long file open can take a while to show its window.
        "for _ in $(seq 1 180); do",
        '  if command -v xdotool >/dev/null && xdotool search --onlyvisible --pid "$app" >/dev/null 2>&1; then break; fi',
        '  kill -0 "$app" 2>/dev/null || break',
        "  sleep 0.5",
        "done",
        "command -v xdotool >/dev/null || sleep 25",
        "sleep 1",
    ]
    last = 0.0
    for after, path in shots:
        # The whole display is taken, then the empty desktop around the window is cut away.
        lines += [
            f"sleep {after - last:g}",
            f'import -window root "{path}"',
            f'command -v convert >/dev/null && convert "{path}" -trim +repage "{path}"',
        ]
        last = after
    lines += [
        'kill -0 "$app" 2>/dev/null && : >"$LOOK_OUT/alive"',
        'kill "$app" 2>/dev/null',
        "wait 2>/dev/null",
        "true",
    ]
    return "\n".join(lines) + "\n"


WINDOWS_SCRIPT = r"""
param([string]$Exe, [string]$Plan)
$ErrorActionPreference = "Stop"
$plan = Get-Content -Raw -Encoding UTF8 $Plan | ConvertFrom-Json
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class OpenwareLook {
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out RECT rect);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr window, IntPtr dc, uint flags);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
"@
[OpenwareLook]::SetProcessDPIAware() | Out-Null
$env:OPENWARE_SETUP = $plan.setup
$env:OPENWARE_COMMAND_LOG = $plan.log
$quoted = @($plan.files | ForEach-Object { '"' + $_ + '"' })
if ($quoted.Count -gt 0) { $app = Start-Process -FilePath $Exe -ArgumentList $quoted -PassThru }
else { $app = Start-Process -FilePath $Exe -PassThru }
for ($i = 0; $i -lt 480 -and -not $app.HasExited; $i++) {
    $app.Refresh()
    if ($app.MainWindowHandle -ne [IntPtr]::Zero) { break }
    Start-Sleep -Milliseconds 250
}
$responding = @()
$last = 0.0
foreach ($shot in $plan.shots) {
    Start-Sleep -Milliseconds ([int](($shot.after - $last) * 1000))
    $last = $shot.after
    $app.Refresh()
    if ($app.HasExited -or $app.MainWindowHandle -eq [IntPtr]::Zero) { break }
    $responding += [bool]$app.Responding
    $rect = New-Object OpenwareLook+RECT
    [OpenwareLook]::GetWindowRect($app.MainWindowHandle, [ref]$rect) | Out-Null
    $width = [Math]::Max(1, $rect.Right - $rect.Left)
    $height = [Math]::Max(1, $rect.Bottom - $rect.Top)
    $bitmap = New-Object System.Drawing.Bitmap $width, $height
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $dc = $graphics.GetHdc()
    $drawn = [OpenwareLook]::PrintWindow($app.MainWindowHandle, $dc, 2)
    $graphics.ReleaseHdc($dc)
    if (-not $drawn) { $graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size) }
    $bitmap.Save($shot.path, [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $bitmap.Dispose()
}
$app.Refresh()
$alive = -not $app.HasExited
if ($alive) { Stop-Process -Id $app.Id -Force }
@{ alive = $alive; responding = $responding } | ConvertTo-Json | Set-Content -Encoding UTF8 $plan.result
"""


def _native(
    repo: Path,
    project: Project,
    files: list[Path],
    request: Request,
    out: Path,
    seconds: dict[str, int],
) -> Seen:
    tool = project.tool_dir.removeprefix("tools/")
    manifest = tomllib.loads((repo / project.tool_dir / "Cargo.toml").read_text(encoding="utf-8"))
    name = str(manifest["package"]["name"])
    (out / "build.log").write_bytes(b"")
    for build in native_app(tool, name):
        built = run_command(build, repo, command_env(), seconds["build"], out / "build.log")
        if not built.ok:
            return Seen([], [], [f"The build failed:\n{built.output[-4000:]}"])
    binary = repo / "target/native/debug" / (f"{name}.exe" if sys.platform == "win32" else name)
    shots = _shots(out, request.after)
    log = out / "commands.log"
    log.unlink(missing_ok=True)
    setup = json.dumps([{"command": command, "args": args} for command, args in request.run])
    wait = 180 + int(max(request.after, default=0))
    problems: list[str] = []
    # A folder of the look's own: a tool has one window, and a window of the installed tool that
    # is open on this machine would take the files and leave nothing to look at.
    own = {"OPENWARE_AGENT_HOME": str(out / "state")}
    if sys.platform == "win32":
        plan = {
            "setup": setup, "log": str(log), "files": [str(path) for path in files],
            "shots": [{"after": after, "path": str(path)} for after, path in shots],
            "result": str(out / "result.json"),
        }  # fmt: skip
        (out / "plan.json").write_text(json.dumps(plan), encoding="utf-8")
        (out / "look.ps1").write_text(WINDOWS_SCRIPT, encoding="utf-8")
        (out / "result.json").unlink(missing_ok=True)
        argv: tuple[str, ...] = (
            "powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(out / "look.ps1"),
            "-Exe", str(binary), "-Plan", str(out / "plan.json"),
        )  # fmt: skip
        step = run_command(argv, repo, command_env(own), wait, out / "look.log")
        if not (out / "result.json").is_file():
            return Seen([], [], [f"The look did not run:\n{step.output[-3000:]}"])
        result = json.loads((out / "result.json").read_text(encoding="utf-8-sig"))
        alive = bool(result["alive"])
        answers = (
            result["responding"]
            if isinstance(result["responding"], list)
            else [result["responding"]]
        )
        for (after, _), answering in zip(shots, answers, strict=False):
            if not answering:
                problems.append(f"the window was not responding {after:g} s after the commands")
    elif sys.platform.startswith("linux"):
        missing = [tool_name for tool_name in SESSION_TOOLS if shutil.which(tool_name) is None]
        if missing:
            return Seen([], [], [
                f"A look at a native tool needs {', '.join(missing)} on this machine (on Debian or "
                "Ubuntu: xvfb, openbox and imagemagick)."
            ])  # fmt: skip
        (out / "look.sh").write_text(_linux_script(shots), encoding="utf-8")
        (out / "alive").unlink(missing_ok=True)
        env = command_env(
            {**own, "OPENWARE_SETUP": setup, "OPENWARE_COMMAND_LOG": str(log), "LOOK_OUT": str(out)}
        )
        argv = (
            "bash",
            NATIVE_SESSION,
            "--",
            "bash",
            str(out / "look.sh"),
            str(binary),
            *(str(f) for f in files),
        )
        run_command(argv, repo, env, wait, out / "look.log")
        alive = (out / "alive").is_file()
    else:
        return Seen([], [], ["A look at a native tool works on Windows and Linux only."])
    if not alive:
        tail = (
            (out / "app.log").read_text(encoding="utf-8", errors="replace")[-1500:]
            if (out / "app.log").is_file()
            else ""
        )
        problems.append(
            "the app was no longer running at the last picture" + (f":\n{tail}" if tail else "")
        )
    ran = log.read_text(encoding="utf-8", errors="replace").split() if log.is_file() else []
    return Seen([s for s in shots if s[1].is_file()], ran, problems)


def _same(first: Path, second: Path) -> bool:
    return (
        hashlib.sha256(first.read_bytes()).digest() == hashlib.sha256(second.read_bytes()).digest()
    )


def describe(seen: Seen, request: Request, files: list[Path]) -> str:
    """What the agent is told: where each picture is, what ran, and what looks wrong already."""
    opened = ", ".join(path.name for path in files) or "no file"
    asked = ", ".join(command for command, _ in request.run) or "no command"
    lines = [f"Looked at {request.project} with {opened} open and {asked} run."]
    lines += [f"- {path}: {after:g} s after the commands" for after, path in seen.shots]
    if seen.phone is not None:
        lines.append(f"- {seen.phone}: the same on a phone")
    if not seen.shots:
        lines.append("No picture was taken.")
    missing = [command for command, _ in request.run if command not in seen.ran]
    if request.run and missing:
        lines.append(f"These commands did not run: {', '.join(missing)}.")
    for (_, first), (after, second) in zip(seen.shots, seen.shots[1:], strict=False):
        if _same(first, second):
            lines.append(
                f"Nothing on screen changed up to the picture at {after:g} s: if something was "
                "meant to be moving, such as a play head, it is not."
            )
    lines += [f"Problem: {problem}" for problem in seen.problems]
    if seen.shots:
        lines.append(
            "Open each picture and look at it as a user would: every label whole and readable, "
            "nothing cut off, wrapped, overlapping or outside the window, the icons Openware's, "
            "and what you just built where the spec's interface lines put it. Fix what is wrong "
            "before the full check."
        )
    if seen.phone is not None:
        lines.append(
            "On the phone, every control is within reach of a finger, the menus are behind the Menu "
            "button and the work has at least half of the height (docs/styling.md, Phones)."
        )
    return "\n".join(lines)


def look(config: Config, tree: WorkTree, request: Request) -> str:
    """Builds the project's tool as it is in `tree`, opens it and takes the pictures."""
    repo = tree.path
    project = load_project(repo, request.project)
    files = _files(config, repo, project, request.files)
    out = config.cache / "looks" / project.id
    out.mkdir(parents=True, exist_ok=True)
    seconds = load_scoring(repo).limits.step_seconds
    if project.native:
        seen = _native(repo, project, files, request, out, seconds)
    else:
        tool = project.tool_dir.removeprefix("tools/")
        seen = _browser(repo, tree, tool, files, request, out, seconds)
    return describe(seen, request, files)
