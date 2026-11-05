"""Starts and stops the docker-compose stack for the end-to-end tests."""

import json
import os
import shutil
import subprocess
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

import httpx

from e2e.scenario import ROOT, build_full_repo, build_repo, write_evidence
from suite_chain.chain import Chain
from suite_chain.localnet import LocalSubnet, bootstrap, wait_for_permits
from suite_harness.sandbox.image import ensure_image, image_tag

HERE = Path(__file__).resolve().parent
COMPOSE = ["docker", "compose", "-f", str(HERE / "docker-compose.yml")]
FULL = ["-f", str(HERE / "docker-compose.full.yml")]
PLATFORM = ["-f", str(HERE / "docker-compose.platform.yml")]
ENV = ["--env-file", str(HERE / ".env")]
CHAIN_URL = "ws://127.0.0.1:9944"
COORDINATOR_URL = "http://127.0.0.1:8000"
PLATFORM_URL = "http://127.0.0.1:4173"
RELEASE_URL = "http://127.0.0.1:4176"
VALIDATORS = ["//V1", "//V2"]
MINERS = ["//M1", "//M2", "//M3"]


@dataclass(frozen=True)
class Stack:
    subnet: LocalSubnet
    scenario: Path
    base: str

    @property
    def chain(self) -> Chain:
        return Chain(CHAIN_URL, self.subnet.netuid)


def _command(full: bool, platform: bool) -> list[str]:
    return [*COMPOSE, *(FULL if full else []), *(PLATFORM if platform else []), *ENV]


def _write_env(scenario: Path, netuid: int, start_block: int) -> None:
    (HERE / ".env").write_text(
        f"SCENARIO_DIR={scenario}\nNETUID={netuid}\nSTART_BLOCK={start_block}\n"
        f"HARNESS_DIR={scenario / 'harness'}\nREPO_ROOT={ROOT}\nSANDBOX_IMAGE={image_tag(ROOT)}\n"
    )


def _remove_sandboxes(harness: Path) -> None:
    """Sandbox containers and networks that services stopped mid-evaluation left behind."""
    listed = subprocess.run(
        ["docker", "ps", "-aq", "--filter", "label=suite-harness=1"],
        capture_output=True, text=True, check=False,
    ).stdout.split()  # fmt: skip
    for container in listed:
        mounts = subprocess.run(
            ["docker", "inspect", "--format", "{{range .Mounts}}{{.Source}} {{end}}", container],
            capture_output=True, text=True, check=False,
        ).stdout  # fmt: skip
        if str(harness) in mounts:
            subprocess.run(["docker", "rm", "--force", container], capture_output=True, check=False)
    networks = subprocess.run(
        ["docker", "network", "ls", "-q", "--filter", "label=suite-harness=1"],
        capture_output=True, text=True, check=False,
    ).stdout.split()  # fmt: skip
    for network in networks:
        subprocess.run(["docker", "network", "rm", network], capture_output=True, check=False)


def _wait(check: object, timeout: float, what: str) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            if check():  # type: ignore[operator]
                return
        except Exception:  # noqa: S110 - the service is still starting
            pass
        time.sleep(1)
    raise TimeoutError(f"{what} did not become ready")


def _rpc_ready() -> bool:
    body = {"id": 1, "jsonrpc": "2.0", "method": "system_health"}
    return httpx.post(CHAIN_URL.replace("ws", "http"), json=body, timeout=2).status_code == 200


@contextmanager
def running(scenario: Path, full: bool = False, platform: bool = False) -> Iterator[Stack]:
    """The whole stack on a fresh chain. Set SUITE_E2E_KEEP=1 to leave it running afterwards.

    `full` runs the real harness, with simulated miners' real changes, instead of scripted evidence.
    `platform` adds the site and tools Workers and the releaser; it needs `full` and a built shell.
    """
    command = _command(full, platform)

    def compose(*args: str) -> None:
        subprocess.run([*command, *args], check=True, cwd=HERE)

    if full:
        _bare, base = build_full_repo(scenario / "repo")
        shutil.copyfile(HERE / "model-script.json", scenario / "model-script.json")
        (scenario / "harness").mkdir()
        ensure_image(ROOT)
    else:
        _bare, base = build_repo(scenario / "repo")
        write_evidence(scenario / "evidence.json")
    _write_env(scenario, 0, 0)
    compose("down", "-v", "--remove-orphans")
    compose("build", "coordinator")
    compose("up", "-d", "chain", "postgres")
    try:
        _wait(_rpc_ready, 180, "The local chain")
        start = Chain(CHAIN_URL, 0).finalized_block()
        subnet = bootstrap(CHAIN_URL, "//Owner", VALIDATORS, MINERS)
        _write_env(scenario, subnet.netuid, start)
        compose("up", "-d", "indexer", *(["platform"] if platform else []))
        wait_for_permits(Chain(CHAIN_URL, subnet.netuid), subnet.validators)
        (scenario / "subnet.json").write_text(json.dumps(subnet.to_json()))
        compose(
            "up", "-d", *(["model"] if full else []), "coordinator", "validator-1", "validator-2"
        )
        _wait(
            lambda: httpx.get(f"{COORDINATOR_URL}/v1/rounds/current", timeout=2).status_code == 200,
            120,
            "The coordinator",
        )
        if platform:
            _wait(
                lambda: httpx.get("http://127.0.0.1:4174/health", timeout=2).is_success,
                180,
                "The platform",
            )
            compose("up", "-d", "releaser")
        yield Stack(subnet, scenario, base)
    finally:
        if os.environ.get("SUITE_E2E_KEEP") != "1":
            subprocess.run([*command, "logs", "--no-color"], cwd=HERE,
                           stdout=(scenario / "services.log").open("w"), stderr=subprocess.STDOUT, check=False)  # fmt: skip
            compose("down", "-v", "--remove-orphans")
            if full:
                _remove_sandboxes(scenario / "harness")
