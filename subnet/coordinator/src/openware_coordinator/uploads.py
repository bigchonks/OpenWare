"""Signed uploads of sealed blobs, within the limits of a round."""

import logging
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from openware_coordinator.blobs import BlobStore
from openware_coordinator.context import controls
from openware_coordinator.models import Round, Submission, Upload
from openware_indexer.follow import holder
from openware_shared.rounds import UploadSettings
from openware_shared.sealing import BLOB_MAGIC, sha256

log = logging.getLogger(__name__)

UPLOADS_KEPT = 3
"""A miner's newest uploads for one project that stay until the round closes. Only the last one
counts, but the commitment that names it may not have reached the chain yet, or may never."""


class UploadRefusedError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


@dataclass(frozen=True, slots=True)
class UploadReceipt:
    blob_sha256: str
    replaced: list[str] = field(default_factory=list)
    """Earlier uploads this one pushed out, whose blobs can go once this one is recorded."""


def miners_by_project(session: Session, round_number: int) -> dict[str, int]:
    """How many miners have uploaded for each project in a round."""
    rows = session.execute(
        select(Upload.project, func.count(func.distinct(Upload.hotkey)))
        .where(Upload.round == round_number)
        .group_by(Upload.project)
    )
    return dict(rows.tuples().all())


def _require_place(
    session: Session, hotkey: str, project: str, round_number: int, settings: UploadSettings
) -> None:
    """A miner that already uploaded for the project this round has its place."""
    mine = set(
        session.scalars(
            select(Upload.project).where(Upload.round == round_number, Upload.hotkey == hotkey)
        )
    )
    if project in mine:
        return
    if len(mine) >= settings.projects_per_miner:
        raise UploadRefusedError(
            409,
            f"A miner may submit to {settings.projects_per_miner} project(s) a round, and this "
            f"hotkey already did: {', '.join(sorted(mine))}",
        )
    if miners_by_project(session, round_number).get(project, 0) >= settings.miners_per_project:
        raise UploadRefusedError(
            409,
            f"{project} already has its {settings.miners_per_project} miners this round. Submit "
            "to another project, or here in the next round",
        )


def accept_upload(
    session: Session,
    blobs: BlobStore,
    hotkey: str,
    project: str,
    bundle_sha256: str,
    round_number: int,
    blob: bytes,
    now: datetime,
    settings: UploadSettings,
    projects: set[str],
) -> UploadReceipt:
    registration = holder(session, hotkey)
    if registration is None:
        raise UploadRefusedError(403, "The hotkey is not registered on the subnet")
    coldkey = registration[1]
    if coldkey in controls(session, "coldkey_banned"):
        raise UploadRefusedError(403, "The coldkey is banned")
    if project not in projects or project in controls(session, "project_paused"):
        raise UploadRefusedError(409, f"Project {project} is unknown or paused")
    row = session.get(Round, round_number)
    if row is None or row.status != "open" or not row.opens_at <= now < row.closes_at:
        raise UploadRefusedError(409, f"Round {round_number} is not open")
    if len(blob) > settings.max_blob_kb * 1024 or not blob.startswith(BLOB_MAGIC):
        raise UploadRefusedError(
            413, f"The blob must be a sealed bundle of at most {settings.max_blob_kb} KB"
        )
    if len(bundle_sha256) != 64:
        raise UploadRefusedError(400, "bundle_sha256 must be 64 hex characters")
    digest = sha256(blob).hex()
    if session.get(Upload, digest) is not None:
        raise UploadRefusedError(409, "This blob was already uploaded")
    _require_place(session, hotkey, project, round_number, settings)
    blobs.put(digest, blob)
    earlier = session.scalars(
        select(Upload)
        .where(Upload.round == round_number, Upload.hotkey == hotkey, Upload.project == project)
        .order_by(Upload.created_at.desc())
    ).all()
    pushed_out = earlier[UPLOADS_KEPT - 1 :]
    for upload in pushed_out:
        session.delete(upload)
    session.add(
        Upload(
            blob_sha256=digest,
            round=round_number,
            hotkey=hotkey,
            coldkey=coldkey,
            project=project,
            bundle_sha256=bundle_sha256.lower(),
            size=len(blob),
            created_at=now,
        )
    )
    return UploadReceipt(digest, [upload.blob_sha256 for upload in pushed_out])


def delete_blobs(blobs: BlobStore, digests: list[str]) -> list[str]:
    """Deletes blobs nothing refers to any more, and returns the ones that are gone. One that the
    store fails to delete only takes up space, so it stops nothing."""
    gone = []
    for digest in digests:
        try:
            blobs.delete(digest)
        except Exception:
            log.warning("Could not delete the unused blob %s", digest, exc_info=True)
            break
        gone.append(digest)
    return gone


def drop_unused(sessions: sessionmaker[Session], blobs: BlobStore, round_number: int) -> int:
    """Deletes the uploads up to a taken-in round that became no submission: replaced ones, and ones
    never committed or rejected. Returns how many went. Any left are tried again after the next
    round."""
    with sessions() as session:
        unused = session.scalars(
            select(Upload.blob_sha256).where(
                Upload.round <= round_number,
                Upload.blob_sha256.not_in(select(Submission.blob_sha256)),
            )
        ).all()
    gone = delete_blobs(blobs, list(unused))
    with sessions.begin() as session:
        for digest in gone:
            session.delete(session.get_one(Upload, digest))
    return len(gone)
