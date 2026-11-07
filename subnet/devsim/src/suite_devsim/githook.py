"""The repository's pre-receive hook: miners push only to their own refs, and only while a round is open.

The server sets SUITE_DEVSIM_HTTP=1, SUITE_DEVSIM_MINER, SUITE_DEVSIM_CLOSES_AT (ISO time) and
SUITE_DEVSIM_PROJECTS (comma-separated) for every git request; git http-backend passes them through
to this hook. Pushes without SUITE_DEVSIM_HTTP come from the server's own processes on this machine,
such as merges into staging and owner updates, and are not checked.
"""

import os
import sys
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import TextIO

from suite_devsim.gitrepo import MINER_REF


def refusals(lines: list[str], env: Mapping[str, str], now: datetime) -> list[str]:
    if env.get("SUITE_DEVSIM_HTTP") != "1":
        return []
    miner = env.get("SUITE_DEVSIM_MINER", "")
    if not miner:
        return ["Only miner tokens can push"]
    closes = env.get("SUITE_DEVSIM_CLOSES_AT", "")
    if not closes or datetime.fromisoformat(closes) <= now:
        return ["No round is open; wait for the next round"]
    projects = set(filter(None, env.get("SUITE_DEVSIM_PROJECTS", "").split(",")))
    problems = []
    for line in lines:
        parts = line.split()
        if len(parts) != 3:
            continue
        ref = parts[2]
        match = MINER_REF.match(ref)
        if match is None or match[1] != miner:
            problems.append(f"{ref}: push to refs/heads/miners/{miner}/<project> only")
        elif match[2] not in projects:
            problems.append(
                f"{ref}: {match[2]} is not a project of this sim ({', '.join(sorted(projects))})"
            )
    return problems


def main(stdin: TextIO = sys.stdin, env: Mapping[str, str] = os.environ) -> int:
    found = refusals(stdin.read().splitlines(), env, datetime.now(UTC))
    for problem in found:
        print(f"devsim: {problem}", file=sys.stderr)
    return 1 if found else 0
