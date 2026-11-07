"""`agent-miner`: the development sim's default miner.

From `subnet/` in a clone of the sim's repository: `uv run --package suite-agent-miner agent-miner
<command>`.
"""

import argparse
import json
import signal
import sys
import time
from dataclasses import replace
from datetime import datetime
from pathlib import Path

from suite_agent_miner import repo as git_repo
from suite_agent_miner.agents import agent_factory, check_hint, files_hint
from suite_agent_miner.checking import LocalChecker, prepared_at, run_files
from suite_agent_miner.client import SimClient, SimError
from suite_agent_miner.config import (
    ENV_FILE,
    SERVER_ENV,
    TOKEN_ENV,
    Config,
    ConfigError,
    default_path,
    env_value,
    load_config,
    save_config,
    with_agent,
)
from suite_agent_miner.workflow import ROUND_FILE, Miner, Outcome
from suite_harness.local.changes import working_tree_patch
from suite_harness.local.run import stop_running
from suite_harness.local.summary import summary
from suite_shared.errors import HarnessError
from suite_shared.projects import load_project
from suite_shared.repo import find_root

POLL_SECONDS = 15
RETRY_SECONDS = 60


def _client(config: Config) -> SimClient:
    return SimClient(config.server, config.secret())


def init(args: argparse.Namespace) -> int:
    repo = (args.repo or find_root()).resolve()
    path: Path = args.config
    old = load_config(path) if path.is_file() else None
    server = args.server or env_value(repo, SERVER_ENV) or (old.server if old else "")
    if not server:
        raise ConfigError(f"Put {SERVER_ENV}=<sim address> in {repo / ENV_FILE}, or pass --server")
    token = args.token or env_value(repo, TOKEN_ENV)
    if not token:
        raise ConfigError(f"Put {TOKEN_ENV}=<token> in {repo / ENV_FILE}")
    client = SimClient(server, token)
    name = str(client.me()["name"])
    config = (
        replace(old, server=server, name=name, repo=repo)
        if old
        else Config(server=server, name=name, repo=repo)
    )
    config = replace(config, token=token if args.token else "")
    if args.agent:
        config = with_agent(config, args.agent, args.model, args.base_url)
    git_repo.configure(repo, config.git_url, token)
    git_repo.remote(repo, "fetch", "-q", git_repo.REMOTE, "staging")
    save_config(config, path)
    print(f"Signed in as {name}; settings saved to {path}")
    if not args.skip_install:
        checker = LocalChecker(config, client)
        print(
            "Installing dependencies, Playwright's Chromium and building (this takes a while)",
            flush=True,
        )
        checker.sync()
        checker.install_browser()
    print("Ready. Run agent-miner round for one round, or agent-miner run to keep mining.")
    return 0


def _round_state(repo: Path) -> dict[str, str]:
    path = repo / ROUND_FILE
    state: dict[str, str] = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    return state


def check(args: argparse.Namespace) -> int:
    config = load_config(args.config)
    state = _round_state(config.repo)
    project = args.project or state.get("project") or config.projects[0]
    if args.files:
        tool_dir = load_project(config.repo, project).tool_dir
        print(run_files(config, tool_dir, [f.replace("\\", "/") for f in args.files]))
        return 0
    client = _client(config)
    base = args.base or (state.get("base") if state.get("project") == project else None)
    base = base or str(client.current_round()["base_commit"])
    checker = LocalChecker(config, client)
    results = checker.results(project, base)
    tree = checker.base_tree(base, results)
    report = checker.check(
        prepared_at(tree, project, results), tree, working_tree_patch(config.repo, base)
    )
    print(json.dumps(report.data, indent=1) if args.json else summary(report.data))
    return 0 if report.status == "passed" else 1


def _say(message: str) -> None:
    print(message, flush=True)


def _miner(config: Config, path: Path) -> Miner:
    agent = config.agent
    return Miner(
        repo=config.repo, name=config.name, projects=config.projects,
        push_margin=config.push_margin_seconds, max_fix_rounds=config.max_fix_rounds,
        time_budget=agent.time_budget_minutes, checker=LocalChecker(config, _client(config)),
        make_agent=agent_factory(config, path), check_hint=check_hint(config),
        files_hint=files_hint(config), say=_say,
    )  # fmt: skip


def _wait_for_round(client: SimClient, after: int | None) -> dict[str, object]:
    announced = False
    while True:
        try:
            current = client.current_round()
        except SimError as error:
            print(f"{error}; trying again in {RETRY_SECONDS} seconds", file=sys.stderr)
            time.sleep(RETRY_SECONDS)
            continue
        if current.get("status") == "open" and current.get("number") != after:
            return current
        if not announced:
            print("Waiting for the next round to open", flush=True)
            announced = True
        time.sleep(POLL_SECONDS)


def _report(outcomes: list[Outcome]) -> None:
    for outcome in outcomes:
        pushed = (
            f"pushed {outcome.pushed[:9]}, value {outcome.value:.2f}"
            if outcome.pushed
            else "nothing pushed"
        )
        print(f"{outcome.project}: {pushed}. {outcome.note}")


def round_command(args: argparse.Namespace) -> int:
    config = load_config(args.config)
    data = _wait_for_round(_client(config), None)
    outcomes = _miner(config, args.config).run_round(data)
    _report(outcomes)
    return 0 if any(o.pushed for o in outcomes) else 1


def run(args: argparse.Namespace) -> int:
    config = load_config(args.config)
    client, miner, last = _client(config), _miner(config, args.config), None
    while True:
        data = _wait_for_round(client, last)
        last = int(str(data["number"]))
        try:
            _report(miner.run_round(data))
        except Exception as error:
            # One bad round must not stop the miner; the next round starts afresh.
            print(
                f"Round {last} stopped: {type(error).__name__}: {error}",
                file=sys.stderr,
                flush=True,
            )


def _clock(stamp: object) -> str:
    return f"{datetime.fromisoformat(str(stamp)):%H:%M} UTC" if stamp else "unknown time"


def status(args: argparse.Namespace) -> int:
    config = load_config(args.config)
    client = _client(config)
    me = client.me()
    print(f"Miner {me['name']} on {config.server}")
    pushes = me.get("pushes", [])
    if pushes:
        closes = _clock(client.current_round().get("closes_at"))
        print(f"  Pushed this round; checked and ranked when it closes at {closes}:")
        for push in pushes:
            print(f"    {push['project']:<14} {push['commit'][:9]} at {_clock(push['pushed_at'])}")
    if not me["submissions"]:
        print("  No checked submissions yet")
    for row in me["submissions"]:
        code = f" {row['code']}" if row.get("code") else ""
        merged = ", merged" if row.get("merged") else ""
        print(
            f"  round {row['round']:>4} {row['project']:<14} {row['status']:<8} value "
            f"{row.get('value') or 0:.2f} rank {row.get('rank') or '-'}{merged}{code}"
        )
    return 0


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="agent-miner", description="The development sim's miner")
    parser.add_argument("--config", type=Path, default=default_path(), help="Settings file")
    commands = parser.add_subparsers(dest="command", required=True)
    setup = commands.add_parser("init", help="Connect this clone to a sim server and install")
    setup.add_argument(
        "--server",
        default=None,
        help="Sim server, such as https://suite-sim.example.com; or SUITE_DEVSIM_SERVER in .env",
    )
    setup.add_argument(
        "--token", default=None, help="Miner token; or SUITE_DEVSIM_TOKEN in the clone's .env"
    )
    setup.add_argument("--repo", type=Path, default=None, help="The clone (default: this one)")
    setup.add_argument("--agent", choices=("cli", "anthropic", "openai"), default=None)
    setup.add_argument("--model", default=None, help="Model name in API mode")
    setup.add_argument(
        "--base-url", default=None, help="API base URL, such as http://localhost:11434/v1"
    )
    setup.add_argument("--skip-install", action="store_true", help="Do not install or build")
    run_check = commands.add_parser("check", help="Run the validator's check on the working tree")
    run_check.add_argument("--project", default=None)
    run_check.add_argument("--base", default=None, help="Base commit (default: the round's base)")
    run_check.add_argument("--json", action="store_true", help="Print the full report")
    run_check.add_argument(
        "--files",
        nargs="+",
        metavar="PATH",
        help="Only build the tool and run these browser test files; quicker, and decides nothing",
    )
    commands.add_parser("round", help="Work on the open round, or wait for the next one")
    commands.add_parser("run", help="Work on every round until stopped")
    commands.add_parser("status", help="Your submissions and their results")
    return parser


def _stop(_signal: int, _frame: object) -> None:
    """Stopped from outside: end every command, so the finally blocks stop the server too."""
    stop_running()
    raise KeyboardInterrupt


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    signal.signal(signal.SIGTERM, _stop)
    handlers = {"init": init, "check": check, "round": round_command, "run": run, "status": status}
    try:
        return handlers[args.command](args)
    except (ConfigError, SimError, HarnessError, git_repo.GitError) as error:
        print(f"agent-miner: {error}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())
