from typing import Any


def _tests(report: dict[str, Any]) -> list[str]:
    """What the validation tests say about the change: what it newly meets, and what it broke."""
    rows = [row for row in report.get("tests", []) if row["spec_id"]]
    lines = []
    for row in rows:
        if row["candidate"] == "passed" and row["base"] != "passed":
            lines.append(f"  met  {row['spec_id']}")
        elif row["base"] == "passed" and row["candidate"] not in ("passed", "skipped"):
            lines.append(f"  LOST {row['spec_id']}")
    passing = sum(1 for row in rows if row["candidate"] == "passed")
    if rows:
        lines.append(f"  {passing} of {len(rows)} criteria and bugs pass")
    return lines


def _value(report: dict[str, Any]) -> list[str]:
    lines = [
        f"  feature {feature['id']}: complete, value {feature['value']}"
        for feature in report.get("features", [])
    ]
    lines += [f"  bug {bug['id']}: fixed, value {bug['value']}" for bug in report.get("bugs", [])]
    lines += [
        f"  {item['benchmark']}: {item['speedup']}x faster, value {item['value']}"
        for item in report.get("perf", [])
    ]
    lines += [
        f"  {row['benchmark']}: {1 / row['ratio']:.1f}x slower, {row['base_median']:.0f} ms on main "
        f"and {row['candidate_median']:.0f} ms now (costs nothing)"
        for row in report.get("benchmarks", [])
        if row["metric"] == "cpu ms" and row["significant"] and 0 < row["ratio"] <= 0.5
    ]
    tidied = report.get("maintenance")
    if tidied:
        lines.append(f"  maintenance: value {tidied['value']}")
    details = report.get("quality", {}).get("details", {})
    for feature in details.get("incomplete_features", []):
        lines.append(
            f"  feature {feature['id']}: not complete, {feature['passing']} of {feature['total']} "
            f"criteria pass, missing {', '.join(feature['failing'])}"
        )
    for feature in details.get("waiting_features", []):
        lines.append(
            f"  feature {feature['id']}: complete, but waits on {', '.join(feature['waiting_on'])}"
        )
    return lines


def summarise(report: dict[str, Any]) -> str:
    """A short, readable verdict for a miner."""
    lines = []
    for gate in report["gates"]:
        mark = {"passed": "ok  ", "failed": "FAIL", "skipped": "skip"}[gate["status"]]
        detail = f"  {gate['message'].splitlines()[0][:110]}" if gate.get("message") else ""
        lines.append(f"  {mark} {gate['name']}{detail}")
    lines += _tests(report) + _value(report)
    error = report.get("error")
    if error:
        lines += ["", f"{error['code']}: {error['message']}"]
    lines += [
        "",
        f"Status {report['status']}, value {report['value']}, score {report['submission_score']}",
    ]
    return "\n".join(lines)
