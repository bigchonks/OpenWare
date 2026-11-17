import hashlib
import json
import shutil
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from suite_harness.gates.build import sandbox_limits
from suite_harness.model.config import ModelConfig
from suite_harness.sandbox.docker import OWNER_LABEL, Container, Limits, Mount, docker, extract
from suite_harness.sandbox.trees import Tree
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.scoring import Scoring
from suite_shared.spec import Criterion

PROXY_PORT = 8080
SUBNET_SOURCE = Path(__file__).resolve().parents[4]
PACKAGES = ("shared/src", "harness/src")


def harness_source(cache: Path) -> Path:
    """The harness's Python packages, copied under the cache so the Docker daemon can mount them.

    Inside a validator container the installed code is not on the host, but the cache is.
    """
    files = sorted(
        path
        for package in PACKAGES
        for path in (SUBNET_SOURCE / package).rglob("*.py")
        if "__pycache__" not in path.parts
    )
    digest = hashlib.sha256()
    for path in files:
        digest.update(str(path.relative_to(SUBNET_SOURCE)).encode() + b"\0" + path.read_bytes())
    target = cache / "harness-source" / digest.hexdigest()[:16]
    if not (target / "ready").is_file():
        staging = target.with_name(f"{target.name}.{uuid.uuid4().hex[:8]}")
        for path in files:
            destination = staging / path.relative_to(SUBNET_SOURCE)
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, destination)
        (staging / "ready").write_text("")
        try:
            staging.rename(target)
        except OSError:
            shutil.rmtree(staging)
    return target


@contextmanager
def model_network(
    image: str, model: ModelConfig, max_requests: int, source: Path, work: Path, owner: str = ""
) -> Iterator[tuple[str, str]]:
    """An internal network whose only reachable host is the model proxy. Yields its URL and the network."""
    network = f"suite-net-{uuid.uuid4().hex[:10]}"
    proxy = f"suite-proxy-{uuid.uuid4().hex[:10]}"
    env = {
        "SUITE_MODEL_URL": model.url,
        "SUITE_MODEL": model.name,
        "SUITE_MODEL_API_KEY": model.api_key,
        "SUITE_MODEL_SETTINGS": json.dumps(model.settings),
        "PYTHONPATH": "/harness/shared/src:/harness/harness/src",
    }
    mounts = [Mount(source, "/harness")]
    if model.fake is not None:
        script = work / "model-script.json"
        script.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(model.fake, script)
        env["SUITE_MODEL_FAKE"] = "/fake/script.json"
        mounts.append(Mount(script, "/fake/script.json"))
    labels = ["--label", "suite-harness=1"]
    if owner:
        labels += ["--label", f"{OWNER_LABEL}={owner}"]
    docker("network", "create", "--internal", *labels, network)
    container = Container(
        image, Limits(512, 64, 1, 128), mounts=mounts, network=network, env=env, name=proxy,
        owner=owner,
    )  # fmt: skip
    try:
        container.start()
        if model.fake is None:
            docker("network", "connect", model.network, proxy)
        command = (
            f"python -m suite_harness.model.proxy --port {PROXY_PORT} --max-requests {max_requests}"
        )
        docker("exec", "--detach", proxy, "bash", "-c", command)
        yield f"http://{proxy}:{PROXY_PORT}/v1", network
    finally:
        container.stop()
        docker("network", "rm", network)


def run_agent(
    image: str,
    tree: Tree,
    scoring: Scoring,
    job: dict[str, Any],
    network: str,
    out: Path,
    source: Path,
    owner: str = "",
) -> dict[str, list[dict[str, Any]]]:
    """Runs every criterion `runs` times against the served candidate. Returns results by criterion id."""
    container = Container(
        image,
        sandbox_limits(scoring.limits),
        mounts=[*tree.mounts(), Mount(source, "/harness")],
        tmpfs=[tree.tmpfs()],
        network=network,
        env={"PYTHONPATH": "/harness/shared/src:/harness/harness/src"},
        owner=owner,
    )
    seconds = scoring.claims.agent_seconds * scoring.claims.agent_runs * len(job["criteria"]) + 300
    with container:
        copied = container.run(tree.copy_script(), timeout=600)
        if not copied.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_DOCKER, f"Cannot copy the workspace: {copied.output}"
            )
        script = f"""
cd {tree.path}
tests/harness/serve.sh 4173 4174
mkdir -p /w/agent
cat > /w/agent/job.json <<'JOB'
{json.dumps(job)}
JOB
python -m suite_harness.agent.run /w/agent/job.json /w/agent/out > /w/agent/log.txt 2>&1 || (tail -c 4000 /w/agent/log.txt; exit 1)
"""
        result = container.run(script, timeout=seconds)
        if not result.ok:
            raise HarnessError(
                ErrorCode.VALIDATOR_INTERNAL, f"The browser agent crashed: {result.output}"
            )
        extract(container.read_tree(["agent/out"], 128 * 1024 * 1024), out)
    results: dict[str, list[dict[str, Any]]] = json.loads(
        (out / "agent/out/results.json").read_text()
    )
    return results


def agent_job(
    criteria: list[Criterion], tool: str, model_url: str, scoring: Scoring, fixtures: str
) -> dict[str, Any]:
    return {
        "tool": tool,
        "base_url": "http://app.localhost:4173",
        "fixtures": fixtures,
        "model_url": model_url,
        "runs": scoring.claims.agent_runs,
        "seconds": scoring.claims.agent_seconds,
        "steps": scoring.claims.agent_steps,
        "criteria": [
            {"id": c.id, "given": c.given, "when": c.when, "then": c.then} for c in criteria
        ],
    }


def majority(runs: list[dict[str, Any]]) -> str:
    """pass when most runs pass, error when most runs could not reach the model, otherwise fail."""
    verdicts = [run["verdict"] for run in runs]
    for verdict in ("pass", "error"):
        if verdicts.count(verdict) * 2 > len(verdicts):
            return verdict
    return "fail"
