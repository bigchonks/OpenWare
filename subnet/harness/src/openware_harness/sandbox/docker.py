import hashlib
import io
import os
import subprocess
import sys
import tarfile
import threading
import time
import uuid
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import IO

from openware_harness.local import sandbox as local_sandbox
from openware_shared.errors import ErrorCode, HarnessError

OUTPUT_LIMIT = 64_000
TAIL_BYTES = 4 * OUTPUT_LIMIT
"""How much of each output stream of a step is held in memory: room for OUTPUT_LIMIT characters."""
LIFETIME_SECONDS = 24 * 60 * 60
"""When a container ends by itself. No evaluation takes this long: it is what ends a container
whose harness was killed and has not run in the same place since."""
OWNER_LABEL = "openware-owner"
KILLED = 137
"""The exit code of a command that was ended with SIGKILL, as the kernel ends one for memory."""


def docker(*args: str, timeout: float = 300, stdin: bytes | None = None) -> str:
    try:
        result = subprocess.run(
            ["docker", *args], input=stdin, capture_output=True, timeout=timeout, check=False
        )
    except (OSError, subprocess.TimeoutExpired) as error:
        raise HarnessError(ErrorCode.VALIDATOR_DOCKER, f"docker {args[0]}: {error}") from error
    if result.returncode != 0:
        message = result.stderr.decode(errors="replace").strip()[-2000:]
        raise HarnessError(ErrorCode.VALIDATOR_DOCKER, f"docker {args[0]} failed: {message}")
    return result.stdout.decode(errors="replace")


def owner_of(directory: Path) -> str:
    """The owner label of the containers and networks that only the work in `directory` uses.
    A digest of the path, since a label filter cannot hold every character a path can."""
    return hashlib.sha256(str(directory.resolve()).encode()).hexdigest()[:16]


def remove_owned(owner: str) -> None:
    """Removes the containers, then the networks, that carry the owner label `owner`.

    They are what a harness that was killed in the middle of its work left behind: its containers
    still run submitted code and hold their workspace in memory. Does nothing when Docker cannot
    be asked, because callers also run where there is no sandbox.
    """
    label = f"label={OWNER_LABEL}={owner}"
    for listing, removal in (
        (("ps", "--all", "--quiet", "--filter", label), ("rm", "--force")),
        (("network", "ls", "--quiet", "--filter", label), ("network", "rm")),
    ):
        try:
            found = subprocess.run(
                ["docker", *listing], capture_output=True, timeout=60, check=False
            )
            ids = found.stdout.decode(errors="replace").split() if found.returncode == 0 else []
            if ids:
                subprocess.run(
                    ["docker", *removal, *ids], capture_output=True, timeout=300, check=False
                )
        except (OSError, subprocess.TimeoutExpired):
            return


class _Tail:
    """The end of what a pipe carries, read on a thread until the pipe closes."""

    def __init__(self, pipe: IO[bytes]) -> None:
        self.kept = bytearray()
        self.cut = False
        self._thread = threading.Thread(target=self._read, args=(pipe,), daemon=True)
        self._thread.start()

    def _read(self, pipe: IO[bytes]) -> None:
        with pipe:
            while chunk := pipe.read(65536):
                self.kept += chunk
                if len(self.kept) > TAIL_BYTES:
                    del self.kept[:-TAIL_BYTES]
                    self.cut = True

    def join(self) -> None:
        self._thread.join(timeout=30)


def run_bounded(
    argv: Sequence[str], timeout: float, on_timeout: Callable[[], None]
) -> tuple[int, str] | None:
    """Runs a command to its end and returns its exit code and the end of its output, standard
    output before standard error. Returns None when it ran over `timeout` seconds.

    The command runs code the harness does not trust, so only TAIL_BYTES of each stream are ever
    held in memory, however much it prints. `on_timeout` is called before the command is killed,
    to stop what the command started somewhere else.
    """
    try:
        process = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    except OSError as error:
        raise HarnessError(ErrorCode.VALIDATOR_DOCKER, f"{argv[0]}: {error}") from error
    assert process.stdout is not None and process.stderr is not None
    tails = (_Tail(process.stdout), _Tail(process.stderr))
    try:
        code: int | None = process.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        on_timeout()
        process.kill()
        process.wait()
        code = None
    for tail in tails:
        tail.join()
    if code is None:
        return None
    text = b"".join(bytes(tail.kept) for tail in tails).decode(errors="replace")
    if any(tail.cut for tail in tails) or len(text) > OUTPUT_LIMIT:
        text = "...\n" + text[-OUTPUT_LIMIT:]
    return code, text


def sandbox_user() -> tuple[int, int]:
    """The host user, so files written to bind mounts belong to it. Never root inside the sandbox.
    With the sim's own sandbox on, its user, so both write the same trees."""
    if sys.platform == "win32":
        raise HarnessError(ErrorCode.VALIDATOR_DOCKER, "The Docker sandbox runs on Linux only")
    local = local_sandbox.active()
    if local is not None:
        return local.uid, local.gid
    uid, gid = os.getuid(), os.getgid()
    return (uid, gid) if uid != 0 else (1000, 1000)


def give_to_sandbox(path: Path) -> None:
    uid, gid = sandbox_user()
    if sys.platform != "win32" and os.getuid() == 0:
        for item in (path, *path.rglob("*")):
            os.chown(item, uid, gid, follow_symlinks=False)


def image_exists(tag: str) -> bool:
    result = subprocess.run(["docker", "image", "inspect", tag], capture_output=True, check=False)
    return result.returncode == 0


@dataclass(frozen=True, slots=True)
class Mount:
    source: Path
    target: str
    read_only: bool = True

    def arg(self) -> str:
        suffix = ",readonly" if self.read_only else ""
        return f"type=bind,source={self.source},target={self.target}{suffix}"


@dataclass(frozen=True, slots=True)
class Limits:
    memory_mb: int
    disk_mb: int
    cpus: float
    pids: int
    cores: str = ""
    """The cores the container runs on, such as `0,1`. Empty for any."""


@dataclass(frozen=True, slots=True)
class StepResult:
    exit_code: int
    output: str
    timed_out: bool = False
    seconds: float = 0.0
    oom_killed: bool = False
    over_output_limit: bool = False
    """The step was stopped because it wrote more output than a step may write."""
    not_started: bool = False
    """The step's command could not be started, so nothing of the step ran."""

    @property
    def ok(self) -> bool:
        return self.exit_code == 0 and not self.timed_out

    @property
    def out_of_memory(self) -> bool:
        return self.oom_killed or (self.exit_code == KILLED and not self.timed_out)


@dataclass
class Container:
    """A long-lived sandbox container. Steps run with `docker exec`; the container is the boundary."""

    image: str
    limits: Limits
    mounts: Sequence[Mount] = ()
    tmpfs: Sequence[tuple[str, int]] = ()
    network: str = "none"
    env: dict[str, str] = field(default_factory=dict)
    read_only: bool = True
    name: str = field(default_factory=lambda: f"openware-{uuid.uuid4().hex[:12]}")
    started: bool = False
    owner: str = ""
    """An owner label (see `owner_of`), so that `remove_owned` finds the container if the harness
    is killed before it stops it."""

    def start(self) -> "Container":
        args = [
            "run", "--detach", "--rm", "--name", self.name,
            "--user", "{}:{}".format(*sandbox_user()),
            "--network", self.network,
            # Browsers resolve *.localhost themselves, but Node, which sends the requests of
            # Playwright's request API, asks the system resolver for the shell's host.
            "--add-host", "app.localhost:127.0.0.1",
            "--memory", f"{self.limits.memory_mb}m", "--memory-swap", f"{self.limits.memory_mb}m",
            "--cpus", str(self.limits.cpus), "--pids-limit", str(self.limits.pids),
            "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
            "--ipc", "private", "--shm-size", "512m",
            # Submitted code can write to the container's own output, which Docker would keep in a
            # file on the host without limit. Nothing reads it: steps run with `docker exec`.
            "--log-driver", "none",
            "--env", "HOME=/tmp/home", "--env", "CARGO_HOME=/tmp/cargo-home",
            "--env", "pnpm_config_update_notifier=false",
            "--env", "pnpm_config_verify_deps_before_run=false",
            "--env", "pnpm_config_offline=true",
            "--env", "pnpm_config_trust_lockfile=true",
            "--env", "pnpm_config_package_import_method=copy",
            "--label", "openware-harness=1",
        ]  # fmt: skip
        if self.limits.cores:
            args += ["--cpuset-cpus", self.limits.cores]
        if self.owner:
            args += ["--label", f"{OWNER_LABEL}={self.owner}"]
        if self.read_only:
            args.append("--read-only")
        for target, size_mb in [("/w", 512), ("/tmp", 512), *self.tmpfs]:
            args += ["--tmpfs", f"{target}:rw,exec,nosuid,nodev,size={size_mb}m,mode=1777"]
        for key, value in self.env.items():
            args += ["--env", f"{key}={value}"]
        for mount in self.mounts:
            args += ["--mount", mount.arg()]
        docker(*args, self.image, "sleep", str(LIFETIME_SECONDS))
        self.started = True
        return self

    def run(self, script: str, timeout: float, env: dict[str, str] | None = None) -> StepResult:
        """Runs a bash script in the container. On timeout the whole container is killed, and no
        further step can run in it.

        A failed step is the script's failure only while the container is still there: when it
        is gone, as after a restart of the Docker daemon, the failure says nothing about what
        ran in it. Raises HarnessError then. Exit code 137 is the exception: it is what a step
        returns that was killed together with its container, which the step itself can bring
        about by using up the container's memory. It stays the step's failure, and as after a
        timeout no further step can run in the container.
        """
        if not self.started:
            raise HarnessError(
                ErrorCode.VALIDATOR_INTERNAL, f"The sandbox container {self.name} is not running"
            )
        args = ["exec", "--workdir", "/w"]
        for key, value in (env or {}).items():
            args += ["--env", f"{key}={value}"]
        kills_before = self.oom_kills()
        started = time.monotonic()
        command = ["docker", *args, self.name, "bash", "-o", "pipefail", "-ec", script]
        finished = run_bounded(command, timeout, self.stop)
        if finished is None:
            return StepResult(124, f"Stopped after {timeout:.0f} seconds", True, timeout)
        code, output = finished
        seconds = time.monotonic() - started
        if code != 0 and not self.running():
            if code != KILLED:
                raise HarnessError(
                    ErrorCode.VALIDATOR_DOCKER,
                    f"The sandbox container {self.name} stopped while a step ran in it: "
                    f"{output[-2000:]}",
                )
            self.stop()
            return StepResult(code, output, False, seconds)
        killed = code != 0 and self.oom_kills() > kills_before
        return StepResult(code, output, False, seconds, killed)

    def running(self) -> bool:
        """Whether Docker still runs this container. False as well when Docker does not answer."""
        try:
            result = subprocess.run(
                ["docker", "inspect", "--format", "{{.State.Running}}", self.name],
                capture_output=True,
                timeout=60,
                check=False,
            )
        except (OSError, subprocess.TimeoutExpired):
            return False
        return result.returncode == 0 and result.stdout.strip() == b"true"

    def oom_kills(self) -> int:
        """Processes the kernel has killed in this container for exceeding its memory limit."""
        result = subprocess.run(
            ["docker", "exec", self.name, "cat", "/sys/fs/cgroup/memory.events"],
            capture_output=True,
            text=True,
            check=False,
        )
        counts = dict(line.split() for line in result.stdout.splitlines() if len(line.split()) == 2)
        return int(counts.get("oom_kill", 0))

    def read_file(self, path: str, limit: int = 32_000_000) -> bytes:
        """Reads a file out of the container, refusing anything over `limit` bytes."""
        tar = self.read_tree([path], limit)
        with tarfile.open(fileobj=io.BytesIO(tar)) as archive:
            member = archive.next()
            handle = archive.extractfile(member) if member else None
            if handle is None:
                raise HarnessError(ErrorCode.VALIDATOR_INTERNAL, f"{path} is not a file")
            return handle.read()

    def read_tree(self, paths: Sequence[str], limit: int) -> bytes:
        command = ["docker", "exec", "--workdir", "/w", self.name, "tar", "-c", "--", *paths]
        with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as process:
            assert process.stdout is not None
            data = process.stdout.read(limit + 1)
            if len(data) > limit:
                process.kill()
                raise HarnessError(ErrorCode.MINER_RESOURCE_LIMIT, f"Output over {limit} bytes")
            stderr = process.stderr.read().decode(errors="replace") if process.stderr else ""
        if process.returncode != 0:
            raise HarnessError(
                ErrorCode.VALIDATOR_INTERNAL, f"Cannot read {paths}: {stderr[-500:]}"
            )
        return data

    def stop(self) -> None:
        if self.started:
            subprocess.run(["docker", "rm", "--force", self.name], capture_output=True, check=False)
            self.started = False

    def __enter__(self) -> "Container":
        return self.start()

    def __exit__(self, *_: object) -> None:
        self.stop()


def extract(tar: bytes, target: Path) -> None:
    """Unpacks a tar from a container, refusing links and paths that escape `target`."""
    target.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(tar)) as archive:
        archive.extractall(target, filter="data")
