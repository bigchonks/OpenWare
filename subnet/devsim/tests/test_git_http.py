"""Git over HTTP against a real server on port 4180: clone, push to the miner's own ref, refusals."""

import asyncio
import os
import subprocess
import threading
import time
from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest
import uvicorn

from devsim.tests.sim_fixture import GIT
from suite_devsim.api import AppContext, create_app
from suite_devsim.auth import Auth, issue_miner_token
from suite_devsim.gitrepo import head, miner_refs
from suite_devsim.gitserve import feed
from suite_devsim.settings import Settings
from suite_devsim.store import Store
from suite_devsim.worker import Operations
from suite_harness.local.serve import port_in_use

PORT = 4180


@pytest.fixture
def server(settings: Settings) -> Iterator[tuple[Store, str]]:
    if port_in_use(PORT):
        pytest.skip(f"port {PORT} is in use")
    store = Store(settings.db)
    context = AppContext(
        settings, store, Auth(store, settings.owner_token_file), Operations(settings, store)
    )
    config = uvicorn.Config(create_app(context), host="127.0.0.1", port=PORT, log_level="warning")
    running = uvicorn.Server(config)
    thread = threading.Thread(target=running.run, daemon=True)
    thread.start()
    while not running.started:
        time.sleep(0.05)
    yield store, issue_miner_token(store, "pc")
    running.should_exit = True
    thread.join(timeout=10)


def git(cwd: Path, token: str, *args: str) -> subprocess.CompletedProcess[str]:
    env = os.environ | {
        "GIT_CONFIG_GLOBAL": "/dev/null",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_TERMINAL_PROMPT": "0",
    }
    auth = ["-c", f"http.extraHeader=Authorization: Bearer {token}"]
    return subprocess.run(
        [*GIT, *auth, *args], cwd=cwd, env=env, capture_output=True, text=True, check=False
    )


def test_miners_clone_and_push_to_their_own_ref_only(
    server: tuple[Store, str], settings: Settings, tmp_path: Path
) -> None:
    store, token = server
    url = f"http://127.0.0.1:{PORT}/git/repo.git"
    assert git(tmp_path, "wrong", "ls-remote", url).returncode != 0
    assert git(tmp_path, token, "clone", "-q", "--branch", "staging", url, "clone").returncode == 0
    clone = tmp_path / "clone"
    (clone / "tools/pdf-toolkit/change.ts").write_text("export const x = 1;\n")
    git(clone, token, "add", "-A")
    git(clone, token, "commit", "-qm", "change")
    refused = git(clone, token, "push", "origin", "HEAD:refs/heads/miners/pc/pdf-toolkit")
    assert refused.returncode != 0 and "pdf-toolkit has no open round" in refused.stderr
    store.open_round(
        "pdf-toolkit",
        head(settings.repo, "staging"),
        "2026-01-01T00:00:00+00:00",
        "2999-01-01T00:00:00+00:00",
    )
    pushed = git(clone, token, "push", "origin", "HEAD:refs/heads/miners/pc/pdf-toolkit")
    assert pushed.returncode == 0, pushed.stderr
    commit = git(clone, token, "rev-parse", "HEAD").stdout.strip()
    assert [r.commit for r in miner_refs(settings.repo)] == [commit]
    assert store.push_time("pc", "pdf-toolkit", commit) is not None
    me = httpx.get(f"http://127.0.0.1:{PORT}/api/me", headers={"Authorization": f"Bearer {token}"})
    assert [(p["project"], p["commit"]) for p in me.json()["pushes"]] == [("pdf-toolkit", commit)]
    assert (
        git(clone, token, "push", "origin", "HEAD:refs/heads/miners/other/pdf-toolkit").returncode
        != 0
    )
    assert git(clone, token, "push", "origin", "HEAD:refs/heads/staging").returncode != 0
    assert "miners/" not in git(clone, token, "ls-remote", url).stdout
    assert httpx.get(f"http://127.0.0.1:{PORT}/api/info").status_code == 401


def test_a_body_git_does_not_read_is_not_an_error() -> None:
    async def write_to_exited_git() -> None:
        process = await asyncio.create_subprocess_exec("true", stdin=asyncio.subprocess.PIPE)
        await process.wait()
        await asyncio.sleep(0.1)
        assert process.stdin is not None
        await feed(process.stdin, b"x" * 1_000_000)
        assert process.stdin.is_closing()

    asyncio.run(write_to_exited_git())
