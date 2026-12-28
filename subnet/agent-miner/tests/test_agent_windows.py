import subprocess
import sys

IMPORT_WITHOUT_POSIX = """
import importlib, os, pkgutil, signal, sys
for name in ("SIGKILL", "SIGHUP", "SIGQUIT", "SIGUSR1", "SIGUSR2", "SIGCHLD", "SIGALRM", "SIGPIPE"):
    delattr(signal, name)
for name in ("killpg", "getpgid", "getpgrp", "setsid", "getuid", "getgid", "geteuid", "fork", "chown"):
    delattr(os, name)
for name in ("fcntl", "pwd", "grp", "resource", "termios"):
    sys.modules[name] = None
import openware_agent_miner
for module in pkgutil.walk_packages(openware_agent_miner.__path__, "openware_agent_miner."):
    # Loaded only to use the chain, which subnet.py refuses to do on Windows.
    if module.name != "openware_agent_miner.onchain":
        importlib.import_module(module.name)
assert "bittensor" not in sys.modules
"""


def test_imports_without_posix_only_names() -> None:
    """Windows has no SIGKILL, killpg, getuid or fcntl, so none may be used at import time."""
    result = subprocess.run(
        [sys.executable, "-c", IMPORT_WITHOUT_POSIX], capture_output=True, text=True, check=False
    )
    assert result.returncode == 0, result.stderr
