"""Checks each evaluation task against the chain and the blob before running the harness on it."""

from dataclasses import dataclass
from typing import Any, Protocol

from openware_shared.sealing import Bundle, SealError, decode_commitment, open_sealed, sha256


class RevealSource(Protocol):
    def revealed(self, hotkey: str, block: int | None = None) -> list[tuple[bytes, int]]: ...


@dataclass(frozen=True, slots=True)
class Task:
    submission_id: str
    project: str
    hotkey: str
    coldkey: str
    round_submitted: int
    commit_block: int
    revealed_block: int
    blob_sha256: str
    bundle_sha256: str
    key: str
    carry_over: bool
    context: dict[str, Any]

    @classmethod
    def from_json(cls, data: dict[str, Any]) -> "Task":
        return cls(**{k: data[k] for k in cls.__slots__})


def task_bundle(task: Task, encoded: bytes) -> Bundle:
    """The opened bundle, which must be for the project its task is filed under: the harness
    evaluates the bundle's project, and the ledger credits the score to the task's."""
    bundle = Bundle.decode(encoded)
    if bundle.project != task.project:
        raise SealError(f"The bundle is for {bundle.project}, the task for {task.project}")
    return bundle


def verify_task(chain: RevealSource, task: Task, blob: bytes) -> Bundle:
    """The chain's reveal must name this blob, bundle digest and key, the blob must open with it,
    and the bundle inside must be for the task's project.

    Raises SealError: the coordinator handed out something the miner never committed.
    """
    fields = [
        data
        for data, at in chain.revealed(task.hotkey, task.revealed_block)
        if at == task.revealed_block
    ]
    if not fields:
        raise SealError(f"No reveal for {task.hotkey} at block {task.revealed_block}")
    round_number, entries = decode_commitment(fields)
    if round_number != task.round_submitted:
        raise SealError("The revealed commitment names another round")
    entry = next((e for e in entries if e.project == task.project), None)
    if entry is None:
        raise SealError(f"The revealed commitment has no entry for {task.project}")
    expected = (entry.blob_sha256.hex(), entry.bundle_sha256.hex(), entry.key.hex())
    if expected != (task.blob_sha256, task.bundle_sha256, task.key):
        raise SealError("The task's digests or key differ from the revealed commitment")
    if sha256(blob).hex() != task.blob_sha256:
        raise SealError("The blob does not match its digest")
    bundle = open_sealed(blob, entry.key)
    if sha256(bundle).hex() != task.bundle_sha256:
        raise SealError("The bundle does not match its digest")
    return task_bundle(task, bundle)
