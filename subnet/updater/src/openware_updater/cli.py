import argparse
import json
import logging
import os
import sys
from datetime import UTC, datetime
from pathlib import Path

import httpx

from openware_chain.chain import Chain
from openware_chain.keys import keys_from_env
from openware_shared.images import ImageRelease, sign_release
from openware_shared.incentives import WEIGHTS_VERSION
from openware_shared.local_env import load_local_env
from openware_updater.docker import ComposeService
from openware_updater.loop import Updater, UpdaterSettings


def sign(args: argparse.Namespace) -> int:
    keys = keys_from_env("OPENWARE_OWNER")
    created = datetime.now(UTC).isoformat()
    release = sign_release(args.image, args.weights_version, created, keys.hotkey_ss58, keys.sign)
    print(json.dumps(release.to_json(), indent=2))
    return 0


def publish(args: argparse.Namespace) -> int:
    token = os.environ.get("OPENWARE_ADMIN_TOKEN", "")
    if not args.coordinator or not token:
        raise SystemExit(
            "Set OPENWARE_COORDINATOR_URL and OPENWARE_ADMIN_TOKEN, for example in subnet/.env.local"
        )
    release = ImageRelease.from_json(json.loads(Path(args.file).read_text()))
    response = httpx.post(
        f"{args.coordinator.rstrip('/')}/v1/admin/image",
        json=release.to_json(),
        headers={"Authorization": f"Bearer {token}"},
        timeout=30,
    )
    if response.status_code >= 400:
        print(f"Refused ({response.status_code}): {response.text}", file=sys.stderr)
        return 1
    print(f"Published {release.image}")
    return 0


def run(args: argparse.Namespace) -> int:
    chain = Chain(os.environ["OPENWARE_CHAIN_URL"], int(os.environ["OPENWARE_NETUID"]))
    service = ComposeService(
        directory=Path(os.environ.get("OPENWARE_UPDATER_COMPOSE_DIR", "/deploy")),
        service=os.environ.get("OPENWARE_UPDATER_SERVICE", "validator"),
        project=os.environ.get("COMPOSE_PROJECT_NAME") or None,
    )
    settings = UpdaterSettings(
        coordinator_url=args.coordinator,
        state=Path(os.environ.get("OPENWARE_UPDATER_STATE", "/state")),
        interval_seconds=args.interval,
    )
    updater = Updater(settings, chain.owner_hotkey, service)
    if args.once:
        updater.step()
    else:
        updater.run()
    return 0


def main(argv: list[str] | None = None) -> int:
    load_local_env()
    parser = argparse.ArgumentParser(
        prog="openware-updater", description="Signed image updates for validators"
    )
    commands = parser.add_subparsers(dest="command", required=True)
    signing = commands.add_parser("sign", help="Owner: sign an image digest for validators to run")
    signing.add_argument("image", help="An image pinned by digest: <name>@sha256:<64 hex>")
    signing.add_argument("--weights-version", type=int, default=WEIGHTS_VERSION)
    signing.set_defaults(handler=sign)
    publishing = commands.add_parser("publish", help="Owner: publish a signed release")
    publishing.add_argument("file", help="The JSON that `sign` printed")
    publishing.set_defaults(handler=publish)
    running = commands.add_parser("run", help="Validator: keep the validator on the signed image")
    running.add_argument("--once", action="store_true", help="Check once and exit")
    running.add_argument(
        "--interval", type=float, default=float(os.environ.get("OPENWARE_UPDATER_INTERVAL", "60"))
    )
    running.set_defaults(handler=run)
    for command in (publishing, running):
        command.add_argument(
            "--coordinator", default=os.environ.get("OPENWARE_COORDINATOR_URL", "")
        )
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    handler = args.handler
    return int(handler(args))


if __name__ == "__main__":
    sys.exit(main())
