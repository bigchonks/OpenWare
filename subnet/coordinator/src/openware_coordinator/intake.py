"""Turns a closed round's revealed commitments into submissions, checking every seal."""

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from openware_coordinator.blobs import BlobStore
from openware_coordinator.models import Round, Submission, Upload
from openware_indexer.follow import registered
from openware_indexer.models import CommitmentRow, RevealRow
from openware_shared.errors import ErrorCode
from openware_shared.sealing import (
    Bundle,
    CommitmentEntry,
    SealError,
    decode_commitment,
    open_sealed,
    sha256,
)


@dataclass(frozen=True, slots=True)
class Commitment:
    hotkey: str
    block: int
    event_index: int
    timestamp: datetime


@dataclass(frozen=True, slots=True)
class Rejected:
    """A commitment entry that cannot become a submission, recorded in the ledger."""

    round: int
    hotkey: str
    project: str
    code: ErrorCode
    message: str


def submission_id(round_number: int, project: str, hotkey: str) -> str:
    return f"{round_number}-{project}-{hotkey}"


def commitments(session: Session, round_row: Round) -> list[Commitment]:
    """The last commitment of each hotkey sealed to this round's closing drand round."""
    rows = session.scalars(
        select(CommitmentRow)
        .where(CommitmentRow.reveal_round == round_row.close_drand_round)
        .order_by(CommitmentRow.block, CommitmentRow.event_index)
    )
    latest: dict[str, CommitmentRow] = {}
    for row in rows:
        latest[row.hotkey] = row
    return [Commitment(r.hotkey, r.block, r.event_index, r.timestamp) for r in latest.values()]


def reveal_fields(
    session: Session, commitment: Commitment
) -> tuple[int, datetime, list[bytes]] | None:
    """The fields revealed in the first reveal block after the commitment, in field order."""
    rows = list(
        session.scalars(
            select(RevealRow)
            .where(RevealRow.hotkey == commitment.hotkey, RevealRow.block > commitment.block)
            .order_by(RevealRow.block, RevealRow.field_index)
        )
    )
    if not rows:
        return None
    block = rows[0].block
    chosen = [r for r in rows if r.block == block]
    return block, chosen[0].timestamp, [r.data for r in chosen]


def replaced(session: Session, commitment: Commitment, reveal_block: int | None) -> bool:
    """Whether the hotkey committed again before the chain revealed this commitment.

    A new commitment overwrites the hotkey's earlier one on the chain, so the earlier one is never
    revealed and a reveal that follows belongs to the new one. Accepting that reveal would let a
    miner choose what to submit after the round closed. The chain reveals at the start of a
    block, so a commitment in the reveal block itself came after the reveal.
    """
    later = select(CommitmentRow.id).where(
        CommitmentRow.hotkey == commitment.hotkey,
        or_(
            CommitmentRow.block > commitment.block,
            and_(
                CommitmentRow.block == commitment.block,
                CommitmentRow.event_index > commitment.event_index,
            ),
        ),
    )
    if reveal_block is not None:
        later = later.where(CommitmentRow.block < reveal_block)
    return session.scalars(later.limit(1)).first() is not None


def all_revealed(session: Session, round_row: Round) -> bool:
    """Whether no commitment of the round still waits for the chain: each one was revealed, or
    was replaced and never will be."""
    for commitment in commitments(session, round_row):
        revealed = reveal_fields(session, commitment)
        if revealed is None and not replaced(session, commitment, None):
            return False
    return True


def _entry(  # noqa: PLR0911
    session: Session, blobs: BlobStore, round_row: Round, hotkey: str, entry: CommitmentEntry
) -> str | None:
    """Why the entry does not match its upload and blob, or None when everything matches."""
    upload = session.get(Upload, entry.blob_sha256.hex())
    if upload is None or upload.hotkey != hotkey or upload.round != round_row.number:
        return "No upload from this hotkey in this round matches the committed blob"
    if upload.project != entry.project or upload.bundle_sha256 != entry.bundle_sha256.hex():
        return "The committed project or bundle digest differs from the signed upload"
    blob = blobs.get(upload.blob_sha256)
    if blob is None or sha256(blob) != entry.blob_sha256:
        return "The stored blob is missing or does not match its digest"
    try:
        bundle = open_sealed(blob, entry.key)
        if sha256(bundle) != entry.bundle_sha256:
            return "The decrypted bundle does not match the committed digest"
        if Bundle.decode(bundle).project != entry.project:
            return "The bundle names another project"
    except SealError as error:
        return str(error)
    return None


def take_in(
    session: Session,
    blobs: BlobStore,
    round_row: Round,
    banned: set[str],
    paused: set[str],
    projects: set[str],
) -> tuple[list[Submission], list[Rejected]]:
    """Creates a pending submission for every valid entry; everything else is rejected with a reason."""
    holders = registered(session)
    accepted: list[Submission] = []
    rejected: list[Rejected] = []
    for commitment in sorted(commitments(session, round_row), key=lambda c: (c.block, c.hotkey)):
        revealed = reveal_fields(session, commitment)

        def reject(
            project: str, code: ErrorCode, message: str, hotkey: str = commitment.hotkey
        ) -> None:
            rejected.append(Rejected(round_row.number, hotkey, project, code, message))

        if replaced(session, commitment, revealed[0] if revealed else None):
            reject(
                "", ErrorCode.MINER_SEAL, "The commitment was replaced before the chain revealed it"
            )
            continue
        if revealed is None:
            reject("", ErrorCode.MINER_SEAL, "The chain did not reveal the commitment in time")
            continue
        reveal_block, revealed_at, fields = revealed
        try:
            round_number, entries = decode_commitment(fields)
        except SealError as error:
            reject("", ErrorCode.MINER_SEAL, str(error))
            continue
        holder = holders.get(commitment.hotkey)
        late = not (round_row.opens_at <= commitment.timestamp < round_row.closes_at)
        problem = (
            "The hotkey is not registered" if holder is None
            else "The coldkey is banned" if holder[1] in banned
            else "The commitment was made outside the round" if late or round_number != round_row.number
            else None
        )  # fmt: skip
        for entry in entries:
            if problem:
                reject(entry.project, ErrorCode.MINER_NOT_ELIGIBLE, problem)
                continue
            assert holder is not None
            if entry.project not in projects or entry.project in paused:
                reject(
                    entry.project, ErrorCode.MINER_NOT_ELIGIBLE, "The project is unknown or paused"
                )
                continue
            mismatch = _entry(session, blobs, round_row, commitment.hotkey, entry)
            if mismatch:
                reject(entry.project, ErrorCode.MINER_SEAL, mismatch)
                continue
            submission = Submission(
                id=submission_id(round_row.number, entry.project, commitment.hotkey),
                round=round_row.number,
                project=entry.project,
                hotkey=commitment.hotkey,
                coldkey=holder[1],
                uid=holder[0],
                commit_block=commitment.block,
                committed_at=commitment.timestamp,
                revealed_block=reveal_block,
                revealed_at=revealed_at,
                blob_sha256=entry.blob_sha256.hex(),
                bundle_sha256=entry.bundle_sha256.hex(),
                key_hex=entry.key.hex(),
                status="pending",
                carry_left=0,
                claim=0.0,
                score=0.0,
                fingerprints=[],
            )
            session.add(submission)
            accepted.append(submission)
    return accepted, rejected


def carried_over(
    session: Session, number: int, banned: set[str], paused: set[str], places: int
) -> tuple[list[Submission], list[Submission]]:
    """The earlier submissions that compete in the round again, and those with no place in it. A
    project takes `places` submissions a round: the round's own first, then earlier ones by claim.
    """
    taken = Counter(session.scalars(select(Submission.project).where(Submission.round == number)))
    competing: list[Submission] = []
    waiting: list[Submission] = []
    for submission in session.scalars(
        select(Submission)
        .where(Submission.status == "active", Submission.carry_left >= 1, Submission.round < number)
        .order_by(Submission.claim.desc(), Submission.commit_block, Submission.id)
    ):
        if submission.coldkey in banned or submission.project in paused:
            continue
        fits = taken[submission.project] < places
        taken[submission.project] += fits
        (competing if fits else waiting).append(submission)
    return competing, waiting


def replace_earlier(session: Session, accepted: list[Submission]) -> None:
    """Ends the earlier submissions of a miner to a project it submitted to again."""
    for new in accepted:
        for old in session.scalars(
            select(Submission).where(
                Submission.status == "active",
                Submission.hotkey == new.hotkey,
                Submission.project == new.project,
                Submission.round < new.round,
            )
        ):
            old.status, old.carry_left = "expired", 0
            old.message = f"Replaced by the miner's submission of round {new.round}"


def bundle_of(blobs: BlobStore, submission: Submission) -> Bundle:
    blob = blobs.get(submission.blob_sha256)
    if blob is None:
        raise SealError("The blob is missing")
    return Bundle.decode(open_sealed(blob, bytes.fromhex(submission.key_hex)))


def by_project(submissions: list[Submission]) -> dict[str, list[Submission]]:
    grouped: dict[str, list[Submission]] = defaultdict(list)
    for submission in submissions:
        grouped[submission.project].append(submission)
    return grouped
