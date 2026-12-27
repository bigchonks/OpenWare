import argparse
import logging
import os
import sys
from pathlib import Path

from openware_chain.chain import Chain
from openware_chain.coordinator_client import CoordinatorClient
from openware_chain.keys import keys_from_env
from openware_harness.cli import default_cache
from openware_harness.local_env import load_local_env
from openware_harness.sandbox.lanes import parallel_from_env
from openware_validator.loop import Validator, ValidatorSettings


def _optional_path(name: str) -> Path | None:
    value = os.environ.get(name)
    return Path(value) if value else None


def main(argv: list[str] | None = None) -> int:
    load_local_env()
    parser = argparse.ArgumentParser(
        prog="openware-validator",
        description="Evaluate revealed submissions, post signed score reports and set weights",
    )
    parser.add_argument("--coordinator", default=os.environ.get("OPENWARE_COORDINATOR_URL"))
    parser.add_argument("--chain", default=os.environ.get("OPENWARE_CHAIN_URL"))
    parser.add_argument("--netuid", type=int, default=int(os.environ.get("OPENWARE_NETUID", "0")))
    parser.add_argument(
        "--repo-url", default=os.environ.get("OPENWARE_REPO_URL"), help="Git URL of the repository"
    )
    parser.add_argument(
        "--state",
        type=Path,
        default=_optional_path("OPENWARE_VALIDATOR_STATE") or Path.home() / ".openware-validator",
    )
    parser.add_argument("--cache", type=Path, default=default_cache())
    args = parser.parse_args(argv)
    if not (args.coordinator and args.chain and args.netuid and args.repo_url):
        parser.error(
            "--coordinator, --chain, --netuid and --repo-url are required (or OPENWARE_* variables)"
        )
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    keys = keys_from_env("OPENWARE_VALIDATOR")
    settings = ValidatorSettings(
        state=args.state,
        cache=args.cache,
        repo_url=args.repo_url,
        work=_optional_path("OPENWARE_VALIDATOR_WORK"),
        evidence_script=_optional_path("OPENWARE_EVIDENCE_SCRIPT"),
        run_benchmarks=os.environ.get("OPENWARE_BENCHMARKS", "true") == "true",
        bench_inputs=_optional_path("OPENWARE_BENCH_INPUTS"),
        parallel=parallel_from_env(),
    )
    validator = Validator(
        keys, Chain(args.chain, args.netuid), CoordinatorClient(args.coordinator, keys), settings
    )
    validator.run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
