"""The key that signs the dev site's desktop downloads: an Ed25519 private key in PEM, made and read
with OpenSSL. The local stack's release service signs with it (--signing-key-file); packaging
never reads it."""

import subprocess
from pathlib import Path


def create(path: Path) -> None:
    """Makes a new key at `path`, readable by its owner only. Never replaces a key: apps already
    installed accept only updates signed with the key they were built with."""
    if path.exists():
        raise FileExistsError(f"{path} already holds a key")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.touch(mode=0o600)
    subprocess.run(
        ["openssl", "genpkey", "-algorithm", "ed25519", "-out", str(path)],
        check=True, capture_output=True,
    )  # fmt: skip


def public_hex(path: Path) -> str:
    """The key's public half, 32 bytes in hex, as apps compile it in."""
    der = subprocess.run(
        ["openssl", "pkey", "-in", str(path), "-pubout", "-outform", "DER"],
        check=True, capture_output=True,
    ).stdout  # fmt: skip
    return der[-32:].hex()
