"""Client for the release service API (services/releases/src/admin.ts)."""

from dataclasses import asdict
from pathlib import Path
from typing import Any

import httpx

from openware_releaser.build_id import digest_tree


class ReleaseApiError(RuntimeError):
    """`status` is the HTTP status the API answered, 0 when it could not be reached, or 502 when
    the answer was not the API's own."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


class ReleaseApi:
    def __init__(self, base_url: str, token: str, timeout: float = 120) -> None:
        self.client = httpx.Client(
            base_url=base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {token}"},
            timeout=timeout,
        )

    def _request(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        try:
            return self.client.request(method, f"/admin{path}", **kwargs)
        except httpx.HTTPError as error:
            raise ReleaseApiError(0, f"The release API is unreachable: {error}") from error

    def _call(self, method: str, path: str, **kwargs: Any) -> Any:
        response = self._request(method, path, **kwargs)
        if response.status_code >= 400:
            try:
                detail = str(response.json().get("error", response.text))
            except ValueError:
                detail = response.text[:500]
            raise ReleaseApiError(response.status_code, detail)
        try:
            return response.json()
        except ValueError as error:
            raise ReleaseApiError(
                502, f"{method} /admin{path} was not answered by the release API: not JSON"
            ) from error

    def state(self) -> dict[str, Any]:
        result: dict[str, Any] = self._call("GET", "/state")
        return result

    def has_build(self, tool: str, build: str) -> bool:
        response = self._request("GET", f"/builds/{tool}/{build}")
        if response.status_code == 404:
            return False
        if response.status_code >= 400:
            raise ReleaseApiError(response.status_code, f"Cannot check build {tool}/{build}")
        return True

    def upload_build(self, tool: str, build: str, root: Path) -> None:
        """Sends each file of a build, then the list that makes the build exist."""
        digests = digest_tree(root)
        for digest in digests:
            self._call(
                "PUT",
                f"/builds/{tool}/{build}/files/{digest.path}",
                params={"sha256": digest.sha256},
                content=(root / digest.path).read_bytes(),
            )
        self._call(
            "PUT", f"/builds/{tool}/{build}", json={"files": [asdict(digest) for digest in digests]}
        )

    def publish(self, commit: str, tools: list[dict[str, Any]]) -> dict[str, Any]:
        result: dict[str, Any] = self._call(
            "POST", "/releases", json={"commit": commit, "tools": tools}
        )
        return result

    def review(self, tool: str, build: str, review: dict[str, Any]) -> dict[str, Any]:
        """Stores the security review of a tool's staging build: a scheduled promotion takes a
        new build only once its review passed."""
        result: dict[str, Any] = self._call("PUT", f"/reviews/{tool}/{build}", json=review)
        return result

    def promote(self) -> dict[str, Any]:
        """Copies the current staging release to production."""
        result: dict[str, Any] = self._call("POST", "/promote")
        return result

    def signing_key(self) -> str | None:
        """The public half of the key the service signs downloads with, as 64 hex digits; None
        when it holds no key."""
        response = self._request("GET", "/signing-key")
        if response.status_code == 404:
            return None
        if response.status_code >= 400:
            raise ReleaseApiError(response.status_code, "Cannot read the signing key")
        return str(response.json()["public_key"])

    def sign(self, tool: str, version: str, system: str, sha256: str) -> str:
        """The service's signature of one download, as 128 hex digits."""
        body = {"tool": tool, "version": version, "os": system, "arch": "x86_64", "sha256": sha256}
        return str(self._call("POST", "/sign", json=body)["signature"])

    def set_schedule(self, enabled: bool, hours_utc: list[int]) -> dict[str, Any]:
        """Turns the scheduled promotion on or off, at the given hours of the day (UTC)."""
        result: dict[str, Any] = self._call(
            "PUT", "/schedule", json={"enabled": enabled, "hours_utc": hours_utc}
        )
        return result
