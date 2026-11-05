import argparse
import logging
import os
import sys
from pathlib import Path

from suite_harness.cli import default_cache
from suite_harness.local_env import load_local_env
from suite_releaser.client import ReleaseApi
from suite_releaser.loop import Releaser, ReleaserSettings


def main(argv: list[str] | None = None) -> int:
    load_local_env()
    parser = argparse.ArgumentParser(
        prog="suite-releaser",
        description="Build every new commit on main and publish changed tools to staging",
    )
    parser.add_argument("--repo-url", default=os.environ.get("SUITE_REPO_URL"))
    parser.add_argument("--api", default=os.environ.get("SUITE_RELEASE_API"))
    parser.add_argument("--coordinator", default=os.environ.get("SUITE_COORDINATOR_URL"))
    parser.add_argument(
        "--state",
        type=Path,
        default=Path(os.environ.get("SUITE_RELEASER_STATE", Path.home() / ".suite-releaser")),
    )
    parser.add_argument("--cache", type=Path, default=default_cache())
    parser.add_argument(
        "--interval", type=float, default=float(os.environ.get("SUITE_RELEASER_INTERVAL", "15"))
    )
    parser.add_argument("--once", action="store_true", help="Release main once and exit")
    args = parser.parse_args(argv)
    token = os.environ.get("SUITE_RELEASE_TOKEN", "")
    if not (args.repo_url and args.api and token):
        parser.error("--repo-url, --api and SUITE_RELEASE_TOKEN are required")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    settings = ReleaserSettings(
        repo_url=args.repo_url,
        state=args.state,
        cache=args.cache,
        coordinator_url=args.coordinator,
        interval_seconds=args.interval,
    )
    releaser = Releaser(settings, ReleaseApi(args.api, token))
    if args.once:
        releaser.run_once()
    else:
        releaser.run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
