"""Hotkey-signed HTTP requests (btauth/1) between miners, validators and the coordinator."""

from collections.abc import Mapping

from bittensor import http_auth

from suite_chain.keys import Keys

AuthError = http_auth.AuthError


def sign_request(keys: Keys, method: str, path: str, body: bytes, receiver: str) -> dict[str, str]:
    return http_auth.sign(keys, method=method, path=path, body=body, receiver_ss58=receiver)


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
