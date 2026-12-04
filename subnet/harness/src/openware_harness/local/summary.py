"""Plain-text summaries of a check report: in full for the terminal, shorter for an agent."""

from typing import Any


def _first_line(text: str) -> str:
    return next((line for line in text.splitlines() if line.strip()), "")


def _gates(report: dict[str, Any], short: bool) -> list[str]:
    lines = ["Gates:"]
    for gate in report["gates"]:
        if short and gate["status"] == "passed":
            continue
        seconds = f" ({gate['seconds']:.0f} s)" if "seconds" in gate else ""
        detail = f": {_first_line(gate.get('message', ''))}" if gate["status"] != "passed" else ""
        lines.append(f"  {gate['name']}: {gate['status']}{seconds}{detail}")
    return lines


def _error(report: dict[str, Any], short: bool) -> list[str]:
    error = report.get("error")
    if not error:
        return []
    message = error["message"]
    limit = 3000 if short else 8000
    return [f"Error {error['code']}:", message[-limit:] if len(message) > limit else message]


def _tests(report: dict[str, Any], short: bool) -> list[str]:
    rows = [r for r in report["tests"] if r.get("spec_id")]
    newly = sorted(
        {r["spec_id"] for r in rows if r["candidate"] == "passed" and r["base"] != "passed"}
    )
    still = sorted({r["spec_id"] for r in rows if r["candidate"] != "passed"})
    lines = [f"Newly passing acceptance tests: {', '.join(newly) or 'none'}"]
    if not short:
        lines.append(f"Acceptance tests not passing: {', '.join(still) or 'none'}")
    # Tests beside the spec's, such as the bad-input tests: only those this change broke.
    failed = [
        r
        for r in report["tests"]
        if r["candidate"] == "failed" and r["base"] == "passed" and not r.get("spec_id")
    ]
    for row in failed[:10]:
        lines.append(f"  failed: {row['file']} > {row['title']}")
        if "error" in row:
            lines.append(f"    {_first_line(row['error'])}")
    return lines


def _score(report: dict[str, Any]) -> list[str]:
    score = report.get("score")
    if not score:
        return ["Score: none (a gate failed)" if report["status"] != "passed" else "Score: none"]
    parts = ", ".join(f"{name} {value:.2f}" for name, value in score["components"].items())
    found = (score.get("details") or {}).get("complexity")
    complexity: dict[str, Any] = found if isinstance(found, dict) else {}
    over = complexity.get("over_limit", [])
    completed = [f"{f['id']} ({f['value']:.2f})" for f in score.get("features", [])]
    fixed = [f"{b['id']} ({b['value']:.2f})" for b in score.get("bugs", [])]
    lines = [
        f"Completed features: {', '.join(completed) or 'none'}",
        f"Fixed bugs: {', '.join(fixed) or 'none'}",
    ]
    for feature in (score.get("details") or {}).get("incomplete_features", []):
        lines.append(
            f"Not complete, so worth nothing yet: {feature['id']} ({feature['passing']} of "
            f"{feature['total']} pass; failing: {', '.join(feature['failing'])})"
        )
    for feature in (score.get("details") or {}).get("waiting_features", []):
        lines.append(
            f"Complete, but worth nothing until what it depends on is complete: {feature['id']} "
            f"(waiting on {', '.join(feature['waiting_on'])})"
        )
    lines += [
        f"Value of completed features and fixed bugs: {score['raw_value']:.2f}",
        f"Quality {score['quality']:.2f} ({parts})",
    ]
    if over:
        lines.append(f"Changed functions over cognitive complexity {complexity['limit']:g}:")
        lines += [f"  {item}" for item in over[:10]]
    changed = f"{score['changed_lines']} changed lines"
    return [*lines, f"Value {score['value']:.2f}, score {score['score']:.3f}, {changed}"]


def summary(report: dict[str, Any], *, short: bool = False) -> str:
    """Gates, the first error, newly passing acceptance tests and the score breakdown."""
    head = f"Check {report['status']} for {report['project']} on base {report['base_commit'][:9]}"
    parts = [
        head,
        *_gates(report, short),
        *_error(report, short),
        *_tests(report, short),
        *_score(report),
    ]
    return "\n".join(parts)
