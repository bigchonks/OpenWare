"""The sim server's JSON API, with the miner's token."""

from typing import Any

import httpx


class SimError(Exception):
    pass


class SimClient:
    def __init__(self, server: str, token: str, timeout: float = 60) -> None:
        self.server = server.rstrip("/")
        self.http = httpx.Client(
            base_url=self.server, headers={"Authorization": f"Bearer {token}"}, timeout=timeout
        )

    def get(self, path: str, *, missing_ok: bool = False) -> Any:
        try:
            response = self.http.get(path)
        except httpx.HTTPError as error:
            raise SimError(f"Cannot reach {self.server}: {error}") from error
        if missing_ok and response.status_code == 404:
            return None
        if response.status_code != 200:
            try:
                body = response.json()
                detail = body.get("error") or body.get("detail") or body
            except ValueError:
                detail = response.text[:300]
            raise SimError(f"{path}: {response.status_code} {detail}")
        return response.json()

    def me(self) -> dict[str, Any]:
        found: dict[str, Any] = self.get("/api/me")
        return found

    def current_round(self) -> dict[str, Any]:
        found: dict[str, Any] = self.get("/api/rounds/current")
        return found

    def base_results(self, commit: str) -> dict[str, Any] | None:
        found: dict[str, Any] | None = self.get(f"/api/bases/{commit}/results", missing_ok=True)
        return found
