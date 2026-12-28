"""What the miner asks of its server, and the sim server's JSON API with the miner's token."""

from typing import Any, Protocol

import httpx


class SimError(Exception):
    pass


class SimClient:
    def __init__(self, server: str, token: str, timeout: float = 60) -> None:
        self.server = server.rstrip("/")
        self.http = httpx.Client(
            base_url=self.server, headers={"Authorization": f"Bearer {token}"}, timeout=timeout
        )

    def get(self, path: str, *, missing_ok: bool = False, timeout: float | None = None) -> Any:
        """`timeout` replaces the client's own for this request."""
        try:
            response = self.http.get(path, timeout=timeout or httpx.USE_CLIENT_DEFAULT)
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
        try:
            return response.json()
        except ValueError as error:
            # Such as a proxy's own page in front of a server that is down.
            raise SimError(
                f"{path}: {self.server} did not answer with JSON: {response.text[:300]!r}"
            ) from error

    def me(self, timeout: float | None = None) -> dict[str, Any]:
        found: dict[str, Any] = self.get("/api/me", timeout=timeout)
        return found

    def current_round(self) -> dict[str, Any]:
        found: dict[str, Any] = self.get("/api/rounds/current")
        return found

    def submission(self, submission_id: int) -> dict[str, Any]:
        found: dict[str, Any] = self.get(f"/api/submissions/{submission_id}")
        return found

    def direct_merges(self) -> list[dict[str, Any]]:
        """Direct pushes and what became of them, newest first."""
        found: list[dict[str, Any]] = self.get("/api/direct")
        return found

    def base_results(self, commit: str, timeout: float | None = None) -> dict[str, Any] | None:
        found: dict[str, Any] | None = self.get(
            f"/api/bases/{commit}/results", missing_ok=True, timeout=timeout
        )
        return found


class Server(Protocol):
    """What the miner asks of the server it mines on: a sim, or the public subnet."""

    def me(self, timeout: float | None = None) -> dict[str, Any]: ...
    def current_round(self) -> dict[str, Any]: ...
    def submission(self, submission_id: int) -> dict[str, Any]: ...
    def direct_merges(self) -> list[dict[str, Any]]: ...
    def base_results(self, commit: str, timeout: float | None = None) -> dict[str, Any] | None: ...


def not_merged(client: Server, project: str) -> tuple[str, ...]:
    """Why the miner's latest submission to the project was not merged, when the owner's winner
    check stopped it: one line for each issue, worst first. Empty when it was merged, lost its
    round, has no verdict yet, or the sim cannot be asked."""
    try:
        mine = [s for s in client.me()["submissions"] if s.get("project") == project]
        latest = max(mine, key=lambda s: int(s["id"]), default=None)
        if latest is None or latest.get("winner_status") != "failed":
            return ()
        winner = client.submission(int(latest["id"])).get("winner") or {}
    except (SimError, KeyError, TypeError, ValueError):
        return ()
    return tuple(f"{issue['kind']}: {issue['detail']}" for issue in winner.get("issues", []))
