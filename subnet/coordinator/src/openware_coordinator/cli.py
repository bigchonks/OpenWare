import argparse
import logging
import sys
import threading

import uvicorn

from openware_chain.chain import Chain
from openware_chain.keys import keys_from_env
from openware_coordinator.api import create_app
from openware_coordinator.audit import AuditWorker
from openware_coordinator.blobs import BlobStore, DirectoryBlobs, S3Blobs
from openware_coordinator.db import migrate, session_factory
from openware_coordinator.mirror import MirrorWorker
from openware_coordinator.owner_merges import OwnerMergeWorker
from openware_coordinator.service import Coordinator
from openware_coordinator.settings import Settings
from openware_coordinator.worker import RoundWorker


def blob_store(settings: Settings) -> BlobStore:
    if settings.s3_endpoint:
        return S3Blobs(
            settings.s3_endpoint,
            settings.s3_bucket,
            settings.s3_access_key,
            settings.s3_secret_key,
            settings.s3_secure,
            settings.s3_region,
        )
    if settings.blob_dir is None:
        raise SystemExit("Set OPENWARE_S3_ENDPOINT or OPENWARE_BLOB_DIR")
    return DirectoryBlobs(settings.blob_dir)


def build(settings: Settings) -> Coordinator:
    return Coordinator(
        settings=settings,
        sessions=session_factory(settings.database_url),
        keys=keys_from_env("OPENWARE_COORDINATOR"),
        chain=Chain(settings.chain_url, settings.netuid),
        blobs=blob_store(settings),
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="openware-coordinator", description="Run the subnet coordinator"
    )
    commands = parser.add_subparsers(dest="command", required=True)
    serve = commands.add_parser(
        "serve", help="Migrate the database, run the round loop and the API"
    )
    serve.add_argument("--host", default="0.0.0.0")  # noqa: S104
    serve.add_argument("--port", type=int, default=8000)
    commands.add_parser("migrate", help="Apply database migrations")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    settings = Settings.from_env()
    migrate(settings.database_url)
    if args.command == "migrate":
        return 0
    coordinator = build(settings)
    worker = RoundWorker(coordinator)
    threading.Thread(target=worker.run, name="rounds", daemon=True).start()
    threading.Thread(target=AuditWorker(coordinator).run, name="audit", daemon=True).start()
    threading.Thread(
        target=OwnerMergeWorker(coordinator).run, name="owner-merges", daemon=True
    ).start()
    if settings.public_remote:
        mirror = MirrorWorker(coordinator, settings.public_remote)
        threading.Thread(target=mirror.run, name="mirror", daemon=True).start()
    uvicorn.run(create_app(coordinator), host=args.host, port=args.port, log_level="warning")
    return 0


if __name__ == "__main__":
    sys.exit(main())
