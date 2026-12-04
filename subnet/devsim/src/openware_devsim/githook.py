"""The repository's pre-receive hook: miners push only to their own refs, and only while their
project's round is open. A miner the owner marked as direct also pushes to its direct refs, at any
time.

The server sets OPENWARE_DEVSIM_HTTP=1, OPENWARE_DEVSIM_MINER, OPENWARE_DEVSIM_PROJECTS (comma-separated),
OPENWARE_DEVSIM_ROUNDS (comma-separated `<project>=<ISO time>`, when each open round closes) and
OPENWARE_DEVSIM_DIRECT (1 for a direct miner) for every git request; git http-backend passes them
through to this hook. Pushes without OPENWARE_DEVSIM_HTTP
come from the server's own processes on this machine, such as merges into staging and owner
updates, and are not checked.
"""

import os
import sys
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import TextIO

from openware_devsim.gitrepo import DIRECT_REF, MINER_REF


def open_rounds(text: str) -> dict[str, datetime]:
    found = {}
    for item in filter(None, text.split(",")):
        project, _, closes = item.partition("=")
        if project and closes:
            found[project] = datetime.fromisoformat(closes)
    return found


def rounds_text(closes: Mapping[str, str]) -> str:
    return ",".join(f"{project}={at}" for project, at in sorted(closes.items()))


def refusals(lines: list[str], env: Mapping[str, str], now: datetime) -> list[str]:
    if env.get("OPENWARE_DEVSIM_HTTP") != "1":
        return []
    miner = env.get("OPENWARE_DEVSIM_MINER", "")
    if not miner:
        return ["Only miner tokens can push"]
    projects = set(filter(None, env.get("OPENWARE_DEVSIM_PROJECTS", "").split(",")))
    closes = open_rounds(env.get("OPENWARE_DEVSIM_ROUNDS", ""))
    problems = []
    direct = env.get("OPENWARE_DEVSIM_DIRECT") == "1"
    for line in lines:
        parts = line.split()
        if len(parts) != 3:
            continue
        ref = parts[2]
        straight = DIRECT_REF.match(ref)
        match = straight or MINER_REF.match(ref)
        if straight is not None and straight[1] == miner and not direct:
            problems.append(f"{ref}: the owner has not allowed {miner} direct merges")
        elif match is None or match[1] != miner:
            problems.append(f"{ref}: push to refs/heads/miners/{miner}/<project> only")
        elif match[2] not in projects:
            problems.append(
                f"{ref}: {match[2]} is not a project of this sim ({', '.join(sorted(projects))})"
            )
        elif straight is None and (match[2] not in closes or closes[match[2]] <= now):
            problems.append(f"{ref}: {match[2]} has no open round; wait for its next round")
    return problems


def main(stdin: TextIO = sys.stdin, env: Mapping[str, str] = os.environ) -> int:
    found = refusals(stdin.read().splitlines(), env, datetime.now(UTC))
    for problem in found:
        print(f"devsim: {problem}", file=sys.stderr)
    return 1 if found else 0
