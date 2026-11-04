from typing import Any


def summarise(report: dict[str, Any]) -> str:
    """A short, readable verdict for a miner."""
    lines = []
    for gate in report["gates"]:
        mark = {"passed": "ok  ", "failed": "FAIL", "skipped": "skip"}[gate["status"]]
        detail = f"  {gate['message'].splitlines()[0][:110]}" if gate.get("message") else ""
        lines.append(f"  {mark} {gate['name']}{detail}")
    for claim in report["claims"]:
        lines.append(
            f"  claim {claim['type']}: {claim['status']}, value {claim['value']} of {claim['claimed_value']}"
        )
        for criterion in claim.get("criteria", []):
            lines.append(
                f"    {criterion['id']}: {'verified' if criterion['verified'] else criterion.get('reason', '')}"
            )
    error = report.get("error")
    if error:
        lines += ["", f"{error['code']}: {error['message']}"]
    lines += [
        "",
        f"Status {report['status']}, value {report['value']}, score {report['submission_score']}",
    ]
    return "\n".join(lines)
