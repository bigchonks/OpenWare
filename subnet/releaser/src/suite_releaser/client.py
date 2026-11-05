"""Client for the site Worker's admin API (services/platform/src/admin.ts)."""

from pathlib import Path
from typing import Any

import httpx

from suite_releaser.build_id import tree_files


class ReleaseApiError(RuntimeError):
    """`status` is the HTTP status the API answered, or 0 when it could not be reached."""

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
        return response.json()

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
        files = [
            (path.relative_to(root).as_posix(), (path.name, path.read_bytes()))
            for path in tree_files(root)
        ]
        self._call("PUT", f"/builds/{tool}/{build}", files=files)

    def publish(self, commit: str, tools: list[dict[str, Any]]) -> dict[str, Any]:
        result: dict[str, Any] = self._call(
            "POST", "/releases", json={"commit": commit, "tools": tools}
        )
        return result

    def set_disabled(self, tools: list[str]) -> None:
        self._call("PUT", "/disabled", json={"tools": tools})

    def promote(self) -> dict[str, Any]:
        result: dict[str, Any] = self._call("POST", "/promote")
        return result

    def rollback(self, environment: str, release: str | None = None) -> dict[str, Any]:
        body = {} if release is None else {"release": release}
        result: dict[str, Any] = self._call(
            "POST", f"/environments/{environment}/rollback", json=body
        )
        return result

    def set_schedule(self, enabled: bool, hours_utc: list[int]) -> dict[str, Any]:
        result: dict[str, Any] = self._call(
            "PUT", "/schedule", json={"enabled": enabled, "hours_utc": hours_utc}
        )
        return result
