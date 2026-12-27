"""Sealed submission formats: the bundle, its AES-256-GCM blob, and the commitment plaintext.

The normative description and test vectors are in docs/formats.md and shared/tests/vectors/.
"""

import hashlib
import json
import os
import re
import struct
from dataclasses import dataclass
from typing import Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from openware_shared.text import clean_json

BUNDLE_FORMAT = 1
BLOB_MAGIC = b"OPENWAREB1\x00"
NONCE_BYTES = 12
KEY_BYTES = 32
DIGEST_BYTES = 32
COMMITMENT_VERSION = 1
FIELD_PLAINTEXT_LIMIT = 780
"""A timelocked field holds 1,024 bytes of ciphertext, and timelock encryption adds 244."""
MAX_FIELDS = 3
PROJECT_ID = re.compile(r"^[a-z][a-z0-9-]{0,62}$")
_HEADER = struct.Struct(">BQB")


class SealError(ValueError):
    """A bundle, blob or commitment is malformed or does not match its digest."""


def sha256(data: bytes) -> bytes:
    return hashlib.sha256(data).digest()


def new_key() -> bytes:
    return os.urandom(KEY_BYTES)


@dataclass(frozen=True, slots=True)
class Bundle:
    project: str
    manifest: dict[str, Any]
    patch: str

    def encode(self) -> bytes:
        body = {
            "format": BUNDLE_FORMAT,
            "project": self.project,
            "manifest": self.manifest,
            "patch": self.patch,
        }
        return json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()

    @classmethod
    def decode(cls, data: bytes) -> "Bundle":
        try:
            body = json.loads(data.decode())
            readable = clean_json(body) == body
        except (ValueError, RecursionError) as error:
            # ValueError covers bad UTF-8, bad JSON and integers past the interpreter's digit limit.
            raise SealError(f"The bundle is not JSON: {error}") from error
        if not readable:
            raise SealError(
                "The bundle holds a NUL byte or half a character pair, which is not text"
            )
        if not isinstance(body, dict) or body.get("format") != BUNDLE_FORMAT:
            raise SealError(f"The bundle format is not {BUNDLE_FORMAT}")
        project, manifest, patch = body.get("project"), body.get("manifest"), body.get("patch")
        if not isinstance(project, str) or not isinstance(manifest, dict):
            raise SealError("The bundle needs a project and a manifest")
        if not isinstance(patch, str) or manifest.get("project") != project:
            raise SealError("The bundle needs a patch, and its manifest must name its project")
        return cls(project, manifest, patch)


def seal(bundle: bytes, key: bytes, nonce: bytes | None = None) -> bytes:
    """`BLOB_MAGIC || nonce || AES-256-GCM(bundle)`, with the magic as associated data."""
    if len(key) != KEY_BYTES:
        raise SealError(f"The key must be {KEY_BYTES} bytes")
    nonce = nonce if nonce is not None else os.urandom(NONCE_BYTES)
    return BLOB_MAGIC + nonce + AESGCM(key).encrypt(nonce, bundle, BLOB_MAGIC)


def open_sealed(blob: bytes, key: bytes) -> bytes:
    head = len(BLOB_MAGIC) + NONCE_BYTES
    if len(blob) <= head or not blob.startswith(BLOB_MAGIC):
        raise SealError("The blob does not start with the sealed bundle header")
    if len(key) != KEY_BYTES:
        raise SealError(f"The key must be {KEY_BYTES} bytes")
    try:
        return AESGCM(key).decrypt(blob[len(BLOB_MAGIC) : head], blob[head:], BLOB_MAGIC)
    except InvalidTag as error:
        raise SealError("The key does not open the blob") from error


@dataclass(frozen=True, slots=True)
class CommitmentEntry:
    project: str
    blob_sha256: bytes
    bundle_sha256: bytes
    key: bytes

    def encode(self) -> bytes:
        name = self.project.encode()
        return bytes([len(name)]) + name + self.blob_sha256 + self.bundle_sha256 + self.key


def _check(entry: CommitmentEntry) -> None:
    if not PROJECT_ID.match(entry.project):
        raise SealError(f"Invalid project id {entry.project!r}")
    sizes = (len(entry.blob_sha256), len(entry.bundle_sha256), len(entry.key))
    if sizes != (DIGEST_BYTES, DIGEST_BYTES, KEY_BYTES):
        raise SealError("Digests and keys must be 32 bytes each")


def encode_commitment(round_number: int, entries: list[CommitmentEntry]) -> list[bytes]:
    """One plaintext per timelocked field: `version, round, count, entries`, each within the limit."""
    if not entries:
        raise SealError("A commitment needs at least one submission")
    if len({e.project for e in entries}) != len(entries):
        raise SealError("A commitment holds at most one submission per project")
    fields: list[list[bytes]] = [[]]
    for entry in entries:
        _check(entry)
        encoded = entry.encode()
        used = _HEADER.size + sum(len(e) for e in fields[-1])
        if fields[-1] and used + len(encoded) > FIELD_PLAINTEXT_LIMIT:
            fields.append([])
        fields[-1].append(encoded)
    if len(fields) > MAX_FIELDS:
        raise SealError(f"Too many submissions for one commitment ({len(entries)})")
    return [
        _HEADER.pack(COMMITMENT_VERSION, round_number, len(chunk)) + b"".join(chunk)
        for chunk in fields
    ]


def decode_commitment_field(data: bytes) -> tuple[int, list[CommitmentEntry]]:
    """The round number and entries of one revealed field."""
    if len(data) < _HEADER.size:
        raise SealError("The commitment is too short")
    version, round_number, count = _HEADER.unpack_from(data)
    if version != COMMITMENT_VERSION:
        raise SealError(f"Unknown commitment version {version}")
    entries, offset = [], _HEADER.size
    for _ in range(count):
        if offset >= len(data):
            raise SealError("The commitment ends early")
        length = data[offset]
        offset += 1
        end = offset + length + 2 * DIGEST_BYTES + KEY_BYTES
        if end > len(data):
            raise SealError("The commitment ends early")
        name = data[offset : offset + length]
        offset += length
        digests = data[offset:end]
        offset = end
        try:
            project = name.decode()
        except UnicodeDecodeError as error:
            raise SealError("The project id is not UTF-8") from error
        entry = CommitmentEntry(project, digests[:32], digests[32:64], digests[64:96])
        _check(entry)
        entries.append(entry)
    if offset != len(data):
        raise SealError("The commitment has trailing bytes")
    return round_number, entries


def decode_commitment(fields: list[bytes]) -> tuple[int, list[CommitmentEntry]]:
    """Every field of one commitment must name the same round, and each project appears once."""
    decoded = [decode_commitment_field(field) for field in fields]
    rounds = {round_number for round_number, _ in decoded}
    if len(rounds) != 1:
        raise SealError("The fields of one commitment name different rounds")
    entries = [entry for _, chunk in decoded for entry in chunk]
    if len({e.project for e in entries}) != len(entries):
        raise SealError("The commitment names a project twice")
    return rounds.pop(), entries
