"""The whole development loop on this machine: scripted miners push recorded submissions over git,
the sim checks and merges them, publishes each staging head to the site of a throwaway platform
stack, runs the full test, which changes nothing, and puts its builds back on the site after the
stack restarts with the working tree's builds.

Run with `uv run pytest -m devsim devsim/tests/test_end_to_end.py -s`. It builds the repository
and runs browsers, so it takes a long time. Ports: the stack on 4173, 4174 and 4176, browser runs
on 4177 and 4178, the sim on 4179.
"""

import contextlib
import json
import os
import shutil
import signal
import subprocess
import sys
from collections.abc import Callable, Iterator
from functools import partial
from pathlib import Path
from typing import Any

import httpx
import pytest

from devsim.tests.sim_fixture import GIT, ROOT, practice_source
from e2e import waiting
from e2e.miners import apply_recipe, recipe
from openware_harness.local.serve import port_in_use

pytestmark = pytest.mark.devsim
PORTS = (4173, 4174, 4176, 4177, 4178, 4179)
SIM = "http://127.0.0.1:4179"
RELEASES = "http://127.0.0.1:4176"
ADMIN = "test-admin"


# A stack or sim that is starting, or busy, refuses or drops the request.
wait_for = partial(waiting.wait_for, retry_on=(httpx.HTTPError,))


class Background:
    """A command in a session of its own, so that stopping it ends everything it started."""

    def __init__(self, argv: list[str], cwd: Path, log: Path) -> None:
        self.command = Path(argv[0]).name
        self.log = log.open("ab")
        self.process = subprocess.Popen(
            argv, cwd=cwd, stdout=self.log, stderr=subprocess.STDOUT, start_new_session=True
        )
        self.stopped = False

    def wait_for(
        self, check: Callable[[], Any], timeout: float, what: str, every: float = 2
    ) -> Any:
        """Waits for what the command serves, and fails at once when the command has ended
        without it."""

        def serving() -> Any:
            ended = self.process.poll()
            try:
                value = check()
            except httpx.HTTPError:
                value = None
            if ended is not None and not value:
                raise RuntimeError(f"{self.command} ended with {ended}; see {self.log.name}")
            return value

        return wait_for(serving, timeout, what, every=every)

    def stop(self) -> None:
        """Ends the session once. A command that has ended may have left processes in it, so the
        session is signalled either way."""
        if self.stopped:
            return
        self.stopped = True
        with contextlib.suppress(ProcessLookupError):
            os.killpg(self.process.pid, signal.SIGTERM)
        try:
            self.process.wait(timeout=30)
        except subprocess.TimeoutExpired:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(self.process.pid, signal.SIGKILL)
            self.process.wait()
        self.log.close()


def launch(
    argv: list[str], cwd: Path, log: Path, ready: Callable[[Background], object]
) -> Background:
    """Starts the command and waits with `ready` for what it serves. A command that does not come
    up is stopped, so that a failed start leaves nothing behind on the test's ports."""
    started = Background(argv, cwd, log)
    try:
        ready(started)
    except BaseException:
        started.stop()
        raise
    return started


def stack(work: Path) -> Background:
    argv = [
        "node", "services/releases/src/local/stack.ts", "--publish", "--fresh", "--without-accounts",
        "--state", str(work / "wrangler"), "--token", ADMIN,
    ]  # fmt: skip

    def ready(started: Background) -> None:
        started.wait_for(
            lambda: httpx.get(f"{RELEASES}/health").status_code == 200, 300, "the release service"
        )
        started.wait_for(
            lambda: release_state()["environments"]["production"]["current"],
            300,
            "the stack's own release",
        )

    return launch(argv, ROOT, work / "stack.log", ready)


def release_state() -> dict[str, Any]:
    response = httpx.get(f"{RELEASES}/admin/state", headers={"Authorization": f"Bearer {ADMIN}"})
    state: dict[str, Any] = response.json()
    return state


def pdf_build(environment: str) -> tuple[str, str]:
    release = release_state()["environments"][environment]["current"]
    tool = next(t for t in release["tools"] if t["id"] == "pdf-toolkit")
    return tool["build"], tool["commit"]


def devsim(work: Path, *args: str) -> str:
    argv = [
        sys.executable,
        "-m",
        "openware_devsim.cli",
        "--data",
        str(work / "sim"),
        "--source",
        str(practice_source(work)),
        *args,
    ]
    return subprocess.run(argv, capture_output=True, text=True, check=True).stdout


class Owner:
    def __init__(self, token: str) -> None:
        self.client = httpx.Client(
            base_url=SIM, headers={"Authorization": f"Bearer {token}"}, timeout=60
        )

    def get(self, path: str) -> Any:
        response = self.client.get(path)
        response.raise_for_status()
        return response.json()

    def post(self, path: str) -> Any:
        response = self.client.post(path)
        response.raise_for_status()
        return response.json()

    def round_done(self, number: int) -> dict[str, Any] | None:
        found: dict[str, Any] = self.get(f"/api/rounds/pdf-toolkit/{number}")
        return found if found["status"] == "done" else None


class Miner:
    def __init__(self, name: str, token: str, work: Path) -> None:
        self.name, self.token, self.clone = name, token, work / f"miner-{name}"

    def git(self, *args: str, cwd: Path | None = None) -> str:
        env = os.environ | {"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_TERMINAL_PROMPT": "0"}
        header = ["-c", f"http.extraHeader=Authorization: Bearer {self.token}"]
        result = subprocess.run(
            [*GIT, *header, *args],
            cwd=cwd or self.clone,
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        return result.stdout.strip()

    def submit(self, recipe_name: str, base: str) -> str:
        if not self.clone.exists():
            self.git("clone", "-q", f"{SIM}/git/repo.git", str(self.clone), cwd=self.clone.parent)
        self.git("fetch", "-q", "origin", "staging")
        self.git("checkout", "-q", "-B", "work", base)
        apply_recipe(self.clone, recipe(recipe_name))
        self.git("add", "-A", "tools/pdf-toolkit")
        self.git("commit", "-qm", recipe_name)
        self.git(
            "push", "-q", "--force", "origin", f"HEAD:refs/heads/miners/{self.name}/pdf-toolkit"
        )
        return self.git("rev-parse", "HEAD")


@pytest.fixture
def work(tmp_path: Path) -> Iterator[Path]:
    busy = [port for port in PORTS if port_in_use(port)]
    if busy:
        pytest.fail(f"Ports in use: {busy}")
    yield tmp_path
    wait_for(
        lambda: not any(port_in_use(port) for port in PORTS), 60, "every port to be free again"
    )


def submissions(owner: Owner, number: int) -> dict[str, dict[str, Any]]:
    return {s["miner"]: s for s in owner.get(f"/api/rounds/pdf-toolkit/{number}")["submissions"]}


def open_round(owner: Owner, after: int = 0) -> dict[str, Any]:
    """pdf-toolkit's next round, numbered above `after`. Each project has rounds of its own."""

    def ready() -> dict[str, Any] | None:
        found: dict[str, Any] = owner.get("/api/rounds/current")["projects"]["pdf-toolkit"]
        return found if found["status"] == "open" and (found["number"] or 0) > after else None

    found: dict[str, Any] = wait_for(ready, 3600, "pdf-toolkit's round to open")
    return found


def finish_round(owner: Owner, number: int) -> str:
    """Closes pdf-toolkit's round, waits for it, and returns the staging commit its merge made."""
    owner.post("/api/owner/rounds/close?project=pdf-toolkit")
    wait_for(lambda: owner.round_done(number), 7200, f"round {number} to finish")
    staging: str = owner.get(f"/api/rounds/pdf-toolkit/{number}")["merges"][0]["staging_after"]
    wait_for(lambda: pdf_build("production")[1] == staging, 300, f"the site to show round {number}")
    return staging


def start_sim(work: Path) -> tuple[Background, Owner, dict[str, str]]:
    devsim(work, "init")
    tokens = {
        name: devsim(work, "miner", "add", name).splitlines()[-1] for name in ("a", "b", "bad")
    }
    argv = [
        sys.executable, "-m", "openware_devsim.cli", "--data", str(work / "sim"), "--source", str(practice_source(work)), "serve",
        "--port", "4179", "--serve-ports", "4177,4178", "--release-api", RELEASES,
        "--release-token-file", str(work / "token"), "--round-minutes", "600", "--reconcile-seconds", "5",
    ]  # fmt: skip
    server = launch(
        argv,
        ROOT / "subnet",
        work / "devsim.log",
        lambda started: started.wait_for(
            lambda: httpx.get(f"{SIM}/api/info").status_code == 401, 120, "the sim server"
        ),
    )
    return server, Owner((work / "sim/owner-token").read_text().strip()), tokens


def nothing_without_a_key() -> None:
    assert httpx.get(f"{SIM}/api/rounds/current").status_code == 401
    assert httpx.get(f"{SIM}/", follow_redirects=False).status_code == 303
    env = os.environ | {"GIT_TERMINAL_PROMPT": "0"}
    git = subprocess.run(
        ["git", "ls-remote", f"{SIM}/git/repo.git"], capture_output=True, env=env, check=False
    )
    assert git.returncode != 0


def round_one(owner: Owner, miners: dict[str, Miner]) -> tuple[int, str]:
    """On the starter, every recipe brings the workspace. reverse completes it and reverse, and
    wins; merge-core completes it but meets only 1 of merge's 3 criteria, which adds nothing;
    merge-bad-types fails a gate."""
    base = open_round(owner)
    number = base["number"]
    assert "pdf.merge.add" in base["open_criteria"]
    miners["a"].submit("reverse", base["base_commit"])
    miners["b"].submit("merge-core", base["base_commit"])
    miners["bad"].submit("merge-bad-types", base["base_commit"])
    staging = finish_round(owner, number)
    rows = submissions(owner, number)
    assert rows["bad"]["code"] == "MINER_TYPECHECK"
    assert (rows["a"]["merged"], rows["a"]["rank"]) == (1, 1)
    winner = owner.get(f"/api/submissions/{rows['a']['id']}")["report"]["score"]
    assert [f["id"] for f in winner["features"]] == ["pdf.workspace", "pdf.reverse"]
    partial = owner.get(f"/api/submissions/{rows['b']['id']}")["report"]["score"]
    assert (rows["b"]["status"], rows["b"]["merged"]) == ("scored", 0)
    assert [f["id"] for f in partial["features"]] == ["pdf.workspace"]
    assert [f["value"] for f in partial["features"]] == [100], "a feature in part is worth nothing"
    assert [
        (f["id"], f["passing"], f["total"]) for f in partial["details"]["incomplete_features"]
    ] == [("pdf.merge", 1, 3)]
    return number, staging


def round_two(owner: Owner, miners: dict[str, Miner], first: tuple[int, str]) -> str:
    number, staging = first
    base = open_round(owner, number)
    assert base["base_commit"] == staging
    assert "pdf.reverse.all" in base["met_criteria"]
    miners["b"].submit("rotate", staging)
    staging = finish_round(owner, base["number"])
    assert submissions(owner, base["number"])["b"]["merged"] == 1
    return staging


def full_test(owner: Owner) -> None:
    shown = pdf_build("production")
    test_id = owner.post("/api/owner/full-tests")["id"]

    def finished() -> dict[str, Any] | None:
        row: dict[str, Any] = owner.get(f"/api/owner/full-tests/{test_id}")
        return row if row["status"] not in ("queued", "running") else None

    result = wait_for(finished, 7200, "the full test")
    assert result["status"] == "passed", json.dumps(result, indent=1)[:4000]
    assert pdf_build("production") == shown, "the full test changes nothing"


def test_rounds_merge_publish_to_the_site_and_survive_a_platform_restart(work: Path) -> None:
    (work / "token").write_text(ADMIN)
    platform = stack(work)
    server: Background | None = None
    try:
        server, owner, tokens = start_sim(work)
        nothing_without_a_key()
        miners = {name: Miner(name, token, work) for name, token in tokens.items()}
        staging = round_two(owner, miners, round_one(owner, miners))
        full_test(owner)
        published = f"published {staging[:9]}"
        before = (work / "devsim.log").read_text().count(published)
        platform.stop()
        shutil.rmtree(work / "wrangler", ignore_errors=True)
        platform = stack(work)
        # The restarted stack publishes the working tree's builds; the sim checks every 5 seconds
        # and puts its own back, so a new log line, not a race with that check, shows it did.
        wait_for(
            lambda: (work / "devsim.log").read_text().count(published) > before,
            300,
            "the sim's builds back on the site",
        )
        owner.post("/api/owner/republish")
        wait_for(
            lambda: pdf_build("production")[1] == pdf_build("staging")[1] == staging,
            300,
            "the restored releases",
        )
    finally:
        if server is not None:
            server.stop()
        platform.stop()
