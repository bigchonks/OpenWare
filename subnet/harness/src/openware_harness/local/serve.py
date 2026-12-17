import socket
import subprocess
import tempfile
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

import httpx

from openware_harness.local import sandbox
from openware_harness.local.commands import serve_command
from openware_harness.local.run import (
    command_env,
    command_of,
    kill_group,
    kill_tree,
    new_group,
    tracked,
)
from openware_harness.locking import exclusive
from openware_shared.errors import ErrorCode, HarnessError

START_SECONDS = 60


def port_in_use(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.settimeout(0.5)
        return probe.connect_ex(("127.0.0.1", port)) == 0


def _healthy(port: int) -> bool:
    try:
        return httpx.get(f"http://127.0.0.1:{port}/health", timeout=2).status_code == 200
    except httpx.HTTPError:
        return False


def _wait(process: subprocess.Popen[bytes], ports: tuple[int, int], log: Path, tree: Path) -> None:
    deadline = time.monotonic() + START_SECONDS
    while time.monotonic() < deadline:
        if process.poll() is not None:
            break
        with sandbox.network_of(tree):
            if all(_healthy(port) for port in ports):
                return
        time.sleep(0.2)
    kill_tree(process)
    tail = log.read_text(errors="replace")[-3000:] if log.is_file() else ""
    raise HarnessError(
        ErrorCode.VALIDATOR_INTERNAL, f"The platform server did not start on {ports}:\n{tail}"
    )


def _stop_leftover(pid_file: Path) -> None:
    """Stops a server that an interrupted check left running on these ports. The command line is
    compared first, so a process that reused the id is left alone."""
    try:
        pid = int(pid_file.read_text().strip())
    except (OSError, ValueError):
        return
    if "server.ts" in command_of(pid):
        kill_group(pid)
        deadline = time.monotonic() + 10
        while "server.ts" in command_of(pid) and time.monotonic() < deadline:
            time.sleep(0.2)
    pid_file.unlink(missing_ok=True)


@contextmanager
def served(tree: Path, ports: tuple[int, int], log: Path) -> Iterator[None]:
    """Serves a built tree: the shell on ports[0] and the tools on ports[1].

    A lock file per port pair lets the validator and a miner on the same machine share ports. The
    server's process id is kept beside it, so a server left behind by a killed check is stopped.
    """
    stem = Path(tempfile.gettempdir()) / f"openware-serve-{ports[0]}-{ports[1]}"
    pid_file = stem.with_suffix(".pid")
    with exclusive(stem.with_suffix(".lock")):
        _stop_leftover(pid_file)
        with sandbox.network_of(tree):
            busy = [port for port in ports if port_in_use(port)]
        if busy:
            raise HarnessError(
                ErrorCode.VALIDATOR_CONFIG,
                f"Port {', '.join(map(str, busy))} is in use by another program; stop it or "
                "choose other serve ports",
            )
        log.parent.mkdir(parents=True, exist_ok=True)
        program, settings = sandbox.command(serve_command(ports), tree, command_env())
        with log.open("wb") as output:
            process = subprocess.Popen(
                program,
                cwd=tree,
                env=settings,
                stdin=subprocess.DEVNULL,
                stdout=output,
                stderr=subprocess.STDOUT,
                **new_group(),
            )
        pid_file.write_text(str(process.pid))
        with tracked(process):
            try:
                _wait(process, ports, log, tree)
                yield
            finally:
                kill_tree(process)
                pid_file.unlink(missing_ok=True)
