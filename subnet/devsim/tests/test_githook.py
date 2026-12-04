import os
import subprocess
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from devsim.tests.sim_fixture import GIT
from openware_devsim.githook import refusals
from openware_devsim.settings import Settings

NOW = datetime(2026, 1, 1, tzinfo=UTC)
OPEN = {
    "OPENWARE_DEVSIM_HTTP": "1",
    "OPENWARE_DEVSIM_MINER": "pc",
    "OPENWARE_DEVSIM_ROUNDS": f"pdf-toolkit={(NOW + timedelta(minutes=5)).isoformat()}",
    "OPENWARE_DEVSIM_PROJECTS": "pdf-toolkit,audio-editor",
}


def line(ref: str) -> str:
    return f"{'0' * 40} {'1' * 40} {ref}"


def test_own_namespace_is_accepted() -> None:
    assert refusals([line("refs/heads/miners/pc/pdf-toolkit")], OPEN, NOW) == []


@pytest.mark.parametrize(
    "ref",
    [
        "refs/heads/miners/other/pdf-toolkit",
        "refs/heads/staging",
        "refs/tags/v1",
        "refs/heads/miners/pc/unknown",
        "refs/heads/miners/pc/pdf-toolkit/extra",
    ],
)
def test_other_refs_are_refused(ref: str) -> None:
    assert refusals([line(ref)], OPEN, NOW)


def test_owner_tokens_and_closed_rounds_are_refused() -> None:
    ref = "refs/heads/miners/pc/pdf-toolkit"
    assert refusals([line(ref)], OPEN | {"OPENWARE_DEVSIM_MINER": ""}, NOW) == [
        "Only miner tokens can push"
    ]
    late = OPEN | {
        "OPENWARE_DEVSIM_ROUNDS": f"pdf-toolkit={(NOW - timedelta(seconds=1)).isoformat()}"
    }
    assert refusals([line(ref)], late, NOW) == [
        f"{ref}: pdf-toolkit has no open round; wait for its next round"
    ]
    assert refusals([line(ref)], OPEN | {"OPENWARE_DEVSIM_ROUNDS": ""}, NOW)


def test_each_project_takes_pushes_only_while_its_own_round_is_open() -> None:
    audio = "refs/heads/miners/pc/audio-editor"
    assert refusals([line(audio)], OPEN, NOW) == [
        f"{audio}: audio-editor has no open round; wait for its next round"
    ]
    both = OPEN | {
        "OPENWARE_DEVSIM_ROUNDS": f"{OPEN['OPENWARE_DEVSIM_ROUNDS']},audio-editor={(NOW + timedelta(minutes=1)).isoformat()}"
    }
    assert refusals([line(audio), line("refs/heads/miners/pc/pdf-toolkit")], both, NOW) == []


def _push(clone: Path, ref: str, env: dict[str, str]) -> subprocess.CompletedProcess[str]:
    environment = os.environ | {"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_NOSYSTEM": "1"} | env
    return subprocess.run(
        [*GIT, "push", "-q", "origin", f"HEAD:{ref}"],
        cwd=clone,
        env=environment,
        capture_output=True,
        text=True,
        check=False,
    )


def test_the_installed_hook_enforces_the_rules_on_a_real_push(
    settings: Settings, tmp_path: Path
) -> None:
    clone = tmp_path / "clone"
    subprocess.run(
        [*GIT, "clone", "-q", "--branch", "staging", str(settings.repo), str(clone)], check=True
    )
    (clone / "tools/pdf-toolkit/change.ts").write_text("export const x = 1;\n")
    subprocess.run([*GIT, "add", "-A"], cwd=clone, check=True)
    subprocess.run([*GIT, "commit", "-qm", "change"], cwd=clone, check=True)
    closes = (datetime.now(UTC) + timedelta(minutes=5)).isoformat()
    env = {
        "OPENWARE_DEVSIM_HTTP": "1",
        "OPENWARE_DEVSIM_MINER": "pc",
        "OPENWARE_DEVSIM_ROUNDS": f"pdf-toolkit={closes}",
        "OPENWARE_DEVSIM_PROJECTS": "pdf-toolkit",
    }
    assert _push(clone, "refs/heads/miners/pc/pdf-toolkit", env).returncode == 0
    refused = _push(clone, "refs/heads/miners/other/pdf-toolkit", env)
    assert (
        refused.returncode != 0 and "push to refs/heads/miners/pc/<project> only" in refused.stderr
    )
    assert _push(clone, "refs/heads/staging", env).returncode != 0
    (clone / "tools/pdf-toolkit/change.ts").write_text("export const x = 2;\n")
    subprocess.run([*GIT, "commit", "-qam", "later"], cwd=clone, check=True)
    late = env | {"OPENWARE_DEVSIM_ROUNDS": f"pdf-toolkit={datetime.now(UTC).isoformat()}"}
    refused = _push(clone, "refs/heads/miners/pc/pdf-toolkit", late)
    assert "pdf-toolkit has no open round" in refused.stderr


def test_local_pushes_from_the_server_itself_are_not_checked(
    settings: Settings, tmp_path: Path
) -> None:
    clone = tmp_path / "clone"
    subprocess.run(
        [*GIT, "clone", "-q", "--branch", "staging", str(settings.repo), str(clone)], check=True
    )
    subprocess.run([*GIT, "commit", "-q", "--allow-empty", "-m", "merge"], cwd=clone, check=True)
    assert _push(clone, "refs/heads/staging", {}).returncode == 0
