import argparse
import json
import sys
from pathlib import Path

from suite_harness.cli import add_common, config_from, local_context
from suite_harness.local_env import load_local_env
from suite_harness.pipeline import Submission, evaluate
from suite_miner.patch import merge_base, working_tree_patch
from suite_miner.summary import summarise
from suite_shared.repo import find_root, read_yaml


def check(args: argparse.Namespace) -> int:
    repo = (args.repo or find_root()).resolve()
    manifest = read_yaml(args.manifest)
    base = manifest.get("base_commit") or merge_base(repo, args.main)
    manifest["base_commit"] = base
    patch = working_tree_patch(repo, base)
    if args.save_patch:
        args.save_patch.write_text(patch)
    report = evaluate(
        config_from(args, "miner-check"), Submission(patch, manifest, local_context("miner-check"))
    )
    print(json.dumps(report, indent=2) if args.json else summarise(report))
    return 0 if report["status"] == "scored" else 1


def main(argv: list[str] | None = None) -> int:
    load_local_env()
    parser = argparse.ArgumentParser(prog="miner", description="Miner tools")
    commands = parser.add_subparsers(dest="command", required=True)
    run = commands.add_parser(
        "check", help="Run the whole harness on your working tree before submitting"
    )
    run.add_argument(
        "--manifest", type=Path, required=True, help="Contribution manifest (manifest.yaml)"
    )
    run.add_argument("--json", action="store_true", help="Print the full score report")
    run.add_argument(
        "--save-patch", type=Path, default=None, help="Also write the patch that was checked"
    )
    add_common(run)
    args = parser.parse_args(argv)
    return check(args)


if __name__ == "__main__":
    sys.exit(main())
