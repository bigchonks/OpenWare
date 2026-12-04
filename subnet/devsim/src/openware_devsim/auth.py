"""Keys: one owner token in the data folder, miner tokens stored as SHA-256, and page sessions."""

import base64
import binascii
import hashlib
import hmac
import os
import re
import secrets
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from fastapi import HTTPException, Request

from openware_devsim.store import Store

SESSION_COOKIE = "devsim_session"


def session_cookie(secure: bool) -> str:
    """The session cookie's name. Over HTTPS it has the __Host- prefix, which browsers accept
    only from this host itself, so no other host of the same site can set or replace it."""
    return f"__Host-{SESSION_COOKIE}" if secure else SESSION_COOKIE


MINER_NAME = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def new_token() -> str:
    """Hex, so a token never starts with "-" and command-line parsers never take it for a flag."""
    return secrets.token_hex(32)


def write_owner_token(path: Path) -> str:
    token = new_token()
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w") as handle:
        handle.write(token + "\n")
    return token


def read_owner_token(path: Path) -> str:
    return path.read_text().strip()


@dataclass(frozen=True, slots=True)
class Identity:
    kind: Literal["owner", "miner"]
    name: str
    token_sha256: str


class Auth:
    def __init__(self, store: Store, owner_token_file: Path, cookie: str = SESSION_COOKIE) -> None:
        self.store = store
        self.owner_token_file = owner_token_file
        self.cookie = cookie
        """The name of the page session's cookie."""

    def by_hash(self, hashed: str) -> Identity | None:
        owner = (
            token_hash(read_owner_token(self.owner_token_file))
            if self.owner_token_file.is_file()
            else ""
        )
        if owner and hmac.compare_digest(hashed, owner):
            return Identity("owner", "owner", hashed)
        miner = self.store.miner_by_token(hashed)
        return Identity("miner", miner, hashed) if miner else None

    def by_token(self, token: str) -> Identity | None:
        return self.by_hash(token_hash(token)) if token else None

    def from_request(self, request: Request) -> Identity | None:
        """Bearer token, HTTP Basic with the token as the password, or a page session cookie."""
        header = request.headers.get("authorization", "")
        scheme, _, value = header.partition(" ")
        if scheme.lower() == "bearer":
            return self.by_token(value.strip())
        if scheme.lower() == "basic":
            try:
                decoded = base64.b64decode(value.strip(), validate=True).decode()
            except (binascii.Error, UnicodeDecodeError):
                return None
            return self.by_token(decoded.partition(":")[2])
        session = request.cookies.get(self.cookie, "")
        hashed = self.store.session_token(session) if session else None
        return self.by_hash(hashed) if hashed else None

    def start_session(self, identity: Identity) -> str:
        session = new_token()
        self.store.add_session(session, identity.token_sha256)
        return session


def require(identity: Identity | None, kind: Literal["any", "owner", "miner"] = "any") -> Identity:
    if identity is None:
        raise HTTPException(
            401, "A devsim token is required", {"WWW-Authenticate": 'Bearer realm="devsim"'}
        )
    if kind not in ("any", identity.kind):
        raise HTTPException(403, f"This needs {'an' if kind == 'owner' else 'a'} {kind} token")
    return identity


def issue_miner_token(store: Store, name: str) -> str:
    """A new token for `name`, shown once. A revoked miner gets a new token; an active one is refused."""
    if not MINER_NAME.match(name):
        raise ValueError(
            "A miner name is 1 to 40 lowercase letters, digits, hyphens or underscores"
        )
    token = new_token()
    existing = store.miner(name)
    if existing is None:
        store.add_miner(name, token_hash(token))
    elif existing["revoked_at"] is not None:
        store.replace_miner_token(name, token_hash(token))
    else:
        raise ValueError(f"Miner {name} already has an active token; revoke it first")
    return token
