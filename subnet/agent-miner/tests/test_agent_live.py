"""The agent miner against a real sim on this machine: real installs, builds, checks and browsers.

Run with `uv run pytest -m devsim agent-miner/tests/test_agent_live.py -s`. Ports: the sim on
4179, the stub model on 4180, browser runs on 4177 and 4178, shared by the sim and the miners.

In one pdf-toolkit round, a CLI-mode miner whose fake agent applies the recorded `reverse`
submission and an API-mode miner whose stub model writes the recorded `rotate` submission through
the tools both run the check on their side and push. Each brings the document workspace and completes it and its own
feature; the sim evaluates both, and rotate (priority 1) beats reverse (priority 2).
"""

import shutil
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
import yaml

from devsim.tests.sim_fixture import ROOT, practice_source
from devsim.tests.test_end_to_end import (
    Background,
    Owner,
    devsim,
    open_round,
    submissions,
    wait_for,
)
from e2e.miners import apply_recipe, recipe
from harness.tests.model_stub import Step, serving
from openware_harness.local.serve import port_in_use

pytestmark = pytest.mark.devsim
PORTS = (4177, 4178, 4179, 4180)
SIM = "http://127.0.0.1:4179"
TOOL = "tools/pdf-toolkit"
FAKE_AGENT = f"""
import sys
from pathlib import Path
sys.path.insert(0, {str(ROOT / "subnet")!r})
from e2e.miners import apply_recipe, recipe
sys.stdin.read()
apply_recipe(Path.cwd(), recipe(sys.argv[1]))
print("applied", sys.argv[1])
"""


@pytest.fixture
def work(tmp_path: Path) -> Iterator[Path]:
    busy = [port for port in PORTS if port_in_use(port)]
    if busy:
        pytest.fail(f"Ports in use: {busy}")
    yield tmp_path
    wait_for(lambda: not any(port_in_use(p) for p in PORTS), 60, "every port to be free again")


def agent_miner(work: Path, name: str, *args: str) -> str:
    log = work / f"{name}.log"
    argv = [
        sys.executable,
        "-m",
        "openware_agent_miner.cli",
        "--config",
        str(work / f"{name}.yaml"),
        *args,
    ]
    with log.open("a") as output:
        done = subprocess.run(
            argv,
            cwd=ROOT / "subnet",
            stdout=output,
            stderr=subprocess.STDOUT,
            timeout=5400,
            check=False,
        )
    text = log.read_text()
    assert done.returncode == 0, text[-6000:]
    return text


def set_up_miner(work: Path, name: str, token: str, agent: dict[str, Any]) -> Path:
    """Settings first, so init installs into the test's cache; then the clone and init."""
    clone = work / f"clone-{name}"
    settings = {
        "server": SIM, "name": name, "repo": str(clone), "cache": str(work / "miner-cache"),
        "serve_ports": [4177, 4178], "push_margin_seconds": 10, "max_fix_rounds": 1, "agent": agent,
    }  # fmt: skip
    (work / f"{name}.yaml").write_text(yaml.safe_dump(settings))
    header = f"http.extraHeader=Authorization: Bearer {token}"
    subprocess.run(
        [
            "git",
            "-c",
            header,
            "clone",
            "-q",
            "--branch",
            "staging",
            f"{SIM}/git/repo.git",
            str(clone),
        ],
        check=True,
    )
    agent_miner(work, name, "init", "--server", SIM, "--token", token, "--repo", str(clone))
    return clone


def recording_steps(clone: Path, scratch: Path, name: str) -> list[Step]:
    """write_file for every file the recording changes, then run_checks, then finish."""
    shutil.copytree(
        clone / TOOL, scratch / TOOL, ignore=shutil.ignore_patterns("node_modules", "dist")
    )
    apply_recipe(scratch, recipe(name))
    writes = []
    for path in sorted(p for p in (scratch / TOOL).rglob("*") if p.is_file()):
        name = path.relative_to(scratch).as_posix()
        if not (clone / name).is_file() or (clone / name).read_bytes() != path.read_bytes():
            writes.append(("write_file", {"path": name, "content": path.read_text()}))
    return [
        Step(calls=writes),
        Step(calls=[("run_checks", {})]),
        Step(calls=[("finish", {"summary": name})]),
    ]


def test_agent_miners_check_push_and_win_in_a_real_round(work: Path) -> None:
    devsim(work, "init")
    tokens = {
        name: devsim(work, "miner", "add", name).splitlines()[-1]
        for name in ("cli-miner", "api-miner")
    }
    serve = [
        sys.executable, "-m", "openware_devsim.cli", "--data", str(work / "sim"), "--source", str(practice_source(work)), "serve",
        "--port", "4179", "--serve-ports", "4177,4178", "--no-publish", "--round-minutes", "600",
    ]  # fmt: skip
    server = Background(serve, ROOT / "subnet", work / "devsim.log")
    try:
        wait_for(
            lambda: Owner("x").client.get("/api/info").status_code == 401, 120, "the sim server"
        )
        owner = Owner((work / "sim/owner-token").read_text().strip())
        (work / "fake_agent.py").write_text(FAKE_AGENT)
        cli_agent = {
            "mode": "cli",
            "cli": {"command": [sys.executable, str(work / "fake_agent.py"), "reverse"]},
        }
        api_agent = {
            "mode": "api",
            "api": {
                "provider": "openai",
                "model": "stub",
                "base_url": "http://127.0.0.1:4180/v1",
                "key_env": "STUB_KEY",
            },
        }
        set_up_miner(work, "cli-miner", tokens["cli-miner"], cli_agent)
        api_clone = set_up_miner(work, "api-miner", tokens["api-miner"], api_agent)
        number = open_round(owner)["number"]
        assert "pushed" in agent_miner(work, "cli-miner", "round")
        with serving(4180) as stub:
            stub.script = recording_steps(api_clone, work / "recipe", "rotate")
            assert "pushed" in agent_miner(work, "api-miner", "round")
        checked = [
            m["content"] for s in stub.seen for m in s.body["messages"] if m["role"] == "tool"
        ]
        assert any(c.startswith("Check passed") for c in checked), checked
        owner.post("/api/owner/rounds/close?project=pdf-toolkit")
        wait_for(lambda: owner.round_done(number), 7200, f"round {number} to finish")
        rows = submissions(owner, number)
        assert (rows["api-miner"]["rank"], rows["api-miner"]["merged"]) == (1, 1)
        assert (rows["cli-miner"]["status"], rows["cli-miner"]["rank"]) == ("scored", 2)
        report = owner.get(f"/api/submissions/{rows['api-miner']['id']}")["report"]
        assert [f["id"] for f in report["score"]["features"]] == ["pdf.workspace", "pdf.rotate"]
    finally:
        server.stop()
