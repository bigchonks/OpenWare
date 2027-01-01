"""`agent-miner`: the default miner, for the public subnet and for the development sim.

From `subnet/` in a clone of the repository: `uv run --package openware-agent-miner agent-miner
<command>`.
"""

import argparse
import json
import signal
import sys
import time
from collections.abc import Callable
from dataclasses import replace
from datetime import datetime
from pathlib import Path
from typing import Any

from openware_agent_miner import repo as git_repo
from openware_agent_miner.activity import Activity
from openware_agent_miner.agents import (
    agent_factory,
    check_hint,
    defaults,
    files_hint,
    look_hint,
)
from openware_agent_miner.checking import LocalChecker, WorkTree, prepared_at, run_files
from openware_agent_miner.client import Server, SimClient, SimError, not_merged
from openware_agent_miner.config import (
    CHAIN_ENV,
    COORDINATOR_ENV,
    DEVSIM,
    ENV_FILE,
    LOCAL_ENV_FILE,
    NETUID_ENV,
    REPOSITORY_ENV,
    SERVER_ENV,
    SUBNET,
    TOKEN_ENV,
    WALLET_ENV,
    Config,
    ConfigError,
    ProjectSettings,
    default_path,
    env_value,
    load_config,
    save_config,
    with_agent,
)
from openware_agent_miner.controls import MinerControls
from openware_agent_miner.interface import Interface
from openware_agent_miner.look import DEFAULT_AFTER, Request, parse_run
from openware_agent_miner.look import look as take_look
from openware_agent_miner.subnet import SubnetClient, registered, subnet_keys
from openware_agent_miner.workflow import ROUND_FILE, Miner, Outcome
from openware_harness.local.changes import working_tree_patch
from openware_harness.local.run import stop_running
from openware_harness.local.summary import summary
from openware_shared.errors import HarnessError
from openware_shared.projects import load_project, load_projects
from openware_shared.repo import find_root

RETRY_SECONDS = 60
DIRECT_SHOWN = 5


def _client(config: Config) -> Server:
    if config.network == SUBNET:
        return SubnetClient(config)
    return SimClient(config.server, config.secret())


def _network(args: argparse.Namespace, repo: Path, old: Config | None) -> str:
    """What this miner mines on: as asked, else by the one address that is set, else as before."""
    if args.network:
        return str(args.network)
    named = (env_value(repo, SERVER_ENV), env_value(repo, TOKEN_ENV))
    sim = bool(args.server or args.token or any(named))
    subnet = bool(env_value(repo, COORDINATOR_ENV))
    if sim and subnet:
        raise ConfigError(
            f"Both {COORDINATOR_ENV} and a sim are set; pass --network subnet or --network devsim"
        )
    if sim or subnet:
        return SUBNET if subnet else DEVSIM
    if old is None:
        raise ConfigError(
            f"Put {COORDINATOR_ENV}=<the coordinator's address> in {repo / LOCAL_ENV_FILE} to mine "
            f"on the subnet, or {SERVER_ENV}=<sim address> in {repo / ENV_FILE} for a sim"
        )
    return old.network


def _setting(repo: Path, name: str, what: str) -> str:
    found = env_value(repo, name)
    if not found:
        raise ConfigError(f"Put {name}=<{what}> in {repo / LOCAL_ENV_FILE}")
    return found


def _subnet_config(repo: Path, old: Config | None) -> Config:
    """The settings of a miner on the public subnet, from the variables `miner` reads as well."""
    netuid = _setting(repo, NETUID_ENV, "the subnet's netuid")
    if not netuid.isdigit():
        raise ConfigError(f"{NETUID_ENV} must be a number, not {netuid}")
    origin = git_repo.git(repo, "remote", "get-url", "origin", check=False).strip()
    # A desktop app needs Rust as well, so its project is ticked by who has it.
    browser = tuple(p.id for p in load_projects(repo).values() if not p.native)
    config = Config(
        server=_setting(repo, COORDINATOR_ENV, "the coordinator's address"),
        name="", repo=repo, network=SUBNET, netuid=int(netuid),
        chain=_setting(repo, CHAIN_ENV, "a chain endpoint"),
        repository=env_value(repo, REPOSITORY_ENV) or origin,
        wallet_name=env_value(repo, f"{WALLET_ENV}_NAME"),
        wallet_hotkey=env_value(repo, f"{WALLET_ENV}_HOTKEY") or "default",
        wallet_path=env_value(repo, f"{WALLET_ENV}_PATH"),
    )  # fmt: skip
    if not config.repository:
        raise ConfigError(
            f"Put {REPOSITORY_ENV}=<the public repository> in {repo / LOCAL_ENV_FILE}"
        )
    if old is None or old.network != SUBNET:
        return replace(config, projects=browser or config.projects)
    names = ("server", "repo", "netuid", "chain", "repository")
    wallet = ("wallet_name", "wallet_hotkey", "wallet_path")
    return replace(old, **{name: getattr(config, name) for name in (*names, *wallet)})


def _init_subnet(args: argparse.Namespace, repo: Path, old: Config | None) -> Config:
    config = _subnet_config(repo, old)
    hotkey = subnet_keys(config).hotkey_ss58
    config = replace(config, name=hotkey[:8])
    if not registered(config, hotkey):
        raise ConfigError(
            f"The hotkey {hotkey} is not registered on subnet {config.netuid}. Register it, "
            "then run agent-miner init again"
        )
    git_repo.configure_public(repo, config.repository)
    git_repo.fetch(repo)
    _client(config).current_round()
    print(f"Mining on subnet {config.netuid} as {hotkey}, on {', '.join(config.projects)}")
    return config


def init(args: argparse.Namespace) -> int:
    repo = (args.repo or find_root()).resolve()
    path: Path = args.config
    old = load_config(path) if path.is_file() else None
    if _network(args, repo, old) == SUBNET:
        config = _init_subnet(args, repo, old)
        if args.agent:
            config = with_agent(config, args.agent, args.model, args.base_url)
    else:
        config = _init_sim(args, repo, old)
    save_config(config, path)
    print(f"Settings saved to {path}")
    if not args.skip_install:
        checker = LocalChecker(config, _client(config))
        print(
            "Installing dependencies and Playwright's browsers (Chromium, Firefox and WebKit), "
            "and building (this takes a while)",
            flush=True,
        )
        checker.sync(config.repo, config.projects)
        checker.install_browser()
    print("Ready. Run agent-miner round for one round, or agent-miner run to keep mining.")
    return 0


def _init_sim(args: argparse.Namespace, repo: Path, old: Config | None) -> Config:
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
        if old and old.network == DEVSIM
        else Config(server=server, name=name, repo=repo)
    )
    config = replace(config, token=token if args.token else "")
    if args.agent:
        config = with_agent(config, args.agent, args.model, args.base_url)
    git_repo.configure(repo, config.git_url, token)
    git_repo.remote(repo, "fetch", "-q", git_repo.REMOTE, "staging")
    print(f"Signed in as {name}")
    return config


def _round_state(repo: Path) -> dict[str, Any]:
    """The round the miner works on in this tree; nothing before its first. A file that cannot be
    read is an error, as a guess would check another project, on other ports."""
    path = repo / ROUND_FILE
    if not path.is_file():
        return {}
    try:
        state = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        state = error
    if not isinstance(state, dict):
        raise ConfigError(
            f"{path} cannot be read ({state}). Delete it and name the project with --project; "
            "the miner writes it again when it next works on the project."
        )
    return state


def _here(config: Config) -> Path:
    """The clone or project copy this command runs in, as an agent in a copy runs the check
    there; the configured clone when run from elsewhere."""
    try:
        return find_root()
    except FileNotFoundError:
        return config.repo


def look(args: argparse.Namespace) -> int:
    """Shows the agent what it built: pictures of the tool's window with a real file open."""
    config = load_config(args.config)
    repo = _here(config)
    state = _round_state(repo)
    project = args.project or state.get("project") or config.projects[0]
    ports = state.get("ports") if state.get("project") == project else None
    tree = WorkTree(repo, (int(ports[0]), int(ports[1])) if ports else config.serve_ports)
    try:
        request = Request(project, tuple(args.files), parse_run(args.run), tuple(args.after))
        print(take_look(config, tree, request))
    except ValueError as error:
        print(error)
        return 2
    return 0


def check(args: argparse.Namespace) -> int:
    config = load_config(args.config)
    repo = _here(config)
    state = _round_state(repo)
    project = args.project or state.get("project") or config.projects[0]
    ours = state.get("project") == project
    ports = state.get("ports") if ours else None
    tree = WorkTree(repo, (int(ports[0]), int(ports[1])) if ports else config.serve_ports)
    if args.files:
        tool_dir = load_project(repo, project).tool_dir
        print(run_files(config, tree, tool_dir, [f.replace("\\", "/") for f in args.files]))
        return 0
    client = _client(config)
    base = args.base or (state.get("base") if ours else None)
    base = base or str(client.current_round()["projects"][project]["base_commit"])
    checker = LocalChecker(config, client, standalone=True)
    results = checker.results(project, base, tree.ports)
    built = checker.base_tree(base, project, results)
    report = checker.check(
        prepared_at(built, project, results), built, working_tree_patch(repo, base), tree,
        lambda: print("Waiting for another check to finish", flush=True),
    )  # fmt: skip
    print(json.dumps(report.data, indent=1) if args.json else summary(report.data))
    return 0 if report.status == "passed" else 1


def _say(message: str) -> None:
    print(message, flush=True)


def _miner(config: Config, client: Server, path: Path, activity: Activity) -> Miner:
    agent = config.agent
    if isinstance(client, SubnetClient):
        client.open()
    model, effort = defaults(config)
    return Miner(
        repo=config.repo, name=config.name, projects=config.projects,
        push_margin=config.push_margin_seconds, max_fix_rounds=config.max_fix_rounds,
        time_budget=agent.time_budget_minutes, checker=LocalChecker(config, client),
        make_agent=agent_factory(config, path), check_hint=check_hint(config),
        files_hint=files_hint(config), look_hint=look_hint(config), say=activity.say,
        activity=activity,
        parallel=config.parallel, serve_ports=config.serve_ports, copies=config.cache / "copies",
        default_model=model, default_effort=effort, settings=dict(config.project_settings),
        records=config.cache / "runs",
        rejected=lambda project: not_merged(client, project),
        send=client.send if isinstance(client, SubnetClient) else None,
        branches="mining" if config.network == SUBNET else "devsim",
    )  # fmt: skip


def _page(
    config: Config, client: Server, path: Path, miner: Miner, host: str | None
) -> Interface | None:
    """Starts the miner's page, unless interface_port is 0. A taken port leaves the miner mining."""
    if config.interface_port == 0:
        return None
    controls = MinerControls(config, path, miner, client)
    interface = Interface(controls, title=f"{config.name} on {config.server}", repo=config.repo)
    try:
        url = interface.start(host or config.interface_host, config.interface_port)
    except OSError as error:
        print(
            f"The miner's page could not start on port {config.interface_port}: {error}. "
            f"Set interface_port in {path} to a free port, or to 0 for no page.",
            file=sys.stderr,
        )
        return None
    print(f"The miner's page: {url}", flush=True)
    return interface


def _report(outcomes: list[Outcome], say: Callable[[str], None]) -> None:
    for outcome in outcomes:
        pushed = (
            f"pushed {outcome.pushed[:9]}, value {outcome.value:.2f}"
            if outcome.pushed
            else "nothing pushed"
        )
        say(f"{outcome.project}: {pushed}. {outcome.note}")


def round_command(args: argparse.Namespace) -> int:
    config = load_config(args.config)
    activity = Activity(echo=_say)
    client = _client(config)
    miner = _miner(config, client, args.config, activity)
    page = _page(config, client, args.config, miner, args.interface_host)
    try:
        outcomes = miner.mine(client.current_round, once=True)
        _report(outcomes, activity.say)
    finally:
        if page is not None:
            page.stop()
    return 0 if any(o.pushed for o in outcomes) else 1


def run(args: argparse.Namespace) -> int:
    config = load_config(args.config)
    activity = Activity(echo=_say)
    client = _client(config)
    miner = _miner(config, client, args.config, activity)
    page = _page(config, client, args.config, miner, args.interface_host)
    miner.on_outcome = lambda outcome: _report([outcome], activity.say)
    try:
        while True:
            try:
                miner.mine(client.current_round)
            except Exception as error:
                # A fault must not stop the miner: the projects at work carry on, and it looks
                # at the rounds afresh.
                activity.say(
                    f"The miner hit a fault: {type(error).__name__}: {error}; it looks at the "
                    "rounds again in a minute"
                )
                time.sleep(RETRY_SECONDS)
    finally:
        if page is not None:
            page.stop()


def _clock(stamp: object) -> str:
    return f"{datetime.fromisoformat(str(stamp)):%H:%M} UTC" if stamp else "unknown time"


def _subnet_status(config: Config, me: dict[str, Any]) -> int:
    print(f"Miner {me['hotkey']} on subnet {config.netuid}: {me['weight']:.2%} of the weight")
    print(f"  merged work worth {me['worth']:.1f} at the moment")
    for push in me["pushes"]:
        print(f"  round {push['round']:>4} {push['project']:<14} submitted, sealed until the close")
    if not me["submissions"]:
        print("  No checked submissions yet")
    for row in me["submissions"]:
        code = f" {row['code']}" if row["code"] else ""
        print(
            f"  round {row['round']:>4} {row['project']:<14} {row['status']:<12} "
            f"score {row['value']:.3f}{code}"
        )
    return 0


def status(args: argparse.Namespace) -> int:
    config = load_config(args.config)
    client = _client(config)
    me = client.me()
    if config.network == SUBNET:
        return _subnet_status(config, me)
    print(f"Miner {me['name']} on {config.server}")
    pushes = me.get("pushes", [])
    if pushes:
        rounds = client.current_round().get("projects", {})
        print("  Pushed in open rounds; checked and ranked when each project's round closes:")
        for push in pushes:
            closes = _clock(rounds.get(push["project"], {}).get("closes_at"))
            print(
                f"    {push['project']:<14} {push['commit'][:9]} at {_clock(push['pushed_at'])}, "
                f"closes at {closes}"
            )
    mine = [row for row in client.direct_merges() if row.get("miner") == me["name"]]
    if me.get("direct") or mine:
        allowed = "allowed" if me.get("direct") else "not allowed by the owner"
        print(f"  Direct merges: {allowed}")
    for row in mine[:DIRECT_SHOWN]:
        became = f" as {row['staging_after'][:9]}" if row.get("staging_after") else ""
        reason = f": {str(row['reason'])[:300]}" if row.get("reason") else ""
        print(
            f"    {row['project']:<14} {row['commit'][:9]} at {_clock(row['pushed_at'])}, "
            f"{row['status']}{became}{reason}"
        )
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


def direct(args: argparse.Namespace) -> int:
    """Turns direct work on or off for projects, in the settings file."""
    config = load_config(args.config)
    if config.network == SUBNET:
        raise ConfigError("Direct merges exist on a development sim only")
    on = args.state == "on"
    settings = dict(config.project_settings)
    for project in args.project or config.projects:
        changed = replace(settings.get(project, ProjectSettings()), direct=on)
        settings[project] = changed
    kept = {name: value for name, value in settings.items() if value != ProjectSettings()}
    save_config(replace(config, project_settings=kept), args.config)
    names = ", ".join(args.project or config.projects)
    print(
        f"Direct merges are {args.state} for {names}. A running miner takes the change when it "
        "starts again; its page changes it at once."
    )
    return 0


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="agent-miner", description="The default miner")
    parser.add_argument("--config", type=Path, default=default_path(), help="Settings file")
    commands = parser.add_subparsers(dest="command", required=True)
    setup = commands.add_parser(
        "init", help="Connect this clone to the subnet or a sim, and install"
    )
    setup.add_argument(
        "--network", choices=(SUBNET, DEVSIM), default=None,
        help="What to mine on (default: the one whose address is set)",
    )  # fmt: skip
    setup.add_argument(
        "--server",
        default=None,
        help="Sim server, such as https://sim.openware.app; or OPENWARE_DEVSIM_SERVER in .env",
    )
    setup.add_argument(
        "--token", default=None, help="Miner token; or OPENWARE_DEVSIM_TOKEN in the clone's .env"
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
        help="Only run these test files: validation tests, tests/damaged/<project>.test.ts or the tool's "
        "browser tests; quicker, and decides nothing",
    )
    see = commands.add_parser(
        "look", help="Open the tool as it is in the working tree and save pictures of its window"
    )
    see.add_argument("--project", default=None)
    see.add_argument(
        "--files", nargs="+", default=[], metavar="FILE",
        help="Files to open: paths, fixtures of the project or its realistic samples by name "
        "(default: the project's first sample)",
    )  # fmt: skip
    see.add_argument(
        "--run", nargs="+", default=[], metavar="COMMAND",
        help='Session commands to run after the files open, each as command or command={"arg": 1}',
    )  # fmt: skip
    see.add_argument(
        "--after", nargs="+", type=float, default=list(DEFAULT_AFTER), metavar="SECONDS",
        help="When to take each picture, in seconds after the commands (default: 1 and 4)",
    )  # fmt: skip
    for name, text in (
        ("round", "Work on one round of each ticked project, waiting for it to open"),
        ("run", "Work on every project's rounds until stopped"),
    ):
        mine = commands.add_parser(name, help=text)
        mine.add_argument(
            "--interface-host",
            default=None,
            help="Address the miner's page listens on (default: interface_host, 127.0.0.1)",
        )
    commands.add_parser("status", help="Your submissions, direct merges and their results")
    straight = commands.add_parser(
        "direct",
        help="Push every agent run straight to staging, with no round; the owner has to allow it",
    )
    straight.add_argument("state", choices=("on", "off"))
    straight.add_argument(
        "--project", action="append", help="Repeat for each project (default: every ticked one)"
    )
    return parser


def _stop(_signal: int, _frame: object) -> None:
    """Stopped from outside: end every command, so the finally blocks stop the server too."""
    stop_running()
    raise KeyboardInterrupt


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    signal.signal(signal.SIGTERM, _stop)
    handlers = {
        "init": init,
        "check": check,
        "look": look,
        "round": round_command,
        "run": run,
        "status": status,
        "direct": direct,
    }
    try:
        return handlers[args.command](args)
    except (ConfigError, SimError, HarnessError, git_repo.GitError) as error:
        print(f"agent-miner: {error}", file=sys.stderr)
        return 2
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main())
