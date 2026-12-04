from typing import Any

from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.scoring import RatchetSettings


def tool_metrics(metrics: dict[str, Any], tool: str) -> dict[str, float]:
    found = metrics.get("tools", {}).get(tool)
    return dict(found) if isinstance(found, dict) else {}


def check_ratchet(
    base: dict[str, float], candidate: dict[str, float], settings: RatchetSettings
) -> None:
    """Fails when a gated architecture metric is worse than on main."""
    worse = [
        f"{name} went from {base[name]:g} to {candidate[name]:g}"
        for name in settings.gated
        if name in base and name in candidate and candidate[name] > base[name]
    ]
    if worse:
        raise HarnessError(
            ErrorCode.MINER_RATCHET,
            "Architecture got worse than main: "
            + "; ".join(worse)
            + ". Run `openware metrics` to compare.",
        )
