"""Signed uploads of sealed blobs, paid for from alpha the coldkey burned on chain."""

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from openware_chain.chain import RAO_PER_ALPHA
from openware_coordinator.blobs import BlobStore
from openware_coordinator.context import controls
from openware_coordinator.models import Round, Upload, UploadPrice
from openware_indexer.follow import holder
from openware_indexer.models import BurnRow
from openware_shared.rounds import UploadSettings, price_after_upload, upload_price
from openware_shared.sealing import BLOB_MAGIC, sha256


class UploadRefusedError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


@dataclass(frozen=True, slots=True)
class UploadReceipt:
    blob_sha256: str
    price_rao: int
    credit_rao: int


def current_price_rao(session: Session, now: datetime, settings: UploadSettings) -> int:
    row = session.get(UploadPrice, 1)
    price = upload_price(
        row.price_alpha if row else 0.0, row.updated_at if row else None, now, settings
    )
    return round(price * RAO_PER_ALPHA)


def credit_rao(session: Session, coldkey: str) -> int:
    burned = session.scalar(
        select(func.coalesce(func.sum(BurnRow.amount_rao), 0)).where(BurnRow.coldkey == coldkey)
    )
    spent = session.scalar(
        select(func.coalesce(func.sum(Upload.price_rao), 0)).where(Upload.coldkey == coldkey)
    )
    return int(burned or 0) - int(spent or 0)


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
    price = current_price_rao(session, now, settings)
    available = credit_rao(session, coldkey)
    if available < price:
        raise UploadRefusedError(
            402, f"Upload price is {price} rao of alpha; burned credit is {available}"
        )
    blobs.put(digest, blob)
    session.add(
        Upload(
            blob_sha256=digest,
            round=round_number,
            hotkey=hotkey,
            coldkey=coldkey,
            project=project,
            bundle_sha256=bundle_sha256.lower(),
            size=len(blob),
            price_rao=price,
            created_at=now,
        )
    )
    state = session.get(UploadPrice, 1)
    next_price = price_after_upload(price / RAO_PER_ALPHA, settings)
    if state is None:
        session.add(UploadPrice(id=1, price_alpha=next_price, updated_at=now))
    else:
        state.price_alpha, state.updated_at = next_price, now
    return UploadReceipt(digest, price, available - price)
