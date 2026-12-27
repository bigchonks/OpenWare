import json
from pathlib import Path

import pytest

from openware_shared.sealing import (
    FIELD_PLAINTEXT_LIMIT,
    Bundle,
    CommitmentEntry,
    SealError,
    decode_commitment,
    decode_commitment_field,
    encode_commitment,
    new_key,
    open_sealed,
    seal,
    sha256,
)

VECTORS = json.loads((Path(__file__).parent / "vectors/sealing.json").read_text())


def entry(project: str, fill: int = 1) -> CommitmentEntry:
    return CommitmentEntry(
        project, bytes([fill]) * 32, bytes([fill + 1]) * 32, bytes([fill + 2]) * 32
    )


def test_vectors_bundle_and_blob() -> None:
    data = VECTORS["bundle"]
    bundle = Bundle(data["project"], data["manifest"], data["patch"])
    assert bundle.encode().hex() == data["encoded_hex"]
    assert sha256(bundle.encode()).hex() == data["sha256"]
    blob = VECTORS["blob"]
    key, nonce = bytes.fromhex(blob["key_hex"]), bytes.fromhex(blob["nonce_hex"])
    assert seal(bundle.encode(), key, nonce).hex() == blob["blob_hex"]
    assert open_sealed(bytes.fromhex(blob["blob_hex"]), key) == bundle.encode()


def test_vectors_commitment() -> None:
    data = VECTORS["commitment"]
    entries = [
        CommitmentEntry(
            e["project"],
            bytes.fromhex(e["blob_sha256"]),
            bytes.fromhex(e["bundle_sha256"]),
            bytes.fromhex(e["key_hex"]),
        )
        for e in data["entries"]
    ]
    fields = encode_commitment(data["round"], entries)
    assert [f.hex() for f in fields] == data["fields_hex"]
    assert decode_commitment(fields) == (data["round"], entries)


def test_seal_round_trip_and_wrong_key() -> None:
    key = new_key()
    blob = seal(b"bundle", key)
    assert open_sealed(blob, key) == b"bundle"
    with pytest.raises(SealError, match="does not open"):
        open_sealed(blob, new_key())
    with pytest.raises(SealError, match="header"):
        open_sealed(b"nonsense" * 10, key)


def test_tampered_blob_is_rejected() -> None:
    key = new_key()
    blob = bytearray(seal(b"bundle", key))
    blob[-1] ^= 1
    with pytest.raises(SealError):
        open_sealed(bytes(blob), key)


def test_bundle_must_name_its_project() -> None:
    bad = Bundle("pdf-toolkit", {"project": "example"}, "").encode()
    with pytest.raises(SealError, match="name its project"):
        Bundle.decode(bad)
    with pytest.raises(SealError, match="not JSON"):
        Bundle.decode(b"\xff")


@pytest.mark.parametrize(
    "payload",
    [
        b'{"format":1,"x":' + b"1" * 5000 + b"}",
        b'{"format":1,"x":' + b"[" * 100_000 + b"]" * 100_000 + b"}",
    ],
    ids=["integer past the digit limit", "nesting past the recursion limit"],
)
def test_json_the_parser_cannot_load_is_a_seal_error(payload: bytes) -> None:
    with pytest.raises(SealError, match="not JSON"):
        Bundle.decode(payload)


def test_many_projects_split_across_fields() -> None:
    entries = [entry(f"project-{i:02d}-name", i) for i in range(12)]
    fields = encode_commitment(7, entries)
    assert len(fields) == 2
    assert all(len(f) <= FIELD_PLAINTEXT_LIMIT for f in fields)
    assert decode_commitment(fields) == (7, entries)


def test_commitment_rules() -> None:
    with pytest.raises(SealError, match="at least one"):
        encode_commitment(1, [])
    with pytest.raises(SealError, match="one submission per project"):
        encode_commitment(1, [entry("a"), entry("a", 5)])
    with pytest.raises(SealError, match="Invalid project"):
        encode_commitment(1, [entry("Bad Name")])
    first = encode_commitment(1, [entry("a")])[0]
    second = encode_commitment(2, [entry("b")])[0]
    with pytest.raises(SealError, match="different rounds"):
        decode_commitment([first, second])
    with pytest.raises(SealError, match="trailing"):
        decode_commitment_field(first + b"x")
    with pytest.raises(SealError, match="ends early"):
        decode_commitment_field(first[:-5])


PLACES = ("patch", "manifest", "key")


@pytest.mark.parametrize("character", ["\\ud800", "\\u0000"])
@pytest.mark.parametrize("place", PLACES)
def test_a_bundle_with_characters_that_are_not_text_is_refused(character: str, place: str) -> None:
    patch, note, key = (f"x{character}" if place == part else "x" for part in PLACES)
    manifest = f'{{"project":"p","note":"{note}","{key}":1}}'
    bundle = f'{{"format":1,"project":"p","manifest":{manifest},"patch":"{patch}"}}'
    with pytest.raises(SealError, match="not text"):
        Bundle.decode(bundle.encode())
