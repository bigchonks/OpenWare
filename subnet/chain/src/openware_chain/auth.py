"""Hotkey-signed HTTP requests (btauth/1) between miners, validators and the coordinator."""

from collections.abc import Mapping

from bittensor import http_auth

from openware_chain.keys import Keys

AuthError = http_auth.AuthError


def sign_request(keys: Keys, method: str, path: str, body: bytes, receiver: str) -> dict[str, str]:
    return http_auth.sign(keys, method=method, path=path, body=body, receiver_ss58=receiver)


def is_signed(headers: Mapping[str, str]) -> bool:
    """Whether a request carries the btauth/1 headers at all. A server asks before it reads the
    body, so that a request nobody signed costs it nothing."""
    sent = {name.lower() for name in headers}
    needed = (
        http_auth.HEADER_VERSION,
        http_auth.HEADER_HOTKEY,
        http_auth.HEADER_NONCE,
        http_auth.HEADER_SIGNATURE,
    )
    return all(name.lower() in sent for name in needed)


class RequestVerifier:
    """Verifies requests addressed to one hotkey; remembers nonces so a request cannot be replayed."""

    def __init__(self, self_hotkey: str, max_age: float = 60.0) -> None:
        self.self_hotkey = self_hotkey
        self.max_age = max_age
        self.nonces = http_auth.InMemoryNonceStore(retention=max_age * 2)

    def caller(self, headers: Mapping[str, str], body: bytes, method: str, path: str) -> str:
        """The authenticated sender's hotkey. Raises AuthError."""
        result = http_auth.verify(
            headers,
            body,
            method=method,
            path=path,
            self_hotkey_ss58=self.self_hotkey,
            max_age=self.max_age,
            nonce_store=self.nonces,
        )
        return str(result.hotkey_ss58)
