"""`miner merge`: the owner sends a project's change straight to main, without a round. The
coordinator takes it only with the admin token."""

import time
from collections.abc import Callable
from typing import Any, Protocol

import httpx

from openware_miner.patch import Change

POLL_SECONDS = 5.0
TOKEN_ENV = "OPENWARE_ADMIN_TOKEN"  # noqa: S105 - the variable name, not a token


class MergeError(RuntimeError):
    def __init__(self, message: str, unreachable: bool = False) -> None:
        super().__init__(message)
        self.unreachable = unreachable
        """The coordinator did not answer, or failed to, which can pass by itself."""


class Admin(Protocol):
    def request(self, method: str, path: str, data: Any = None) -> Any: ...


class AdminClient:
    """The coordinator's admin routes, with the admin token."""

    def __init__(self, url: str, token: str, timeout: float = 120.0) -> None:
        self.url = url.rstrip("/")
        self.http = httpx.Client(
            base_url=self.url, timeout=timeout, headers={"authorization": f"Bearer {token}"}
        )

    def request(self, method: str, path: str, data: Any = None) -> Any:
        try:
            response = self.http.request(method, path, json=data)
        except httpx.HTTPError as error:
            raise MergeError(f"Cannot reach {self.url}: {error}", unreachable=True) from error
        if response.status_code >= 400:
            try:
                detail = str(response.json().get("detail", response.text))
            except (ValueError, AttributeError):
                detail = response.text
            down = response.status_code >= 500
            raise MergeError(f"{response.status_code}: {detail[:500]}", unreachable=down)
        return response.json()


def _settled(state: dict[str, Any]) -> bool:
    """Whether the merge was refused, or is on main with its record written."""
    return state["status"] == "refused" or (state["status"] == "merged" and bool(state["recorded"]))


def _progress(state: dict[str, Any]) -> str:
    if state["status"] == "merged":
        return f"On main as {state['commit']}; waiting for what main's validation tests say of it"
    if state["status"] == "running":
        return "The coordinator is checking that the change is in scope, applies and builds"
    return "Queued"


def owner_merge(
    client: Admin,
    change: Change,
    reason: str,
    wait_seconds: float,
    say: Callable[[str], None] = print,
    sleep: Callable[[float], object] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
) -> dict[str, Any]:
    """Queues the change as an owner merge and waits for how it ends. Returns the merge as the
    coordinator reports it, merged or refused. Raises MergeError when the coordinator refuses the
    request, or when the merge has not ended after `wait_seconds`; the coordinator goes on with
    it either way."""
    body = {**change.manifest, "patch": change.patch, "reason": reason}
    merge_id = int(client.request("POST", "/v1/admin/merges", body)["id"])
    deadline, said = clock() + wait_seconds, ""
    while True:
        try:
            state: dict[str, Any] = client.request("GET", f"/v1/admin/merges/{merge_id}")
        except MergeError as error:
            if not error.unreachable:
                raise
            state, note = {}, f"{error}; asking again"
        else:
            if _settled(state):
                return state
            note = _progress(state)
        if note != said:
            say(f"Owner merge {merge_id}: {note}")
            said = note
        if clock() >= deadline:
            raise MergeError(
                f"Owner merge {merge_id} has not ended after {wait_seconds / 60:.0f} minutes. "
                "The coordinator goes on with it; the owner page shows how it ends."
            )
        sleep(POLL_SECONDS)


def outcome_lines(state: dict[str, Any]) -> list[str]:
    """What a settled merge came to, as lines for the console."""
    if state["status"] == "refused":
        return [f"Refused: {state['message']}"]
    lines = [f"Merged {state['project']} into main as {state['commit']}"]
    listed = (
        ("criteria", "Criteria met"),
        ("bugs", "Bugs fixed"),
        ("reopened_criteria", "Criteria open again"),
        ("reopened_bugs", "Bugs open again"),
    )
    lines += [f"  {label}: {', '.join(state[key])}" for key, label in listed if state.get(key)]
    return lines
