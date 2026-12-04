"""tests/harness/serve.sh in the sandbox image, with a stand-in for the platform's local server.
Run with `pytest -m docker`."""

import json
from pathlib import Path

import pytest

from openware_harness.sandbox import docker as sandbox
from openware_harness.sandbox.docker import Container, Limits
from openware_harness.sandbox.image import ensure_image
from openware_shared.repo import find_root

pytestmark = pytest.mark.docker
ROOT = find_root(Path(__file__))
# Records its options and answers on both ports, as services/platform/src/local/server.ts does.
SERVER = """
import { writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { parseArgs } from "node:util";
const port = { type: "string" };
const options = { "shell-port": port, "tools-port": port, accounts: port };
const { values } = parseArgs({ options });
writeFileSync(`/w/options-${values["shell-port"]}.json`, JSON.stringify(values));
for (const name of ["shell-port", "tools-port"]) {
	createServer((_, response) => response.end("ok")).listen(Number(values[name]), "127.0.0.1");
}
"""
SETUP = """
mkdir -p tests/harness services/platform/src/local
printf '%s' "$SERVE" > tests/harness/serve.sh
printf '%s' "$SERVER" > services/platform/src/local/server.ts
bash tests/harness/serve.sh 4173 4174
bash tests/harness/serve.sh 5173 5174
"""


PSQL = "/opt/postgres/bin/psql --host /tmp/postgres --username postgres --no-align --tuples-only"


def sql(container: Container, query: str, database: str = "postgres") -> str:
    return container.run(f'{PSQL} --command "{query}" {database}', 30).output.strip()


def test_each_shell_gets_its_own_database_as_a_uid_without_a_passwd_entry(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(sandbox, "sandbox_user", lambda: (4242, 4242))
    env = {"SERVE": (ROOT / "tests/harness/serve.sh").read_text(), "SERVER": SERVER}
    with Container(ensure_image(ROOT), Limits(1024, 64, 1, 256)) as container:
        setup = container.run(SETUP, 120, env)
        assert setup.ok, setup.output
        assert not container.run("getent passwd 4242", 30).ok
        databases = sql(container, "SELECT datname FROM pg_database").split()
        options = json.loads(container.read_file("options-4173.json"))
        data = container.run("stat -c '%u %a' /tmp/postgres/data", 30).output.split()
        host = container.run("getent hosts app.localhost", 30).output.split()
        postgres_over_tcp = container.run("exec 3<>/dev/tcp/127.0.0.1/5432", 30)
        sql(container, "CREATE TABLE left_over ()", "accounts_4173")
        again = container.run("bash tests/harness/serve.sh 4173 4174", 60)
        left_over = sql(container, "SELECT to_regclass('left_over')", "accounts_4173")
    assert {"accounts_4173", "accounts_5173"} <= set(databases)
    assert options["accounts"] == "postgres://postgres@localhost/accounts_4173?host=/tmp/postgres"
    assert data == ["4242", "700"]
    assert host[:2] == ["127.0.0.1", "app.localhost"]
    assert not postgres_over_tcp.ok
    assert again.ok and left_over == "", again.output
