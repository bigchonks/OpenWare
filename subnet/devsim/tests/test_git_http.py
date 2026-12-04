"""Git over HTTP against a real server: clone, push to the miner's own ref, refusals."""

import asyncio
import os
import subprocess
from collections.abc import AsyncGenerator, Iterator
from pathlib import Path
from typing import cast

import httpx
import pytest
from fastapi import Request

from devsim.tests.sim_fixture import GIT, served
from openware_devsim import gitserve
from openware_devsim.auth import issue_miner_token
from openware_devsim.gitrepo import head, miner_refs
from openware_devsim.gitserve import GitAnswer, GitLimits, feed, serve_git
from openware_devsim.settings import Settings
from openware_devsim.store import Store


@pytest.fixture
def server(settings: Settings) -> Iterator[tuple[Store, str, str]]:
    """The store, a miner's token and the address the sim answers at."""
    with served(settings) as (serving, store):
        yield store, issue_miner_token(store, "pc"), serving.base_url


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
    server: tuple[Store, str, str], settings: Settings, tmp_path: Path
) -> None:
    store, token, sim = server
    url = f"{sim}/git/repo.git"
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
    me = httpx.get(f"{sim}/api/me", headers={"Authorization": f"Bearer {token}"})
    assert [(p["project"], p["commit"]) for p in me.json()["pushes"]] == [("pdf-toolkit", commit)]
    assert (
        git(clone, token, "push", "origin", "HEAD:refs/heads/miners/other/pdf-toolkit").returncode
        != 0
    )
    assert git(clone, token, "push", "origin", "HEAD:refs/heads/staging").returncode != 0
    assert "miners/" not in git(clone, token, "ls-remote", url).stdout
    assert httpx.get(f"{sim}/api/info").status_code == 401


def test_a_body_git_does_not_read_is_not_an_error() -> None:
    async def write_to_exited_git() -> None:
        process = await asyncio.create_subprocess_exec("true", stdin=asyncio.subprocess.PIPE)
        await process.wait()
        await asyncio.sleep(0.1)
        assert process.stdin is not None
        await feed(process.stdin, b"x" * 1_000_000)
        assert process.stdin.is_closing()

    asyncio.run(write_to_exited_git())


def test_a_miner_reads_no_other_miners_push(
    server: tuple[Store, str, str], settings: Settings, tmp_path: Path
) -> None:
    store, token, sim = server
    url = f"{sim}/git/repo.git"
    key = {"Authorization": f"Bearer {token}"}
    other = tmp_path / "other"
    subprocess.run(
        [*GIT, "clone", "-q", "--branch", "staging", str(settings.repo), str(other)], check=True
    )
    (other / "tools/pdf-toolkit/secret.ts").write_text("export const secret = 1;\n")
    subprocess.run([*GIT, "add", "-A"], cwd=other, check=True)
    subprocess.run([*GIT, "commit", "-qm", "another miner's work"], cwd=other, check=True)
    pushed = [*GIT, "push", "-q", "origin", "HEAD:refs/heads/miners/other/pdf-toolkit"]
    subprocess.run(pushed, cwd=other, check=True)
    hidden = subprocess.run(
        [*GIT, "rev-parse", "HEAD"], cwd=other, capture_output=True, text=True, check=True
    ).stdout.strip()

    assert httpx.get(f"{url}/info/refs", headers=key).status_code == 403, "no file is served"
    loose = httpx.get(f"{url}/objects/{hidden[:2]}/{hidden[2:]}", headers=key)
    assert loose.status_code == 403
    for service in ("git-upload-pack", "git-receive-pack"):
        listed = httpx.get(f"{url}/info/refs?service={service}", headers=key)
        assert listed.status_code == 200 and b"refs/heads/staging" in listed.content
        assert b"miners/other" not in listed.content and hidden.encode() not in listed.content

    assert git(tmp_path, token, "clone", "-q", "--branch", "staging", url, "clone").returncode == 0
    clone = tmp_path / "clone"
    for version in ("0", "2"):
        asked = git(clone, token, "-c", f"protocol.version={version}", "fetch", url, hidden)
        assert asked.returncode != 0, f"asked for by its hash, protocol version {version}"
    assert git(clone, token, "cat-file", "-e", hidden).returncode != 0

    store.open_round(
        "pdf-toolkit",
        head(settings.repo, "staging"),
        "2026-01-01T00:00:00+00:00",
        "2999-01-01T00:00:00+00:00",
    )
    (clone / "tools/pdf-toolkit/change.ts").write_text("export const x = 1;\n")
    git(clone, token, "add", "-A")
    git(clone, token, "commit", "-qm", "change")
    mine = "HEAD:refs/heads/miners/pc/pdf-toolkit"
    assert git(clone, token, "push", "origin", mine).returncode == 0
    git(clone, token, "commit", "-q", "--amend", "-m", "changed again")
    assert git(clone, token, "push", "--force", "origin", mine).returncode == 0, "its own ref"
    own = httpx.get(f"{url}/info/refs?service=git-receive-pack", headers=key)
    assert b"refs/heads/miners/pc/pdf-toolkit" in own.content
    taken = git(
        clone, token, "push", "--force", "origin", "HEAD:refs/heads/miners/other/pdf-toolkit"
    )
    assert taken.returncode != 0
    assert hidden in {ref.commit for ref in miner_refs(settings.repo)}, "the other push stands"


def test_a_git_request_gives_its_slot_back_however_its_answer_ends(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Refs enough that their listing fills the pipe and git waits for it to be read.
    commit = head(settings.repo, "staging")
    refs = "".join(f"create refs/tags/{'t' * 200}-{n} {commit}\n" for n in range(2000))
    subprocess.run(
        [*GIT, "update-ref", "--stdin"], cwd=settings.repo, input=refs, text=True, check=True
    )
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/git/repo.git/info/refs",
        "query_string": b"service=git-upload-pack",
        "headers": [],
    }

    async def connected() -> dict[str, object]:
        return {"type": "http.request", "body": b"", "more_body": False}

    async def gone() -> dict[str, object]:
        return {"type": "http.disconnect"}

    async def send(message: object) -> None:
        pass

    async def never(*message: object) -> dict[str, object]:
        await asyncio.Event().wait()
        raise AssertionError

    async def scenario() -> None:
        limits = GitLimits(1024, asyncio.Semaphore(1))

        async def answer() -> GitAnswer:
            asked = Request(scope, connected)
            found = await asyncio.wait_for(
                serve_git(asked, settings.data, "repo.git/info/refs", {}, limits), 10
            )
            assert isinstance(found, GitAnswer)
            assert found.status_code == 200 and limits.slots.locked()
            await asyncio.sleep(0.2)  # git has filled the pipe by now
            return found

        async def body() -> AsyncGenerator[bytes, None]:
            return cast(AsyncGenerator[bytes, None], (await answer()).body_iterator)

        whole = b"".join([chunk async for chunk in await body()])
        assert b"refs/heads/staging" in whole and whole.endswith(b"0000")
        dropped = await body()
        await dropped.__anext__()
        await dropped.aclose()
        unread = await answer()
        await unread(scope, gone, send)
        # Dropped before the server starts on its body, which then never runs.
        unsent = await answer()
        sending = asyncio.create_task(unsent(scope, never, never))  # type: ignore[arg-type]
        await asyncio.sleep(0)
        sending.cancel()
        with pytest.raises(asyncio.CancelledError):
            await sending

        messages = iter([await connected()])

        async def gone_after_asking() -> dict[str, object]:
            return next(messages, None) or await gone()

        asked = Request(scope, gone_after_asking)
        waited = await asyncio.wait_for(
            serve_git(asked, settings.data, "repo.git/info/refs", {}, limits), 10
        )
        assert waited.status_code == 499 and not isinstance(waited, GitAnswer)
        assert not limits.slots.locked(), "no git is started for a client that gave up waiting"

        monkeypatch.setattr(gitserve, "GIT_SECONDS", 0.1)
        cut = b"".join([chunk async for chunk in await body()])
        # Told by its length, not by how it ends: on a busy machine git is ended before the
        # service it runs has listed anything, and the header alone ends as a whole listing does.
        assert len(cut) < len(whole), "over its time, git ends with the service it runs"
        await asyncio.wait_for(limits.slots.acquire(), 10)

    asyncio.run(scenario())
