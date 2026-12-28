"""Phase 6 exit criteria on a local chain, following the guides as written:

- a validator and a miner set up from docs/guides alone and complete rounds;
- a validator image update rolls out through the updater with an owner-signed digest;
- a bug listed in the spec is fixed by a submission and closed by its merge.

The owner stack starts from subnet/deploy/owner with its blobs in an S3-compatible store, and the
validator from subnet/deploy/validator. The command blocks the guides mark with `<!-- test: name -->`
run as written; the test supplies only what a reader would type: a value for each `<placeholder>`
a block names, the values in .env, and the miner's and the owner's settings, which it sets as
variables where the guides put them in subnet/.env.local (variables take precedence over that
file). The harness runs with scripted evidence, and the security review with a scripted model, so no
tool builds, browsers or model calls run. Run with `uv run pytest -m e2e e2e/test_operations.py -s`;
it builds the subnet image twice.
"""

import json
import os
import re
import shlex
import shutil
import subprocess
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import partial
from pathlib import Path
from typing import Any

import httpx
import pytest
from bittensor import Wallet, sp_core, storage

from e2e import waiting
from e2e.scenario import ROOT, build_operations_repo, change_files, write_evidence
from openware_chain.chain import Chain
from openware_chain.keys import dev_keys
from openware_chain.localnet import bootstrap, wait_for_permits

pytestmark = pytest.mark.e2e

HERE = Path(__file__).resolve().parent
GUIDES = ROOT / "docs/guides"
INFRA = ["docker", "compose", "-f", str(HERE / "docker-compose.operations.yml")]
CHAIN_URL = "ws://127.0.0.1:9944"
COORDINATOR_URL = "http://127.0.0.1:8000"
REGISTRY = "localhost:5555"
ADMIN_TOKEN = "operations-admin"  # noqa: S105 - a local test token
BUG = "example.convert.bug-empty-input"
SUBMIT_SECONDS = 35.0
"""What a round must have left when `miner submit` starts: the command stops when its
uploads leave less than 20 s, and the rounds here are 45 s long."""
NETWORK_OVERRIDE = """networks:
  default:
    name: openware-operations
    external: true
"""


READER_ENV = {k: v for k, v in os.environ.items() if k != "VIRTUAL_ENV"}


def guide_block(guide: str, name: str) -> str:
    text = (GUIDES / guide).read_text()
    found = re.search(rf"<!-- test: {name} -->\n```sh\n(.*?)```", text, re.DOTALL)
    assert found, f"{guide} has no block marked test: {name}"
    return found.group(1)


def filled(guide: str, name: str, fill: dict[str, str]) -> str:
    """The guide's block with each `<placeholder>` replaced by its value. The block must name every
    placeholder in `fill` and no other, so the guide and this test cannot drift apart."""
    script = guide_block(guide, name)
    for placeholder, value in fill.items():
        assert f"<{placeholder}>" in script, f"{guide} {name} names no <{placeholder}>"
        assert shlex.quote(value) == value, f"{value} would need quoting in {guide} {name}"
        script = script.replace(f"<{placeholder}>", value)
    left = re.findall(r"<[a-z][a-z ]*>", script)
    assert not left, f"{guide} {name}: no value for {left}"
    return script


def run_block(
    guide: str,
    name: str,
    cwd: Path,
    env: dict[str, str],
    fill: dict[str, str] | None = None,
    timeout: float = 900,
) -> str:
    result = subprocess.run(
        ["bash", "-euo", "pipefail", "-c", filled(guide, name, fill or {})],
        cwd=cwd, env=READER_ENV | env, capture_output=True, text=True, check=False,
        timeout=timeout,
    )  # fmt: skip
    assert result.returncode == 0, (
        f"{guide} {name}:\n{result.stdout[-3000:]}\n{result.stderr[-3000:]}"
    )
    return result.stdout


def project_name(directory: Path) -> str:
    """A Compose project of the test's own. Under the deployment files' own names, it would take
    over a real deployment on this machine and remove its database at the end."""
    return f"openware-operations-{directory.name}"


def fill_env(example: Path, values: dict[str, str], local_only: dict[str, str]) -> set[str]:
    """Writes .env next to `example` with a value for every key it lists, as a reader would, plus
    settings that only a local chain needs. Returns the keys .env.example lists."""
    keys = {
        line.split("=", 1)[0]
        for line in example.read_text().splitlines()
        if re.match(r"^[A-Z0-9_]+=", line)
    }
    assert keys == set(values), f"Unexpected or missing values: {keys ^ set(values)}"
    own = {"COMPOSE_PROJECT_NAME": project_name(example.parent)}
    lines = [f"{key}={value}" for key, value in {**values, **local_only, **own}.items()]
    (example.parent / ".env").write_text("\n".join(lines) + "\n")
    return keys


def guide_variables(guide: str) -> set[str]:
    """The OPENWARE_ variables named in the guide's .env table."""
    table = guide_block_table(guide)
    return set(re.findall(r"`(OPENWARE_[A-Z0-9_]+)`", table))


def guide_block_table(guide: str) -> str:
    text = (GUIDES / guide).read_text()
    start = text.index("| Variable | Holds |")
    return text[start : text.index("\n\n", start)]


def write_wallet(path: Path, name: str, hotkey: str, uri: str) -> None:
    wallet = Wallet(name, hotkey, str(path))
    for keyfile, key_uri in (
        (wallet.coldkey_file, uri),
        (wallet.coldkeypub_file, uri),
        (wallet.hotkey_file, f"{uri}//hot"),
        (wallet.hotkeypub_file, f"{uri}//hot"),
    ):
        keyfile.set_keypair(sp_core.Keypair.create_from_uri(key_uri), encrypt=False, overwrite=True)


# What a check meets while a service is starting or a record is not written yet.
wait_for = partial(
    waiting.wait_for,
    retry_on=(httpx.HTTPError, KeyError, StopIteration, subprocess.CalledProcessError),
)


def get(path: str) -> Any:
    response = httpx.get(f"{COORDINATOR_URL}{path}", timeout=10)
    response.raise_for_status()
    return response.json()


def seconds_left() -> float:
    closes = datetime.fromisoformat(get("/v1/rounds/current")["closes_at"])
    return (closes - datetime.now(UTC)).total_seconds()


def compose(directory: Path, *args: str) -> str:
    return subprocess.run(
        ["docker", "compose", *args], cwd=directory, capture_output=True, text=True, check=True
    ).stdout


def rpc_ready() -> bool:
    body = {"id": 1, "jsonrpc": "2.0", "method": "system_health"}
    return httpx.post(CHAIN_URL.replace("ws", "http"), json=body, timeout=2).status_code == 200


@dataclass
class Deployment:
    root: Path
    public: Path
    netuid: int

    @property
    def owner_work(self) -> Path:
        return self.root / "owner-work"

    @property
    def owner_dir(self) -> Path:
        return self.root / "owner"

    @property
    def owner_data(self) -> Path:
        return self.root / "owner-data"

    @property
    def validator_dir(self) -> Path:
        return self.root / "validator"

    @property
    def validator_data(self) -> Path:
        return self.root / "validator-data"


@pytest.fixture(scope="module")
def deployment(tmp_path_factory: pytest.TempPathFactory) -> Iterator[Deployment]:
    root = tmp_path_factory.mktemp("operations")
    public, _ = build_operations_repo(root / "public")
    subprocess.run([*INFRA, "down", "-v", "--remove-orphans"], check=True, capture_output=True)
    subprocess.run([*INFRA, "up", "-d"], check=True, capture_output=True)
    deployment: Deployment | None = None
    try:
        wait_for(rpc_ready, 180, "the local chain", every=1)
        subnet = bootstrap(CHAIN_URL, "//Owner", ["//V1"], ["//M1"])
        wait_for_permits(Chain(CHAIN_URL, subnet.netuid), subnet.validators)
        deployment = Deployment(root, public, subnet.netuid)
        yield deployment
    finally:
        for directory in (root / "validator", root / "owner"):
            if (directory / "docker-compose.yml").is_file():
                own = ["docker", "compose", "--project-name", project_name(directory)]
                logs = subprocess.run([*own, "logs", "--no-color"], cwd=directory,
                                      capture_output=True, text=True, check=False)  # fmt: skip
                (root / f"{directory.name}.log").write_text(logs.stdout + logs.stderr)
                if os.environ.get("OPENWARE_E2E_KEEP") != "1":
                    subprocess.run([*own, "down", "-v", "--remove-orphans"],
                                   cwd=directory, capture_output=True, check=False)  # fmt: skip
        if os.environ.get("OPENWARE_E2E_KEEP") != "1":
            subprocess.run(
                [*INFRA, "down", "-v", "--remove-orphans"], capture_output=True, check=False
            )


OWNER_ENV = {
    "OPENWARE_OWNER_DEV_URI": "//Owner",
    "OPENWARE_COORDINATOR_URL": COORDINATOR_URL,
    "OPENWARE_ADMIN_TOKEN": ADMIN_TOKEN,
}


def build_image(d: Deployment, version: str) -> str:
    """The owner builds and pushes an image, following the operations guide. Returns its digest."""
    fill = {"registry": REGISTRY, "version": version}
    run_block("operations.md", "owner-image", d.owner_work, {}, fill, timeout=1800)
    return (d.owner_work / "image.txt").read_text().strip()


def publish_image(d: Deployment, image: str) -> None:
    run_block("operations.md", "owner-sign", d.owner_work, OWNER_ENV)
    assert get("/v1/image")["image"] == image


def start_owner(d: Deployment, image: str) -> None:
    shutil.copytree(d.owner_work / "subnet/deploy/owner", d.owner_dir)
    d.owner_data.mkdir()
    write_evidence(d.owner_data / "evidence.json")
    (d.owner_data / "audit-model.json").write_text(json.dumps({"audit": {"findings": []}}))
    write_wallet(d.root / "owner-wallets", "owner", "coordinator", "//Owner")
    fill_env(
        d.owner_dir / ".env.example",
        {
            "OPENWARE_IMAGE": image,
            "OPENWARE_DATA_DIR": str(d.owner_data),
            "OPENWARE_POSTGRES_PASSWORD": "operations-postgres",
            "OPENWARE_CHAIN_URL": "ws://chain:9944",
            "OPENWARE_NETUID": str(d.netuid),
            "OPENWARE_INDEXER_START_BLOCK": "-1",
            "OPENWARE_WALLET_DIR": str(d.root / "owner-wallets"),
            "OPENWARE_COORDINATOR_WALLET_NAME": "owner",
            "OPENWARE_COORDINATOR_WALLET_HOTKEY": "coordinator",
            "OPENWARE_PUBLIC_REMOTE": str(d.public),
            "OPENWARE_ADMIN_TOKEN": ADMIN_TOKEN,
            "OPENWARE_MIN_VALIDATOR_STAKE": "100",
            "OPENWARE_S3_ENDPOINT": "s3:9000",
            "OPENWARE_S3_BUCKET": "openware-blobs",
            "OPENWARE_BACKUP_BUCKET": "openware-backups",
            "OPENWARE_S3_ACCESS_KEY": "openwareaccess",
            "OPENWARE_S3_SECRET_KEY": "openwaresecret",
            "OPENWARE_S3_REGION": "",
            "OPENWARE_S3_SECURE": "false",
            "OPENWARE_RELEASE_API": "",
            "OPENWARE_RELEASE_TOKEN": "",
        },
        local_only={
            "OPENWARE_EVIDENCE_SCRIPT": str(d.owner_data / "evidence.json"),
            "OPENWARE_MODEL_FAKE": str(d.owner_data / "audit-model.json"),
        },
    )
    mount = f"      - {d.public}:{d.public}\n"
    (d.owner_dir / "docker-compose.override.yml").write_text(
        f"services:\n  coordinator:\n    volumes:\n{mount}" + NETWORK_OVERRIDE
    )
    fill = {
        "repository URL": str(d.public),
        "data directory": str(d.owner_data),
        "deployment directory": str(d.owner_dir),
    }
    run_block("operations.md", "owner-start", d.root, {}, fill)
    wait_for(lambda: get("/v1/rounds/current"), 300, "the coordinator")


def start_validator(d: Deployment, image: str) -> None:
    home = d.root / "validator-home"
    home.mkdir()
    fill = {
        "repository URL": str(d.public),
        "deployment directory": str(d.validator_dir),
        "data directory": str(d.validator_data),
    }
    run_block("validator.md", "validator-install", home, {}, fill)
    write_evidence(d.validator_data / "evidence.json")
    write_wallet(d.root / "validator-wallets", "validator", "default", "//V1")
    listed = fill_env(
        d.validator_dir / ".env",
        {
            "OPENWARE_IMAGE": image,
            "OPENWARE_DEPLOY_DIR": str(d.validator_dir),
            "OPENWARE_DATA_DIR": str(d.validator_data),
            "OPENWARE_CHAIN_URL": "ws://chain:9944",
            "OPENWARE_NETUID": str(d.netuid),
            "OPENWARE_COORDINATOR_URL": "http://coordinator:8000",
            "OPENWARE_REPO_URL": str(d.public),
            "OPENWARE_WALLET_DIR": str(d.root / "validator-wallets"),
            "OPENWARE_VALIDATOR_WALLET_NAME": "validator",
            "OPENWARE_VALIDATOR_WALLET_HOTKEY": "default",
        },
        local_only={"OPENWARE_EVIDENCE_SCRIPT": str(d.validator_data / "evidence.json")},
    )
    assert guide_variables("validator.md") == listed
    mount = f"      - {d.public}:{d.public}\n"
    (d.validator_dir / "docker-compose.override.yml").write_text(
        f"services:\n  validator:\n    volumes:\n{mount}" + NETWORK_OVERRIDE
    )
    deployed = {"deployment directory": str(d.validator_dir)}
    run_block("validator.md", "validator-start", home, {}, deployed)


def validator_image(d: Deployment) -> str:
    container = compose(d.validator_dir, "ps", "--quiet", "validator").strip()
    return subprocess.run(
        ["docker", "inspect", "--format", "{{.Config.Image}}", container],
        capture_output=True, text=True, check=True,
    ).stdout.strip()  # fmt: skip


def reported_round(validator: str, after: int) -> int | None:
    """The first finalized round after `after` that holds a report from `validator`."""
    for summary in sorted(get("/v1/rounds?status=finalized&limit=50"), key=lambda r: r["number"]):
        number = summary["number"]
        if number > after and any(
            r["validator"] == validator for r in get(f"/v1/rounds/{number}/reports")
        ):
            return int(number)
    return None


def assert_no_report_errors() -> None:
    """Fails at once when a validator could not evaluate a submission, instead of waiting it out."""
    for summary in get("/v1/rounds?status=finalized&limit=50"):
        for posted in get(f"/v1/rounds/{summary['number']}/reports"):
            error = posted["report"].get("error")
            assert posted["report"]["status"] != "error", (
                f"round {summary['number']}: {error['code']}: {error['message']}"
            )


def miner_env(home: Path, netuid: int) -> dict[str, str]:
    return {
        "HOME": str(home),
        "UV_CACHE_DIR": os.environ.get("UV_CACHE_DIR", str(Path.home() / ".cache/uv")),
        "OPENWARE_COORDINATOR_URL": COORDINATOR_URL,
        "OPENWARE_CHAIN_URL": CHAIN_URL,
        "OPENWARE_MINER_WALLET_NAME": "miner",
        "OPENWARE_MINER_WALLET_HOTKEY": "default",
        "OPENWARE_NETUID": str(netuid),
    }


def fix_bug(d: Deployment) -> None:
    """A miner sets up and fixes the spec bug, following the miner guide."""
    home = d.root / "miner-home"
    home.mkdir()
    env = miner_env(home, d.netuid)
    run_block("miner.md", "miner-install", home, env, {"repository URL": str(d.public)})
    checkout = home / "openware"
    write_wallet(home / ".bittensor/wallets", "miner", "default", "//M1")
    listing = run_block("miner.md", "miner-spec", checkout / "subnet", env)
    assert f"open  {BUG}" in listing
    files, _ = change_files("example", "convert", [BUG], "M1-bug", "")
    for path, lines in files.items():
        (checkout / path).parent.mkdir(parents=True, exist_ok=True)
        (checkout / path).write_text("\n".join(lines))
    wait_for(lambda: seconds_left() > SUBMIT_SECONDS, 300, "a round with time to submit", every=1)
    run_block("miner.md", "miner-submit", checkout / "subnet", env, {"project": "example"})

    def fixed() -> bool:
        assert_no_report_errors()
        bugs = get("/v1/spec")["projects"]["example"]["bugs"]
        return bool(next(b for b in bugs if b["id"] == BUG)["fixed"])

    wait_for(fixed, 900, "the bug fix to merge", every=5)
    merge = next(r for r in get("/v1/ledger?limit=10000") if r["kind"] == "merge")
    assert merge["body"]["bugs"] == [BUG]
    assert merge["body"]["hotkey"] == dev_keys("//M1").hotkey_ss58
    status = run_block("miner.md", "miner-status", checkout / "subnet", env)
    assert "merged" in status


def weights_set(validator: str, netuid: int) -> dict[int, int]:
    chain = Chain(CHAIN_URL, netuid)
    uid = next(n.uid for n in chain.neurons() if n.hotkey == validator)
    return {k: v for k, v in chain.weights_of(uid).items() if v}


def weights_set_since(validator: str, netuid: int, block: int) -> bool:
    """Whether `validator` set weights after `block`: rounds without submissions have no reports,
    so weights show that a validator is still working."""
    chain = Chain(CHAIN_URL, netuid)
    uid = next(n.uid for n in chain.neurons() if n.hotkey == validator)
    return int(chain.client.query(storage.SubtensorModule.LastUpdate, [netuid])[uid]) > block


def test_operations_follow_the_guides(deployment: Deployment) -> None:
    d = deployment
    subprocess.run(["git", "clone", "--quiet", str(d.public), str(d.owner_work)], check=True)
    first = build_image(d, "1")
    start_owner(d, first)
    publish_image(d, first)

    start_validator(d, first)
    validator = dev_keys("//V1").hotkey_ss58
    wait_for(lambda: validator_image(d) == first, 120, "the validator on the first image")
    fix_bug(d)
    wait_for(lambda: reported_round(validator, -1), 600, "a round with the validator's report")
    wait_for(lambda: weights_set(validator, d.netuid), 600, "the validator's weights", every=5)

    marker = d.owner_work / "subnet/updater/src/openware_updater/__init__.py"
    marker.write_text(marker.read_text() + "# second release\n")
    second = build_image(d, "2")
    assert second != first
    publish_image(d, second)
    wait_for(lambda: validator_image(d) == second, 300, "the updater to roll out the signed image")
    applied = json.loads((d.validator_data / "updater/applied.json").read_text())
    assert applied["image"] == second and applied["signer"] == dev_keys("//Owner").hotkey_ss58
    rolled_out = Chain(CHAIN_URL, d.netuid).finalized_block()
    wait_for(
        lambda: weights_set_since(validator, d.netuid, rolled_out),
        600,
        "weights from the updated validator",
        every=5,
    )
