import argparse
import logging
import os
import sys
from pathlib import Path

from openware_harness.cli import default_cache
from openware_harness.local_env import load_local_env
from openware_releaser.client import ReleaseApi
from openware_releaser.downloads import Downloads
from openware_releaser.loop import Releaser, ReleaserSettings


def main(argv: list[str] | None = None) -> int:
    load_local_env()
    parser = argparse.ArgumentParser(
        prog="openware-releaser",
        description="Build every new commit on main and publish changed tools to staging",
    )
    parser.add_argument("--repo-url", default=os.environ.get("OPENWARE_REPO_URL"))
    parser.add_argument("--api", default=os.environ.get("OPENWARE_RELEASE_API"))
    parser.add_argument(
        "--state",
        type=Path,
        default=Path(os.environ.get("OPENWARE_RELEASER_STATE", Path.home() / ".openware-releaser")),
    )
    parser.add_argument("--cache", type=Path, default=default_cache())
    parser.add_argument(
        "--interval", type=float, default=float(os.environ.get("OPENWARE_RELEASER_INTERVAL", "15"))
    )
    parser.add_argument("--once", action="store_true", help="Release main once and exit")
    args = parser.parse_args(argv)
    token = os.environ.get("OPENWARE_RELEASE_TOKEN", "")
    if not (args.repo_url and args.api and token):
        parser.error("--repo-url, --api and OPENWARE_RELEASE_TOKEN are required")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    settings = ReleaserSettings(
        repo_url=args.repo_url,
        state=args.state,
        cache=args.cache,
        interval_seconds=args.interval,
        downloads=Downloads.from_env(os.environ),
    )
    releaser = Releaser(settings, ReleaseApi(args.api, token))
    if args.once:
        releaser.run_once()
    else:
        releaser.run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
