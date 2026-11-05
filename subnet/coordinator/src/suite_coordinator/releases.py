"""Release state and controls for the owner dashboard, through the site Worker's admin API."""

from typing import Any

from suite_coordinator.controls import current_round
from suite_coordinator.ledger_store import append
from suite_coordinator.service import Coordinator
from suite_releaser.client import ReleaseApi, ReleaseApiError

ENVIRONMENTS = ("staging", "production")


def release_api(coordinator: Coordinator) -> ReleaseApi | None:
    settings = coordinator.settings
    if not settings.release_api or not settings.release_token:
        return None
    return ReleaseApi(settings.release_api, settings.release_token, timeout=5)


def _summary(release: dict[str, Any] | None) -> dict[str, Any] | None:
    if release is None:
        return None
    tools = [{k: t[k] for k in ("id", "name", "build", "commit")} for t in release["tools"]]
    keys = ("id", "created_at", "commit", "origin", "from")
    return {**{k: release[k] for k in keys}, "tools": tools}


def release_state(coordinator: Coordinator) -> dict[str, Any]:
    """Each environment's current release and history, or why they cannot be shown."""
    api = release_api(coordinator)
    if api is None:
        return {"status": "not_connected", "message": "SUITE_RELEASE_API is not set"}
    try:
        state = api.state()
    except ReleaseApiError as error:
        return {"status": "unreachable", "message": str(error)}
    environments = {
        name: {
            "current": _summary(state["environments"][name]["current"]),
            "history": state["environments"][name]["history"],
        }
        for name in ENVIRONMENTS
    }
    return {
        "status": "connected",
        "message": "",
        "environments": environments,
        "schedule": state["schedule"],
        "last_promoted": state["last_promoted"],
        "disabled_tools": state["disabled_tools"],
    }


def record_release_action(coordinator: Coordinator, entry: dict[str, Any]) -> None:
    """Publishes a promotion, rollback or schedule change to the ledger, like any owner control."""
    with coordinator.sessions.begin() as session:
        append(session, coordinator.keys, "control", current_round(session), entry)
