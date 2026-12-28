"""HTTP client for the coordinator API, shared by validators and the miner CLI."""

import json
from typing import Any

import httpx

from openware_chain.auth import sign_request
from openware_chain.keys import Keys

KEPT_SECONDS = 2.0
"""How long an idle connection is used again. The coordinator closes one after 5 seconds, and a
request sent on it at that moment is lost."""


class CoordinatorError(RuntimeError):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(f"{status}: {message}")
        self.status = status
        self.message = message


class CoordinatorClient:
    def __init__(self, url: str, keys: Keys | None = None, timeout: float = 60.0) -> None:
        self.url = url.rstrip("/")
        self.keys = keys
        self.http = httpx.Client(
            base_url=self.url,
            timeout=timeout,
            limits=httpx.Limits(keepalive_expiry=KEPT_SECONDS),
        )
        self._hotkey: str | None = None

    @staticmethod
    def _check(response: httpx.Response) -> httpx.Response:
        if response.status_code >= 400:
            try:
                detail = response.json().get("detail", response.text)
            except ValueError:
                detail = response.text
            raise CoordinatorError(response.status_code, str(detail))
        return response

    def get(self, path: str, **params: Any) -> Any:
        clean = {k: v for k, v in params.items() if v is not None}
        return self._check(self.http.get(path, params=clean)).json()

    def get_bytes(self, path: str) -> bytes:
        return self._check(self.http.get(path)).content

    @property
    def coordinator_hotkey(self) -> str:
        if self._hotkey is None:
            self._hotkey = str(self.get("/v1/info")["coordinator_hotkey"])
        return self._hotkey

    def post_signed(self, path: str, body: bytes, content_type: str = "application/json") -> Any:
        """`path` includes its query string exactly as sent, because the signature covers it."""
        if self.keys is None:
            raise RuntimeError("Signed requests need keys")
        headers = sign_request(self.keys, "POST", path, body, self.coordinator_hotkey)
        headers["content-type"] = content_type
        return self._check(self.http.post(path, content=body, headers=headers)).json()

    def post_json_signed(self, path: str, data: Any) -> Any:
        return self.post_signed(path, json.dumps(data).encode())
