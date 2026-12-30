import argparse
import logging
import os
import resource
import signal
import subprocess
import sys
import threading
from pathlib import Path

import uvicorn
from minio import Minio

from openware_chain.chain import Chain
from openware_chain.keys import keys_from_env
from openware_coordinator.api import create_app
from openware_coordinator.backups import S3Bucket, back_up, utc_now
from openware_coordinator.blobs import BlobStore, DirectoryBlobs, S3Blobs
from openware_coordinator.db import migrate, session_factory
from openware_coordinator.mirror import MirrorWorker
from openware_coordinator.owner_merges import OwnerMergeWorker
from openware_coordinator.service import Coordinator
from openware_coordinator.settings import Settings
from openware_coordinator.staging_review import StagingReviewWorker
from openware_coordinator.worker import RoundWorker
from openware_harness.git import clear_stale_locks

log = logging.getLogger("openware.coordinator")

OPEN_FILES = 65_536
CONNECTIONS = 1_000
"""Connections the API holds at once; more are answered 503."""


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


def run_backup(keep_days: int) -> int:
    """Backs up to OPENWARE_BACKUP_BUCKET with the blob store's S3 settings."""
    env = os.environ
    bucket = env.get("OPENWARE_BACKUP_BUCKET", "")
    if not (bucket and env.get("OPENWARE_S3_ENDPOINT")):
        raise SystemExit("Set OPENWARE_BACKUP_BUCKET and the OPENWARE_S3_* settings")
    client = Minio(
        env["OPENWARE_S3_ENDPOINT"],
        access_key=env.get("OPENWARE_S3_ACCESS_KEY", ""),
        secret_key=env.get("OPENWARE_S3_SECRET_KEY", ""),
        secure=env.get("OPENWARE_S3_SECURE", "true") == "true",
        region=env.get("OPENWARE_S3_REGION") or None,
    )
    back_up(
        S3Bucket(client, bucket), sys.stdin.buffer, Path(env["OPENWARE_REPO"]), keep_days, utc_now()
    )
    return 0


def allow_open_files() -> None:
    """Raises the soft limit on open files to what the system allows. The usual 1,024 is used up by
    as many connections, and then nothing can open a file or start git."""
    _, most = resource.getrlimit(resource.RLIMIT_NOFILE)
    wanted = OPEN_FILES if most == resource.RLIM_INFINITY else min(most, OPEN_FILES)
    resource.setrlimit(resource.RLIMIT_NOFILE, (wanted, most))


def supervise_api(host: str, port: int) -> int:
    """Runs the API in a process of its own, and starts it again whenever it ends, until this
    process is told to stop. Whatever is done to the public API then leaves the rounds alone."""
    command = [sys.executable, "-m", "openware_coordinator.cli", "api", "--host", host]
    stopping = threading.Event()

    def stop(*_: object) -> None:
        stopping.set()
        process.terminate()

    process = subprocess.Popen([*command, "--port", str(port)])
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    while True:
        code = process.wait()
        if stopping.is_set():
            return 0
        log.error("The API ended with exit code %s; starting it again", code)
        stopping.wait(1)
        if stopping.is_set():
            return 0
        process = subprocess.Popen([*command, "--port", str(port)])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="openware-coordinator", description="Run the subnet coordinator"
    )
    commands = parser.add_subparsers(dest="command", required=True)
    serve = commands.add_parser(
        "serve", help="Migrate the database, run the round loop and the API"
    )
    api = commands.add_parser("api", help="Run the API alone, as serve does in its own process")
    for command in (serve, api):
        command.add_argument("--host", default="0.0.0.0")  # noqa: S104
        command.add_argument("--port", type=int, default=8000)
    commands.add_parser("migrate", help="Apply database migrations")
    backup = commands.add_parser(
        "backup",
        help="Store a Postgres dump read from standard input and a bundle of main in the backup "
        "bucket, and remove backups older than --keep-days",
    )
    backup.add_argument("--keep-days", type=int, default=30)
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    if args.command == "backup":
        return run_backup(args.keep_days)
    settings = Settings.from_env()
    allow_open_files()
    if args.command == "api":
        uvicorn.run(
            create_app(build(settings)), host=args.host, port=args.port, log_level="warning",
            limit_concurrency=CONNECTIONS,
        )  # fmt: skip
        return 0
    migrate(settings.database_url)
    if args.command == "migrate":
        return 0
    coordinator = build(settings)
    # Whatever git an earlier run started has ended with it, so its locks are nobody's.
    for repo in (settings.repo, Path(settings.public_remote or settings.repo)):
        if removed := clear_stale_locks(repo, older_than=0):
            log.warning("Removed locks an earlier run left in %s: %s", repo, ", ".join(removed))
    worker = RoundWorker(coordinator)
    threading.Thread(target=worker.run, name="rounds", daemon=True).start()
    threading.Thread(
        target=StagingReviewWorker(coordinator).run, name="staging-review", daemon=True
    ).start()
    threading.Thread(
        target=OwnerMergeWorker(coordinator).run, name="owner-merges", daemon=True
    ).start()
    if settings.public_remote:
        mirror = MirrorWorker(coordinator, settings.public_remote)
        threading.Thread(target=mirror.run, name="mirror", daemon=True).start()
    return supervise_api(args.host, args.port)


if __name__ == "__main__":
    sys.exit(main())
