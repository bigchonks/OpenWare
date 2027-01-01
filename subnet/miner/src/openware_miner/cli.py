import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

from openware_chain.chain import Chain
from openware_chain.coordinator_client import CoordinatorClient, CoordinatorError
from openware_chain.keys import Keys, dev_keys, keys_from_env, wallet_keys
from openware_harness.cli import add_common, config_from, default_cache, local_context
from openware_harness.local_env import load_local_env
from openware_harness.pipeline import Submission, evaluate
from openware_miner.checked import recall, remember
from openware_miner.merge import TOKEN_ENV, AdminClient, MergeError, outcome_lines, owner_merge
from openware_miner.patch import Change, PatchError, project_change
from openware_miner.submit import SubmitError, submit
from openware_miner.summary import summarise
from openware_shared.claims import claim_of
from openware_shared.repo import find_root
from openware_shared.scoring import load_scoring
from openware_shared.sealing import Bundle

LEFT_OUT_SHOWN = 10
BASE_HELP = "The main commit the change was written on (default: where the branch left main)"


def check(args: argparse.Namespace) -> int:
    """Evaluates exactly the patch `miner submit` would send for the project."""
    repo = (args.repo or find_root()).resolve()
    try:
        change = project_change(repo, args.main, args.project, args.base)
    except PatchError as error:
        print(f"Not checked: {error}", file=sys.stderr)
        return 1
    if args.save_patch:
        # Bytes, so that the file is the checked patch on every platform: text mode would use
        # the locale's encoding and line endings.
        args.save_patch.write_bytes(change.patch.encode("utf-8"))
    _say_left_out(change, "are not part of a submission and are not checked")
    submission = Submission(change.patch, change.manifest, local_context("miner-check"))
    report = evaluate(config_from(args, "miner-check"), submission)
    claim = claim_of(report, load_scoring(repo).score.half_value)
    remember(args.cache, change, claim)
    print(json.dumps(report, indent=2) if args.json else summarise(report))
    if claim > 0 and not args.json:
        print(f"miner submit will claim a score of {claim:.3f} for this change")
    return 0 if report["status"] == "scored" else 1


def _say_left_out(change: Change, what: str) -> None:
    if not change.left_out:
        return
    shown = change.left_out[:LEFT_OUT_SHOWN]
    more = len(change.left_out) - len(shown)
    print(
        f"Changes outside {change.tool_dir} {what}:\n  "
        + "\n  ".join(shown)
        + (f"\n  and {more} more" if more else ""),
        file=sys.stderr,
    )


def _keys(args: argparse.Namespace) -> Keys:
    if args.dev_uri:
        return dev_keys(args.dev_uri)
    if args.wallet_name:
        return wallet_keys(args.wallet_name, args.wallet_hotkey, args.wallet_path)
    return keys_from_env("OPENWARE_MINER")


def _client(args: argparse.Namespace, keys: Keys | None = None) -> CoordinatorClient:
    if not args.coordinator:
        raise SystemExit("Set --coordinator or OPENWARE_COORDINATOR_URL")
    return CoordinatorClient(args.coordinator, keys)


def _clock(current: dict[str, Any]) -> str:
    """Until when the round takes submissions, or when the next one is expected."""
    number = current["number"]
    if current["status"] == "open":
        return f"Round {number} is open until {current['closes_at']}"
    opens = current.get("next_opens_at")
    when = f"opens at about {opens}" if opens else f"opens once round {number} is nearly tested"
    return f"Round {number} is closed and being tested. The next {when}"


def spec(args: argparse.Namespace) -> int:
    data = _client(args).get("/v1/spec")
    current = _client(args).get("/v1/rounds/current")
    print(
        f"{_clock(current)}. A miner may submit to {current['projects_per_miner']} project(s) a round"
    )
    for project_id, project in data["projects"].items():
        if args.project and project_id != args.project:
            continue
        state = " (paused)" if project["paused"] else ""
        miners = f"{current['miners'].get(project_id, 0)} of {current['miners_per_project']} miners"
        print(
            f"\n{project_id}: emission share {project['emission_share']}, "
            f"{miners} this round{state}"
        )
        for feature in sorted(project["features"], key=lambda f: f["priority"]):
            open_criteria = [c["id"] for c in feature["criteria"] if not c["met"]]
            if open_criteria or args.all:
                print(f"  priority {feature['priority']:>2} {feature['id']}: {feature['summary']}")
                if feature["depends_on"]:
                    print(f"      depends on {', '.join(feature['depends_on'])}")
                for criterion in feature["criteria"]:
                    print(f"      {'met ' if criterion['met'] else 'open'} {criterion['id']}")
        bugs = [b for b in project.get("bugs", []) if args.all or not b["fixed"]]
        if bugs:
            print("  bugs:")
        for bug in bugs:
            state = "fixed" if bug["fixed"] else "open "
            print(
                f"      {state} {bug['id']} ({bug['severity']}, {bug['feature']}): {bug['summary']}"
            )
    return 0


def _bundle(repo: Path, main: str, project: str, base: str | None, cache: Path) -> Bundle:
    """The change with the score its check gave. Raises SubmitError when it was not checked as it
    is now, or is worth nothing: the round would never test it."""
    try:
        change = project_change(repo, main, project, base)
    except PatchError as error:
        raise SubmitError(str(error)) from error
    if change.tool_dir is None:
        raise SubmitError(f"{project} is no project of this repository")
    claim = recall(cache, change)
    if claim is None:
        raise SubmitError(
            f"Your change to {project} has not been checked as it is now. Run miner check "
            f"--project {project} first: a submission names the score the check gives"
        )
    if claim <= 0:
        raise SubmitError(f"miner check found nothing of worth in your change to {project}")
    return Bundle(project, change.manifest | {"score": claim}, change.patch)


def submit_command(args: argparse.Namespace) -> int:
    repo = (args.repo or find_root()).resolve()
    keys = _keys(args)
    chain_url, netuid = args.chain or os.environ.get("OPENWARE_CHAIN_URL"), args.netuid
    if not chain_url or not netuid:
        raise SystemExit("Set --chain and --netuid, or OPENWARE_CHAIN_URL and OPENWARE_NETUID")
    try:
        bundles = [
            _bundle(repo, args.main, project, args.base, args.cache) for project in args.project
        ]
        result = submit(_client(args, keys), Chain(chain_url, netuid), keys, bundles)
    except (SubmitError, CoordinatorError) as error:
        print(f"Not submitted: {error}", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2))
    return 0


def _admin(args: argparse.Namespace) -> AdminClient:
    token = os.environ.get(TOKEN_ENV, "")
    if not args.coordinator or not token:
        raise SystemExit(
            f"Set OPENWARE_COORDINATOR_URL and {TOKEN_ENV}, for example in subnet/.env.local"
        )
    return AdminClient(args.coordinator, token)


def count_command(args: argparse.Namespace) -> int:
    """Sends what a native project's tests pass, as the development sim measured it."""
    rows = [line.split() for line in args.outcomes.read_text("utf-8").splitlines()]
    passing = [row[1] for row in rows if len(row) == 2 and row[0] == "passed"]
    if not passing:
        raise SystemExit(f"{args.outcomes} names no test that passed")
    body = {"project": args.project, "passing": passing, "reason": args.reason}
    try:
        listed = _admin(args).request("POST", "/v1/admin/count", body)
    except MergeError as error:
        print(f"Not counted: {error}", file=sys.stderr)
        return 1
    print(f"New: {len(listed['criteria'])} criteria met and {len(listed['bugs'])} bugs fixed")
    return 0


def merge_command(args: argparse.Namespace) -> int:
    """The owner's direct path: the project's change goes to main without a round."""
    client = _admin(args)
    repo = (args.repo or find_root()).resolve()
    try:
        change = project_change(repo, args.main, args.project, args.base)
        if change.tool_dir is None:
            raise PatchError(f"{args.project} is no project of this repository")
        _say_left_out(change, "are not part of the merge")
        state = owner_merge(client, change, args.reason, args.wait_minutes * 60)
    except (PatchError, MergeError) as error:
        print(f"Not merged: {error}", file=sys.stderr)
        return 1
    merged = state["status"] == "merged"
    print("\n".join(outcome_lines(state)), file=sys.stdout if merged else sys.stderr)
    return 0 if merged else 1


def status(args: argparse.Namespace) -> int:
    keys = _keys(args)
    client = _client(args)
    current = client.get("/v1/rounds/current")
    print(_clock(current))
    for row in client.get("/v1/submissions", hotkey=keys.hotkey_ss58, limit=args.limit):
        detail = f" {row['code']}" if row["code"] else ""
        print(
            f"  round {row['round']:>4} {row['project']:<14} {row['status']:<12} score {row['score']:.3f}{detail}"
        )
    scores = client.get("/v1/scores")
    mine = [s for s in scores["scores"] if s["hotkey"] == keys.hotkey_ss58]
    for item in mine:
        print(f"  moving score {item['project']}: {item['score']:.4f}")
    print(f"  weight share: {scores['weights'].get(keys.hotkey_ss58, 0):.4f}")
    return 0


def _network_options(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--coordinator", default=os.environ.get("OPENWARE_COORDINATOR_URL"))
    parser.add_argument("--chain", default=os.environ.get("OPENWARE_CHAIN_URL"))
    parser.add_argument("--netuid", type=int, default=int(os.environ.get("OPENWARE_NETUID", "0")))
    parser.add_argument("--wallet-name", default=None)
    parser.add_argument("--wallet-hotkey", default="default")
    parser.add_argument("--wallet-path", type=Path, default=None)
    parser.add_argument(
        "--dev-uri", default=None, help="Development key such as //Bob, for local chains"
    )


def main(argv: list[str] | None = None) -> int:
    load_local_env()
    parser = argparse.ArgumentParser(prog="miner", description="Miner tools")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser(
        "check", help="Run the whole harness on your working tree before submitting"
    )
    run.add_argument("--project", required=True, help="The project the change is for")
    run.add_argument("--base", default=None, help=BASE_HELP)
    run.add_argument("--json", action="store_true", help="Print the full score report")
    run.add_argument(
        "--save-patch", type=Path, default=None, help="Also write the patch that was checked"
    )
    add_common(run)
    # The base `miner submit` uses, so both commands build the same patch.
    run.set_defaults(main="origin/main")
    show = commands.add_parser("spec", help="Show open criteria and bugs, and the current round")
    show.add_argument("--project", default=None)
    show.add_argument("--all", action="store_true", help="Also list met criteria and fixed bugs")
    _network_options(show)
    send = commands.add_parser("submit", help="Seal, upload and commit one submission per project")
    send.add_argument("--project", action="append", required=True, help="Repeat for each project")
    send.add_argument("--base", default=None, help=BASE_HELP)
    send.add_argument("--repo", type=Path, default=None)
    send.add_argument("--cache", type=Path, default=default_cache(), help="Where check kept it")
    send.add_argument(
        "--main", default="origin/main", help="Ref that counts as main for base commits"
    )
    _network_options(send)
    state = commands.add_parser("status", help="Your submissions, scores and weight share")
    state.add_argument("--limit", type=int, default=20)
    _network_options(state)
    direct = commands.add_parser(
        "merge",
        help="Owner only: send a project's change straight to main, without a round",
        description=(
            "The subnet owner's command. Sends the working tree's change for one project to the "
            "coordinator with the admin token. The coordinator checks that it is in scope, "
            "applies on main and builds, then merges it: no round, no validators, no winner "
            "check and no score."
        ),
    )
    direct.add_argument("--project", required=True, help="The project the change is for")
    direct.add_argument("--base", default=None, help=BASE_HELP)
    direct.add_argument("--repo", type=Path, default=None)
    direct.add_argument(
        "--main", default="origin/main", help="Ref that counts as main for base commits"
    )
    direct.add_argument("--coordinator", default=os.environ.get("OPENWARE_COORDINATOR_URL"))
    direct.add_argument("--reason", default="", help="Why, for the ledger and the commit message")
    direct.add_argument(
        "--wait-minutes", type=float, default=60, help="How long to wait for the outcome"
    )
    counted = commands.add_parser(
        "count",
        help="Owner only: list what a native project meets, as the development sim measured it",
    )
    counted.add_argument("--project", required=True)
    counted.add_argument(
        "--outcomes",
        type=Path,
        required=True,
        help="What `openware-devsim acceptance run --project <project>` printed",
    )
    counted.add_argument("--coordinator", default=os.environ.get("OPENWARE_COORDINATOR_URL"))
    counted.add_argument("--reason", default="", help="Why, for the ledger")
    args = parser.parse_args(argv)
    handlers = {
        "check": check,
        "spec": spec,
        "submit": submit_command,
        "status": status,
        "merge": merge_command,
        "count": count_command,
    }
    return handlers[args.command](args)


if __name__ == "__main__":
    sys.exit(main())
