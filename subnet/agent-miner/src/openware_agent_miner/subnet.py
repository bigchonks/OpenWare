"""The public subnet, answering what the miner asks of a sim server: the open rounds with each
project's base, the miner's results, and taking a checked commit as its submission.

The code comes from the public repository's main. A submission is sealed, uploaded and committed to
the chain exactly as `miner submit` does it, signed with the wallet's hotkey.
"""

import logging
import sys
import threading
from collections.abc import Callable
from datetime import datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any

import httpx

from openware_agent_miner.checking import read_state, write_state
from openware_agent_miner.client import SimError
from openware_agent_miner.config import Config, ConfigError, env_value
from openware_agent_miner.repo import GitError, RefusedError, fetch, git, has_commit
from openware_harness.local.base import affected
from openware_shared.claims import UNTESTED
from openware_shared.projects import load_projects
from openware_shared.sealing import Bundle

if TYPE_CHECKING:
    from openware_chain.keys import Keys
    from openware_miner.submit import MinerChain

log = logging.getLogger("openware_agent_miner.subnet")

DEV_URI_ENV = "OPENWARE_MINER_DEV_URI"
PLACES = "subnet_places"
"""Under this name the miner remembers the projects it submitted to, and the round it did so in."""
SENT = "subnet_sent"
"""Under this name the miner remembers what it submitted in the round for each of them."""
EARLIER = "subnet_earlier"
"""And what it submitted in the round before, until it is known what became of it."""
SUBMISSIONS_SHOWN = 50
SUBMIT_SECONDS = 60.0
"""What a round must have left for a submission to start: the upload and the commitment take part
of it. One that comes later goes into the next round."""
CHAIN_WAIT_SECONDS = 30.0
"""How long a submission waits for the chain to reveal the miner's commitment of the last round.
After it the submission is tried again later, so the miner's look at the rounds is not held up."""


def _onchain() -> Any:
    if sys.platform == "win32":
        raise ConfigError(
            "The chain's library does not run on Windows itself: mine in Docker or in WSL 2"
        )
    from openware_agent_miner import onchain  # noqa: PLC0415 - it cannot be loaded on Windows

    return onchain


def subnet_keys(config: Config) -> "Keys":
    keys: Keys = _onchain().read_keys(config, env_value(config.repo, DEV_URI_ENV))
    return keys


def registered(config: Config, hotkey: str) -> bool:
    return bool(_onchain().registered(config, hotkey))


def _in_background(work: Callable[[], None]) -> None:
    threading.Thread(target=work, daemon=True).start()


class SubnetClient:
    """Asks the coordinator. The keys are only read once something needs them, so an agent's own
    check runs without a wallet."""

    def __init__(
        self,
        config: Config,
        *,
        http: httpx.Client | None = None,
        open_chain: "Callable[[], MinerChain] | None" = None,
        beside: Callable[[Callable[[], None]], None] = _in_background,
    ) -> None:
        """`beside` runs what must not hold up the miner's look at the rounds."""
        self.config, self.repo, self.server = config, config.repo, config.server.rstrip("/")
        self.http = http or httpx.Client(
            base_url=self.server, timeout=60, limits=httpx.Limits(keepalive_expiry=2)
        )
        self._open_chain = open_chain
        self._beside = beside
        self._keys: Keys | None = None
        self._main = ""
        self._bases: dict[str, str] = {}
        self._lock = threading.Lock()
        self._sending = threading.Lock()
        """Held while a commitment is made: it names what the miner sent before it."""

    @property
    def keys(self) -> "Keys":
        if self._keys is None:
            self._keys = subnet_keys(self.config)
        return self._keys

    def _get(self, path: str, *, timeout: float | None = None, **params: Any) -> Any:
        try:
            response = self.http.get(
                path, params=params, timeout=timeout or httpx.USE_CLIENT_DEFAULT
            )
            if response.status_code != 200:
                raise SimError(f"{path}: {response.status_code} {response.text[:300]}")
            return response.json()
        except (httpx.HTTPError, ValueError) as error:
            raise SimError(f"Cannot read {self.server}{path}: {error}") from error

    def open(self) -> None:
        """Reads the wallet and loads the chain's code before the work starts: the miner runs from
        the clone, whose files change with the round's base. Raises ConfigError."""
        assert self.keys

    # The rounds

    def _follow(self, main: str) -> None:
        """Each project's base: main as it was when something the project's checks read last
        changed. Merges of other projects leave a project's work where it is."""
        if main == self._main:
            return
        try:
            if not has_commit(self.repo, main):
                fetch(self.repo)
            if not has_commit(self.repo, main):
                raise SimError(f"The public repository does not have main {main[:9]} yet")
            known = load_projects(self.repo)
            for project in known:
                base = self._bases.get(project)
                if base is not None:
                    changed = git(self.repo, "diff", "--name-only", "--no-renames", base, main)
                    if not affected(known, project, changed.splitlines()):
                        continue
                self._bases[project] = main
        except GitError as error:
            raise SimError(f"The public repository cannot be read: {error}") from error
        self._main = main

    def _places(self) -> tuple[int, dict[str, str]]:
        """The last round this miner submitted in, and the commit it sent for each project."""
        kept = read_state(self.config.cache).get(PLACES)
        if not isinstance(kept, dict) or not isinstance(kept.get("projects"), dict):
            return 0, {}
        return int(kept.get("round") or 0), dict(kept["projects"])

    def _sent(self, number: int) -> dict[str, dict[str, Any]]:
        """What this miner submitted in the round so far: each project's base, commit and claim."""
        kept = read_state(self.config.cache).get(SENT)
        if not isinstance(kept, dict) or kept.get("round") != number:
            return {}
        return dict(kept.get("projects") or {})

    def _mine(self, number: int) -> dict[str, str]:
        """The projects this miner submitted to in the round."""
        at, projects = self._places()
        return projects if at == number else {}

    def current_round(self) -> dict[str, Any]:
        """Each project's round as a sim server gives them. All of them share the subnet's round; a
        project that takes nothing more from this miner has none and says why."""
        with self._lock:
            self._follow(str(self._get("/v1/info")["main_commit"]))
            row = self._get("/v1/rounds/current")
            paused = set(self._get("/v1/controls")["paused_projects"])
            mine, full = self._mine(int(row["number"])), int(row["miners_per_project"])
            projects = {}
            for project, base in self._bases.items():
                waiting = ""
                if row.get("status", "open") != "open":
                    waiting = f"Round {row['number']} is being tested. The next one opens after it"
                elif project in paused:
                    waiting = "The owner paused it"
                elif project not in mine and len(mine) >= int(row["projects_per_miner"]):
                    waiting = f"This round's submission is for {', '.join(sorted(mine))}"
                elif project not in mine and int(row["miners"].get(project, 0)) >= full:
                    waiting = f"Full this round: it takes {full} miners"
                projects[project] = {
                    "status": "waiting" if waiting else "open",
                    "waiting": waiting,
                    "number": row["number"],
                    "closes_at": row["closes_at"],
                    "base_commit": base,
                }
        if row.get("status", "open") == "open" and self._earlier(int(row["number"]))[1]:
            self._beside(self._send_again)
        return {"now": row["now"], "projects": projects}

    # Submitting

    def _earlier(self, number: int) -> tuple[int, dict[str, dict[str, Any]]]:
        """The last round before this one that the miner submitted in, and what it submitted."""
        state = read_state(self.config.cache)
        for name in (SENT, EARLIER):
            kept = state.get(name)
            if isinstance(kept, dict) and int(kept.get("round") or 0) not in (0, number):
                return int(kept["round"]), dict(kept.get("projects") or {})
        return 0, {}

    def _send_again(self) -> None:
        try:
            self.send_again()
        except (GitError, SimError) as error:
            log.warning("The last round's work was not submitted again: %s", error)

    def send_again(self) -> list[str]:
        """Submits what the last round did not merge into the open one, where the project has not
        changed since: a round takes only what was submitted in it. Waits for the round to be
        finished, and answers the projects it submitted to."""
        if not self._sending.acquire(blocking=False):
            return []
        try:
            row = self._get("/v1/rounds/current")
            number = int(row["number"])
            at, earlier = self._earlier(number)
            finished = {r["number"] for r in self._get("/v1/rounds", limit=5, status="finalized")}
            if not earlier or row.get("status", "open") != "open" or at not in finished:
                return []
            hotkey = self.keys.hotkey_ss58
            rows = self._get("/v1/submissions", hotkey=hotkey, limit=SUBMISSIONS_SHOWN)
            good = {
                r["project"] for r in rows
                if r["round"] == at and (r["status"] == UNTESTED or (r["status"] == "expired" and r["score"] > 0))
            }  # fmt: skip
            sent = self._sent(number)
            places = int(row["projects_per_miner"]) - len(sent)
            again = sorted(
                (p for p, work in earlier.items()
                 if p in good and p not in sent and self._bases.get(p) == work["base"]),
                key=lambda p: -float(earlier[p]["claim"]),
            )[:max(0, places)]  # fmt: skip
            if again:
                self._send(self.repo, {project: earlier[project] for project in again})
                log.info("Submitted again in round %s: %s", number, ", ".join(again))
            write_state(self.config.cache, **{EARLIER: {}})
            if not again and not sent:
                write_state(self.config.cache, **{SENT: {}})
            return again
        finally:
            self._sending.release()

    def send(self, repo: Path, project: str, base: str, commit: str, claim: float) -> None:
        """Submits what `commit` changed since `base` into the open round, with the score its check
        gave, in place of what the miner submitted to the project before. Raises RefusedError when this round will not take
        it, and GitError when trying again can help."""
        with self._sending:
            self._send(repo, {project: {"base": base, "commit": commit, "claim": claim}})

    def _send(self, repo: Path, works: dict[str, dict[str, Any]]) -> None:
        row = self._get("/v1/rounds/current")
        left = datetime.fromisoformat(row["closes_at"]) - datetime.fromisoformat(row["now"])
        if row.get("status", "open") != "open":
            raise RefusedError(f"Round {row['number']} has closed")
        if left.total_seconds() < SUBMIT_SECONDS:
            raise RefusedError(f"Round {row['number']} closes too soon to submit")
        known, sent = load_projects(repo), self._sent(int(row["number"]))
        before = {} if sent else {EARLIER: read_state(self.config.cache).get(SENT) or {}}
        sent |= works

        def bundle(name: str, work: dict[str, Any]) -> Bundle:
            start, end = str(work["base"]), str(work["commit"])
            paths = ("--", known[name].tool_dir)
            patch = git(repo, "diff", "--full-index", "--no-renames", start, end, *paths)
            manifest = {"project": name, "base_commit": start, "score": float(work["claim"])}
            return Bundle(name, manifest, patch)

        # The chain keeps one commitment a round, so it names every project the miner is in with.
        bundles = [bundle(name, work) for name, work in sorted(sent.items())]
        waited = 0.0

        def wait(seconds: float) -> None:
            nonlocal waited
            waited += seconds
            if waited > CHAIN_WAIT_SECONDS:
                raise GitError("The chain has not revealed the last round's commitment yet")
            threading.Event().wait(seconds)

        onchain = _onchain()
        chain = self._open_chain or (lambda: onchain.open_chain(self.config))
        number = onchain.send_bundle(self.server, self.http, self.keys, chain, bundles, wait)
        commits = {project: str(work["commit"]) for project, work in works.items()}
        places = {"round": number, "projects": self._mine(number) | commits}
        write_state(
            self.config.cache,
            **{PLACES: places, SENT: {"round": number, "projects": sent}} | before,
        )

    # The results

    def me(self, timeout: float | None = None) -> dict[str, Any]:
        """The miner's submissions, newest first, what its merged work is worth and its weight."""
        hotkey = self.keys.hotkey_ss58
        rows = self._get("/v1/submissions", timeout=timeout, hotkey=hotkey, limit=SUBMISSIONS_SHOWN)
        scores = self._get("/v1/scores", timeout=timeout)
        at, sent = self._places()
        taken_in = {row["project"] for row in rows if row["round"] == at}
        return {
            "name": self.config.name,
            "network": "subnet",
            "hotkey": hotkey,
            "weight": float(scores["weights"].get(hotkey, 0.0)),
            "worth": float(scores["worth"].get(hotkey, 0.0)),
            "pushes": [
                {"project": project, "commit": commit, "round": at}
                for project, commit in sent.items()
                if project not in taken_in
            ],
            "submissions": [
                {
                    "id": len(rows) - index,
                    "project": row["project"],
                    "round": row["round"],
                    "status": row["status"],
                    "value": row["score"],
                    "code": row["code"],
                    "message": row["message"],
                    "merged": row["status"] == "merged",
                    "winner_status": "failed" if row["code"] == "MINER_WINNER_CHECK" else None,
                }
                for index, row in enumerate(rows)
            ],
        }

    def submission(self, submission_id: int) -> dict[str, Any]:
        row = next(s for s in self.me()["submissions"] if s["id"] == submission_id)
        issues = [{"kind": "winner check", "detail": row["message"]}] if row["message"] else []
        return {"submission": row, "winner": {"issues": issues}}

    def base_results(self, commit: str, timeout: float | None = None) -> dict[str, Any] | None:
        """The coordinator publishes none, so the miner prepares each base itself."""
        return None

    def direct_merges(self) -> list[dict[str, Any]]:
        return []
