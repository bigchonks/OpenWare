"""Phase 5 exit criteria on a local chain: a merge reaches local staging with no manual step and the
updated tool loads in the shell; once the coordinator's security review passes the new build, a
scheduled promotion moves staging to production; a rollback
restores the previous production in one step.

Run with `uv run pytest -m full e2e/test_platform.py -s`. It runs the full harness for one merge,
beside the platform's site and tools Workers and the release service under Cloudflare's local
runtime, and the releaser; it is for phase
sign-off. It needs Node, the repository's node_modules and Playwright's Chromium on this machine.
"""

import os
import subprocess
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest

from e2e.scenario import ROOT
from e2e.stack import COORDINATOR_URL, PLATFORM_URL, RELEASE_URL, Stack, running
from e2e.test_full_loop import open_criteria, settled_round, submit_step
from e2e.waiting import wait_for
from openware_chain.coordinator_client import CoordinatorClient
from openware_chain.keys import dev_keys

pytestmark = pytest.mark.full
TOOL = "pdf-toolkit"
RELEASE_ADMIN = {"authorization": "Bearer e2e-release"}
HOSTS = {"staging": "staging.app.localhost:4173", "production": "app.localhost:4173"}


@pytest.fixture(scope="module")
def stack(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Stack]:
    subprocess.run(["pnpm", "--filter", "@openware/shell", "build"], cwd=ROOT, check=True)
    with running(tmp_path_factory.mktemp("platform"), full=True, platform=True) as started:
        yield started


def release(environment: str) -> dict[str, Any] | None:
    """The release the environment's shell reads, as a browser on that host would get it."""
    response = httpx.get(
        f"{PLATFORM_URL}/releases/current.json", headers={"host": HOSTS[environment]}, timeout=10
    )
    response.raise_for_status()
    current: dict[str, Any] | None = response.json()["release"]
    return current


def build_of(current: dict[str, Any] | None, tool: str) -> str | None:
    return next((t["build"] for t in (current or {}).get("tools", []) if t["id"] == tool), None)


def release_admin(path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
    response = httpx.post(
        f"{RELEASE_URL}/admin{path}", json=body, headers=RELEASE_ADMIN, timeout=60
    )
    assert response.status_code == 200, response.text
    result: dict[str, Any] = response.json()
    return result


def staging_at(commit: str) -> dict[str, Any] | None:
    current = release("staging")
    return current if current is not None and current["commit"] == commit else None


def merge_one_change(stack: Stack) -> str:
    """Submits one real PDF toolkit change and waits until it is merged. Returns the new main."""
    client = CoordinatorClient(COORDINATOR_URL)
    stack.chain.burn_alpha(dev_keys("//M1"), 2_000_000_000)
    wait_for(lambda: settled_round(client, 0), 3600, "a settled round", every=5)
    base = client.get("/v1/info")["main_commit"]
    submit_step(stack, {"//M1": ["rotate"]}, base, open_criteria(client))
    return str(
        wait_for(
            lambda: (main := client.get("/v1/info")["main_commit"]) != base and main,
            3600,
            "the change to merge",
            every=5,
        )
    )


def shell_loads(environment: str, build: str) -> None:
    env = {
        **os.environ,
        "OPENWARE_SHELL_URL": f"http://{HOSTS[environment]}",
        "OPENWARE_EXPECT_TOOL": TOOL,
        "OPENWARE_EXPECT_BUILD": build,
    }
    config = "tests/platform/playwright.loop.config.ts"
    result = subprocess.run(
        ["npx", "playwright", "test", "-c", config],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stdout[-3000:] + result.stderr[-2000:]


def review_passed() -> bool:
    """Whether the coordinator's security review let the tool's staging build go to production."""
    state = httpx.get(f"{RELEASE_URL}/admin/state", headers=RELEASE_ADMIN, timeout=30).json()
    review = (state.get("reviews") or {}).get(TOOL)
    return review is not None and review["verdict"] == "passed"


def scheduled_time() -> int:
    """09:00 UTC today, in the default promotion schedule, in epoch milliseconds."""
    now = datetime.now(UTC)
    return int(now.replace(hour=9, minute=0, second=0, microsecond=0).timestamp() * 1000)


def test_merges_reach_staging_promote_and_roll_back(stack: Stack) -> None:
    first = wait_for(lambda: staging_at(stack.base), 1800, "the base release on staging", every=5)
    release_admin("/promote")
    before = release("production")
    assert before is not None and before["from"] == first["id"]

    main = merge_one_change(stack)
    staged = wait_for(lambda: staging_at(main), 1800, "the merge on staging", every=5)
    new_build = build_of(staged, TOOL)
    assert new_build is not None and new_build != build_of(first, TOOL)
    assert build_of(release("production"), TOOL) == build_of(first, TOOL)
    shell_loads("staging", new_build)

    wait_for(review_passed, 300, "the staging review", every=5)
    scheduled = httpx.get(
        f"{RELEASE_URL}/cdn-cgi/local/scheduled", params={"time": scheduled_time()}, timeout=30
    )
    assert scheduled.status_code == 200
    promoted = release("production")
    assert promoted is not None and promoted["from"] == staged["id"]
    shell_loads("production", new_build)

    release_admin("/environments/production/rollback", {})
    restored = release("production")
    assert restored is not None and restored["id"] == before["id"]
    assert build_of(restored, TOOL) == build_of(first, TOOL)
