import shutil
import socket
import subprocess
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import replace
from pathlib import Path
from typing import Any

import uvicorn
import yaml

from e2e.practice import practice_root
from e2e.scenario import full_copy
from e2e.waiting import wait_for
from openware_devsim import gitrepo
from openware_devsim.api import AppContext, create_app
from openware_devsim.auth import Auth, write_owner_token
from openware_devsim.settings import Settings
from openware_devsim.store import Store
from openware_devsim.worker import Operations
from openware_shared.repo import find_root

ROOT = find_root(Path(__file__))
PUSH_KB = 8 * 1024
"""The most a push to a test sim may send: small, so the test of a longer one stays small."""
GIT = [
    "git",
    "-c",
    "user.name=test",
    "-c",
    "user.email=test@localhost",
    "-c",
    "commit.gpgsign=false",
]
SPEC = {
    "project": "pdf-toolkit",
    "interface": ["One editor for one document at a time."],
    "features": [
        {
            "id": "pdf.merge",
            "priority": 1,
            "directory": "merge",
            "summary": "Merge PDFs",
            "controls": [{"role": "region", "name": "Merge PDFs"}],
            "criteria": [
                {"id": "pdf.merge.output", "given": "g", "when": "w", "then": "t"},
                {"id": "pdf.merge.remove", "given": "g", "when": "w", "then": "t"},
            ],
        }
    ],
    "bugs": [
        {
            "id": "pdf.merge.bug-empty",
            "feature": "pdf.merge",
            "severity": "high",
            "summary": "s",
            "given": "g",
            "when": "w",
            "then": "t",
        }
    ],
}


def git(cwd: Path, *args: str) -> str:
    return subprocess.run(
        [*GIT, *args], cwd=cwd, capture_output=True, text=True, check=True
    ).stdout.strip()


def owner_tree(target: Path) -> Path:
    """The owner files the sim reads, with a small spec so the tests do not follow spec edits."""
    for folder in ("product", "schemas"):
        shutil.copytree(practice_root() / folder, target / folder)
    (target / "product/spec/pdf-toolkit.yaml").write_text(yaml.safe_dump(SPEC))
    (target / "tools/pdf-toolkit").mkdir(parents=True)
    (target / "tools/pdf-toolkit/tool.yaml").write_text("id: pdf-toolkit\n")
    return target


def practice_source(work: Path) -> Path:
    """A copy of the owner's working tree for a whole sim, with the PDF toolkit as a project."""
    source = work / "source"
    if not source.exists():
        full_copy(source)
        git(source, "init", "-q", "-b", "main")
        git(source, "add", "-A")
        git(source, "commit", "-q", "-m", "owner files")
    return source


def sim_settings(folder: Path, **changes: Any) -> Settings:
    """A sim in `folder`, with its repository made from the owner files and its owner token.

    Nothing in the settings is this machine's own sim's: it publishes nowhere, its browser runs
    have the test ports, and the files it would read for a release service are under `folder`."""
    work = owner_tree(folder / "work")
    git(work, "init", "-q", "-b", "staging")
    git(work, "add", "-A")
    git(work, "commit", "-q", "-m", "owner files")
    values: dict[str, Any] = {
        "data": folder / "data",
        "source": work,
        "release_api": None,
        "serve_ports": (4177, 4178),
        "release_token_file": folder / "admin-token",
        "environments_file": folder / "environments.json",
        "accounts_env_file": folder / "accounts.env",
        "update_key_file": folder / "update-key.pem",
    }
    sim = Settings(**values | changes)
    gitrepo.create(sim.repo, work, PUSH_KB)
    write_owner_token(sim.owner_token_file)
    return sim


@contextmanager
def served(settings: Settings) -> Iterator[tuple[Settings, Store]]:
    """The sim's API, pages and git over HTTP, with no worker, on a port the system picks. Gives
    the settings with that port in them, so `base_url` is where it answers, and the store."""
    with socket.socket() as listener:
        listener.bind((settings.host, 0))
        settings = replace(settings, port=listener.getsockname()[1])
        store = Store(settings.db)
        operations = Operations(settings, store)
        # Reading every spec takes seconds, and a test's first request would wait for it.
        operations.projects()
        context = AppContext(settings, store, Auth(store, settings.owner_token_file), operations)
        server = uvicorn.Server(uvicorn.Config(create_app(context), log_level="warning"))
        thread = threading.Thread(target=server.run, args=([listener],), daemon=True)
        thread.start()
        try:
            wait_for(lambda: server.started, 30, "the sim to serve", every=0.02, worker=thread)
            yield settings, store
        finally:
            server.should_exit = True
            thread.join(timeout=10)
