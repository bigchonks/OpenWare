"""`openware-devsim`: owner commands for the development sim."""

import argparse
import json
import logging
import shutil
import sys
import threading
import time
from collections.abc import Callable
from dataclasses import replace
from pathlib import Path
from typing import Any

import httpx

from openware_devsim import agents, gitrepo, theme, updatekey
from openware_devsim.auth import issue_miner_token, read_owner_token, write_owner_token
from openware_devsim.settings import DEFAULT_DATA, DEFAULT_SOURCE, SANDBOX_FILE, Settings, ports
from openware_devsim.snapshot import snapshot
from openware_devsim.spec_check import join, spec_problems, together_problems
from openware_devsim.store import Store
from openware_harness.local import sandbox
from openware_harness.local.base import prepare_base
from openware_harness.local.validation import coverage_problems, list_titles
from openware_shared.devsim import load_devsim
from openware_shared.projects import load_projects
from openware_shared.repo import parse_yaml
from openware_shared.spec import load_spec, parse_spec


def settings_from(args: argparse.Namespace) -> Settings:
    values: dict[str, Any] = {"data": Path(args.data), "source": Path(args.source)}
    for name in (
        "host",
        "port",
        "public_url",
        "round_minutes",
        "reconcile_seconds",
        "jobs",
        "release_api",
    ):
        if getattr(args, name, None) is not None:
            values[name] = getattr(args, name)
    if getattr(args, "serve_ports", None):
        values["serve_ports"] = ports(args.serve_ports)
    for name in (
        "release_token_file",
        "environments_file",
        "accounts_env_file",
        "update_key_file",
    ):
        if getattr(args, name, None):
            values[name] = Path(getattr(args, name))
    if getattr(args, "no_publish", False):
        values["release_api"] = None
    values.update(sandbox_values(values["data"] / SANDBOX_FILE))
    return Settings(**values)


def sandbox_values(path: Path) -> dict[str, Any]:
    """The sandbox's user and work folder, when the data folder has a sandbox.json."""
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {"sandbox_user": str(data["user"]), "work": Path(data["work"])}


def init(settings: Settings) -> int:
    if settings.repo.exists():
        print(f"{settings.repo} already exists; choose another --data folder", file=sys.stderr)
        return 1
    settings.data.mkdir(parents=True, exist_ok=True)
    work = settings.data / "snapshot"
    refused = snapshot(settings.source, work)
    commit = gitrepo.create(settings.repo, work, gitrepo.MAX_PUSH_KB)
    shutil.rmtree(work)
    Store(settings.db)
    write_owner_token(settings.owner_token_file)
    for path in refused:
        print(f"Left out {path}")
    print(f"Created {settings.repo} with staging at {commit[:12]}")
    print(f"Owner token: {settings.owner_token_file}")
    return 0


def serve(settings: Settings) -> int:
    import uvicorn  # noqa: PLC0415

    from openware_devsim.api import AppContext, create_app  # noqa: PLC0415
    from openware_devsim.auth import Auth, session_cookie  # noqa: PLC0415
    from openware_devsim.drafts import Drafts  # noqa: PLC0415
    from openware_devsim.worker import Operations, Worker  # noqa: PLC0415

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    store = Store(settings.db)
    ops = Operations(settings, store)
    auth = Auth(store, settings.owner_token_file, session_cookie(settings.secure_cookies))
    context = AppContext(
        settings, store, auth, ops, Worker(settings, store, ops),
        Drafts(settings.source, settings.drafts_cache),
    )  # fmt: skip
    uvicorn.run(
        create_app(context),
        host=settings.host,
        port=settings.port,
        log_level="info",
        proxy_headers=True,
    )
    return 0


def testnet_gateway(settings: Settings, args: argparse.Namespace) -> int:
    """Serves the subnet's main to the owner's own miner and merges its direct pushes there."""
    import uvicorn  # noqa: PLC0415

    from openware_devsim.api import AppContext, create_app  # noqa: PLC0415
    from openware_devsim.auth import Auth  # noqa: PLC0415
    from openware_devsim.testnet import Gateway, follow_main  # noqa: PLC0415
    from openware_devsim.worker import Operations  # noqa: PLC0415
    from openware_miner.merge import AdminClient  # noqa: PLC0415

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    settings = replace(settings, release_api=None)
    follow_main(settings.repo, args.main)
    store = Store(settings.db)
    ops = Operations(settings, store)
    admin = AdminClient(args.coordinator, Path(args.admin_token_file).read_text().strip())
    gateway = Gateway(settings, store, ops.config, admin, args.main)
    thread = threading.Thread(target=gateway.run, name="gateway", daemon=True)
    thread.start()
    context = AppContext(settings, store, Auth(store, settings.owner_token_file), ops)
    uvicorn.run(create_app(context), host=settings.host, port=settings.port, log_level="warning")
    gateway.stopping.set()
    thread.join(timeout=30)
    return 0


def miner(settings: Settings, args: argparse.Namespace) -> int:
    store = Store(settings.db)
    if args.miner_command == "add":
        try:
            token = issue_miner_token(store, args.name)
        except ValueError as error:
            print(error, file=sys.stderr)
            return 1
        store.set_direct(args.name, args.direct)
        print(f"Token for {args.name} (shown once):\n{token}")
    elif args.miner_command == "revoke":
        print("Revoked" if store.revoke_miner(args.name) else f"No active miner named {args.name}")
    elif args.miner_command == "direct":
        if not store.set_direct(args.name, args.state == "on"):
            print(f"No active miner named {args.name}", file=sys.stderr)
            return 1
        print(f"Direct merges are {args.state} for {args.name}")
    else:
        for row in store.miners():
            print(
                f"{row['name']:24} added {row['created_at']}"
                f"{'  direct' if row['direct'] else ''}"
                f"{'  revoked ' + row['revoked_at'] if row['revoked_at'] else ''}"
            )
    return 0


def owner_token(settings: Settings, rotate: bool) -> int:
    if rotate or not settings.owner_token_file.is_file():
        write_owner_token(settings.owner_token_file)
    print(read_owner_token(settings.owner_token_file))
    return 0


def update_key(settings: Settings) -> int:
    """Makes the key that signs desktop downloads if there is none, and prints its public half."""
    key = settings.update_key_file
    if not key.is_file():
        updatekey.create(key)
        print(f"Created {key}. Back it up: installed apps accept only updates signed with it.")
    print(f"Public key: {updatekey.public_hex(key)}")
    return 0


def _client(settings: Settings, server: str | None) -> httpx.Client:
    token = read_owner_token(settings.owner_token_file)
    url = server or f"http://{settings.host}:{settings.port}"
    return httpx.Client(base_url=url, headers={"Authorization": f"Bearer {token}"}, timeout=60)


def _call(
    settings: Settings,
    server: str | None,
    method: str,
    path: str,
    body: dict[str, Any] | None = None,
) -> dict[str, Any]:
    try:
        with _client(settings, server) as client:
            response = client.request(method, path, json=body)
    except httpx.HTTPError as error:
        url = server or f"http://{settings.host}:{settings.port}"
        raise SystemExit(
            f"Cannot reach the sim server at {url} ({error}); start it or pass --server"
        ) from error
    if response.status_code >= 400:
        raise SystemExit(f"{method} {path}: {response.status_code} {response.text}")
    data: dict[str, Any] = response.json()
    return data


def full_test(settings: Settings, server: str | None, wait: bool) -> int:
    test_id = _call(settings, server, "POST", "/api/owner/full-tests")["id"]
    print(f"Full test {test_id} queued")
    while wait:
        status = _call(settings, server, "GET", f"/api/owner/full-tests/{test_id}")
        if status["status"] not in ("queued", "running"):
            print(f"{status['status']}: {status.get('message') or ''}")
            return 0 if status["status"] == "passed" else 1
        time.sleep(10)
    return 0


def round_command(settings: Settings, args: argparse.Namespace) -> int:
    """`status` shows each project's latest round; `close` closes every open round, or one
    project's."""
    if args.round_command == "close":
        path = "/api/owner/rounds/close" + (f"?project={args.project}" if args.project else "")
        print(json.dumps(_call(settings, args.server, "POST", path)))
        return 0
    store = Store(settings.db)
    projects = load_devsim(settings.source).projects
    print(json.dumps({project: store.current_round(project) for project in projects}, indent=1))
    return 0


def acceptance(settings: Settings, args: argparse.Namespace) -> int:
    if args.commit is None:
        root = settings.source
        spec = load_spec(root, args.project)
        project = load_projects(root)[args.project]
        titles = list_titles(root, project, settings.cache / "validation-list")
        problems = coverage_problems(spec.items(), titles, spec.commands())
        print(
            "\n".join(problems)
            or f"{len(titles)} validation tests cover the {args.project} spec exactly"
        )
        return 1 if problems else 0
    commit = gitrepo.head(settings.repo, args.commit) if len(args.commit) != 40 else args.commit
    devsim = load_devsim(settings.source)
    base = prepare_base(settings.repo, commit, settings.cache, devsim.projects, settings.jobs)
    outcomes = base.results.projects[args.project].acceptance(args.project)
    for title, outcome in sorted(outcomes.items()):
        print(f"{outcome:8} {title}")
    if args.acceptance_command == "check":
        # The spec and the tests of the commit itself, which the outcomes above are of.
        spec = load_spec(base.repo, args.project)
        project = load_projects(base.repo)[args.project]
        titles = list_titles(base.repo, project, settings.cache / "validation-list")
        problems = coverage_problems(spec.items(), titles, spec.commands())
        for problem in problems:
            print(problem)
        passing_bugs = [b.id for b in spec.bugs if outcomes.get(b.id) == "passed"]
        for bug in passing_bugs:
            print(f"{bug} passes on {commit[:9]}, so its test does not reproduce the bug")
        return 1 if problems or passing_bugs else 0
    return 0


def spec_command(settings: Settings, args: argparse.Namespace) -> int:
    """Checks a spec, or the parts of one in a folder, which `--write` makes the project's spec."""
    path = settings.source / "product/spec" / f"{args.project}.yaml"
    text = join(Path(args.parts)) if args.parts else path.read_text("utf-8")
    problems = spec_problems(text, settings.source / "schemas")
    if not problems:
        listed = (settings.source / "product/projects.yaml").is_file()
        project = load_projects(settings.source).get(args.project) if listed else None
        problems = together_problems(parse_spec(parse_yaml(text)), project)
    print("\n".join(problems) or f"The {args.project} spec fits together")
    if problems:
        return 1
    if args.write:
        path.write_text(text, "utf-8")
        print(f"Wrote {path}")
    return 0


def _gateway_options(commands: Any) -> None:
    gateway = commands.add_parser(
        "testnet-gateway",
        help="let the owner's own miner merge directly into the public subnet's main",
    )
    gateway.add_argument("--host")
    gateway.add_argument("--port", type=int)
    gateway.add_argument("--public-url")
    gateway.add_argument("--coordinator", required=True, help="the coordinator's URL")
    gateway.add_argument("--admin-token-file", required=True)
    gateway.add_argument("--main", required=True, help="the git URL of the subnet's main.git")


def parser() -> argparse.ArgumentParser:
    root = argparse.ArgumentParser(prog="openware-devsim", description=__doc__)
    root.add_argument(
        "--data", default=str(DEFAULT_DATA), help="data folder (OPENWARE_DEVSIM_DATA)"
    )
    root.add_argument("--source", default=str(DEFAULT_SOURCE), help="the owner's working tree")
    root.add_argument("--server", help="a running server's URL, for commands that queue work")
    commands = root.add_subparsers(dest="command", required=True)
    commands.add_parser("init", help="create the repository, database and owner token")
    serve_args = commands.add_parser(
        "serve", help="run the API, git, pages, round clock and worker"
    )
    serve_args.add_argument("--host")
    serve_args.add_argument("--port", type=int)
    serve_args.add_argument("--public-url")
    serve_args.add_argument(
        "--serve-ports", help="shell and tools ports for browser runs, such as 8181,8182"
    )
    serve_args.add_argument("--release-api")
    serve_args.add_argument("--release-token-file")
    serve_args.add_argument(
        "--environments-file",
        help="the platform's environments, as its stack's --environments; where desktop apps update from",
    )
    serve_args.add_argument(
        "--accounts-env-file",
        help="the accounts service's credentials, as the platform stack's --accounts-env; the owner page writes it",
    )
    serve_args.add_argument(
        "--no-publish", action="store_true", help="do not publish to a release service"
    )
    serve_args.add_argument("--round-minutes", type=float)
    serve_args.add_argument("--reconcile-seconds", type=float)
    serve_args.add_argument("--jobs", type=int)
    _gateway_options(commands)
    miners = commands.add_parser("miner", help="miner tokens").add_subparsers(
        dest="miner_command", required=True
    )
    added = miners.add_parser("add")
    added.add_argument("name")
    added.add_argument(
        "--direct", action="store_true", help="its direct pushes merge without a round or a check"
    )
    direct = miners.add_parser("direct", help="allow or stop a miner's direct merges")
    direct.add_argument("name")
    direct.add_argument("state", choices=("on", "off"))
    miners.add_parser("revoke").add_argument("name")
    miners.add_parser("list")
    commands.add_parser("owner-token", help="print or replace the owner token").add_argument(
        "--rotate", action="store_true"
    )
    commands.add_parser(
        "update-key",
        help="create the key the local stack's release service signs desktop downloads with, "
        "and print its public half",
    ).add_argument("--update-key-file")
    rounds = commands.add_parser("round").add_subparsers(dest="round_command", required=True)
    rounds.add_parser("status", help="each project's latest round")
    rounds.add_parser("close", help="close the open rounds now").add_argument(
        "--project", help="close only this project's round"
    )
    update = commands.add_parser(
        "update", help="put owner file changes onto staging once the worker is free"
    )
    update.add_argument(
        "--retire",
        nargs="+",
        default=[],
        metavar="PATH",
        help="browser tests under tools/<tool>/tests/e2e/ to delete with the update",
    )
    update.add_argument(
        "--reset",
        nargs="+",
        default=[],
        metavar="PROJECT",
        help="sim projects whose tool directory goes back to the owner's copy, dropping merged work",
    )
    commands.add_parser(
        "full-test", help="every check and browser test on a clean build of staging"
    ).add_argument("--no-wait", action="store_true")
    commands.add_parser("publish", help="restore the sim's builds on the platform now")
    tests = commands.add_parser("acceptance").add_subparsers(
        dest="acceptance_command", required=True
    )
    for name in ("check", "run"):
        item = tests.add_parser(name)
        item.add_argument("--project", required=True)
        item.add_argument("--commit", required=name == "run")
    spec = commands.add_parser("spec", help="check that a spec's features fit together")
    spec.add_argument("--project", required=True)
    spec.add_argument("--parts", metavar="FOLDER", help="a folder with HEAD.yaml and parts/*.yaml")
    spec.add_argument("--write", action="store_true", help="write the joined parts to product/spec")
    commands.add_parser("theme", help="regenerate theme.json from the tool SDK")
    commands.add_parser(
        "agents", help="regenerate product/agents/<project>.json from the specs and the tool SDK"
    )
    return root


def _queue(settings: Settings, args: argparse.Namespace, path: str) -> int:
    print(_call(settings, args.server, "POST", path)["status"])
    return 0


def _update(settings: Settings, args: argparse.Namespace) -> int:
    body = {"retire": args.retire, "reset": args.reset}
    found = _call(settings, args.server, "POST", "/api/owner/update", body)
    retired = f"; tests to retire: {', '.join(found['retire'])}" if found["retire"] else ""
    reset = f"; tools to reset: {', '.join(found['reset'])}" if found.get("reset") else ""
    print(f"{found['status']}{retired}{reset}")
    return 0


def _theme(settings: Settings) -> int:
    print(f"Wrote {theme.write(settings.source)}")
    return 0


def _agents(settings: Settings) -> int:
    for path in agents.write(settings.source):
        print(f"Wrote {path}")
    return 0


COMMANDS: dict[str, Callable[[Settings, argparse.Namespace], int]] = {
    "init": lambda settings, _: init(settings),
    "serve": lambda settings, _: serve(settings),
    "testnet-gateway": testnet_gateway,
    "miner": miner,
    "owner-token": lambda settings, args: owner_token(settings, args.rotate),
    "update-key": lambda settings, _: update_key(settings),
    "round": round_command,
    "update": _update,
    "full-test": lambda settings, args: full_test(settings, args.server, not args.no_wait),
    "publish": lambda settings, args: _queue(settings, args, "/api/owner/republish"),
    "acceptance": acceptance,
    "spec": spec_command,
    "theme": lambda settings, _: _theme(settings),
    "agents": lambda settings, _: _agents(settings),
}


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    settings = settings_from(args)
    if settings.sandbox_user is not None and settings.work is not None:
        sandbox.configure(settings.sandbox_user, settings.work)
    return COMMANDS[args.command](settings, args)


if __name__ == "__main__":
    raise SystemExit(main())
