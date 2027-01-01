"""Runs synthetic miners through the real scoring, similarity, consensus, ledger and weight code.

Only the harness's measurements are simulated: a feature counts when the work implements it. Everything after that is the production code path.
"""

import hashlib
import hmac
import random
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from openware_harness.scoring import submission_score, submission_value
from openware_harness.similarity.fingerprint import Fingerprints
from openware_harness.similarity.verdict import best_match, comparison_set, multiplier, should_check
from openware_shared.claims import UNTESTED
from openware_shared.consensus import SignedReport, combine
from openware_shared.context import Comparison, EvaluationContext
from openware_shared.incentives import Contender, kept_after, miner_weights, ranked, update_worth
from openware_shared.ledger import GENESIS, Record, make_record, round_changes
from openware_shared.scoring import Scoring
from openware_simulator.agents import Agent, Key, Revealed, Work
from openware_simulator.market import Market

START = datetime(2026, 1, 1, tzinfo=UTC)
VALIDATORS = (("v1", 600.0), ("v2", 300.0), ("v3", 100.0))


@dataclass
class Entry:
    """One submission of a round."""

    id: str
    key: Key
    work: Work
    round: int
    committed_at: datetime
    revealed_at: datetime
    block: int
    score: float = 0.0


@dataclass
class Outcome:
    rounds: int
    emission: dict[str, float]
    """Each agent's share of all miner emission over the run, summed across its hotkeys."""
    worth: dict[str, list[float]]
    """What each agent's merged work is worth after every round, summed across its hotkeys."""
    wins: dict[str, int]
    ledger: list[Record] = field(default_factory=list)


def as_fingerprints(prints: frozenset[int]) -> Fingerprints:
    """Each synthetic line carries one fingerprint, so similarity is the share of shared lines."""
    return Fingerprints({("code", i): frozenset({h}) for i, h in enumerate(sorted(prints))})


def _sign(message: bytes) -> bytes:
    return hmac.new(b"simulator", message, hashlib.sha256).digest()


class Simulation:
    def __init__(
        self,
        agents: list[Agent],
        scoring: Scoring,
        projects: tuple[str, ...],
        seed: int = 1,
        round_seconds: int = 3600,
    ) -> None:
        self.agents = agents
        self.scoring = scoring
        self.rng = random.Random(seed)
        self.market = Market(projects, self.rng)
        self.round_seconds = round_seconds
        self.owner_of = {k.hotkey: a.name for a in agents for k in a.keys}
        self.ledger: list[Record] = []
        self.revealed: list[Revealed] = []
        self.history: list[tuple[datetime, Entry]] = []
        self.worth: dict[str, float] = {}
        self.block = 0
        self.last_round: list[Record] = []
        self.hotkey_of: dict[str, str] = {}

    def _append(self, kind: str, number: int, body: dict[str, Any]) -> None:
        prev = self.ledger[-1].hash if self.ledger else GENESIS
        self.ledger.append(make_record(len(self.ledger), kind, number, body, prev, _sign, "sim"))

    def _context(self, item: Entry) -> EvaluationContext:
        comparisons = tuple(
            Comparison(
                other.id,
                other.key.coldkey,
                other.score,
                revealed,
                other.work.fingerprints,
            )
            for revealed, other in self.history
            if other.score >= self.scoring.similarity.min_score
        )
        return EvaluationContext(
            item.id, item.key.coldkey, item.committed_at, comparisons=comparisons
        )

    def _report(self, item: Entry) -> dict[str, Any]:
        """What every validator's harness would report: the value of the features the work newly
        completes, similarity and score."""
        project, work = item.work.project, item.work
        verified_ids = [c for c in work.implemented if c not in self.market.met]
        verified = sum(self.market.value(project, c) for c in verified_ids)
        before = submission_score(submission_value(verified, work.quality, 1.0), self.scoring)
        mult, sim = 1.0, 0.0
        if should_check(before, self.scoring.similarity):
            match = best_match(
                as_fingerprints(work.fingerprints),
                comparison_set(self._context(item), self.scoring.similarity),
            )
            if match is not None:
                sim, mult = match.score, multiplier(match.score, self.scoring.similarity)
        value = submission_value(verified, work.quality, mult)
        return {
            "status": "scored",
            "value": value,
            "submission_score": submission_score(value, self.scoring),
            "similarity": {"score": sim},
            "criteria": verified_ids,
            "fingerprints": [],
        }

    def run_round(self, number: int) -> None:
        opens = START + timedelta(seconds=(number - 1) * self.round_seconds)
        closes = opens + timedelta(seconds=self.round_seconds)
        competing: list[Entry] = []
        entries = [
            (agent, key, work)
            for agent in self.agents
            for key, work in agent.submit(number, self.market, self.revealed)
        ]
        self.rng.shuffle(entries)
        for offset, (_, key, work) in enumerate(entries):
            self.block += 1
            committed = opens + timedelta(seconds=1 + offset)
            competing.append(
                Entry(
                    f"{number}-{work.project}-{key.hotkey}",
                    key,
                    work,
                    number,
                    committed,
                    closes,
                    self.block,
                )
            )
        results: dict[str, Any] = {}
        by_project: dict[str, list[Contender]] = defaultdict(list)
        for item in competing:
            report = self._report(item)
            result = combine([SignedReport(v, stake, report, item.id) for v, stake in VALIDATORS])
            results[item.id] = result
            item.score = result.submission_score if result.status == "scored" else 0.0
            by_project[item.work.project].append(Contender(item.id, item.score, item.block))
        # Everybody claims the score they have, so the best of a project is the only one tested.
        best = {project: order[0].submission_id for project, entries in by_project.items()
                if (order := ranked(entries))}  # fmt: skip
        first = len(self.ledger)
        for item in competing:
            tested = item.id in best.values()
            self._append("submission", number, {
                "submission_id": item.id, "project": item.work.project, "hotkey": item.key.hotkey,
                "coldkey": item.key.coldkey, "status": "scored" if tested else UNTESTED,
                "submission_score": item.score if tested else 0.0,
                "value": results[item.id].value if tested else 0.0,
            })  # fmt: skip
        for project, winner in sorted(best.items()):
            self.market.close(project, set(results[winner].criteria))
            self._append("merge", number, {"submission_id": winner, "project": project})
        self._append("round", number, {
            "closes_at": closes.isoformat(),
            "half_life_hours": self.scoring.score.half_life_hours,
        })  # fmt: skip
        kept = kept_after(self.round_seconds, self.scoring.score.half_life_hours)
        self.last_round = self.ledger[first:]
        self.worth = update_worth(self.worth, round_changes(self.last_round, number), kept)
        self.hotkey_of |= {item.id: item.key.hotkey for item in competing}
        for item in competing:
            self.revealed.append(Revealed(number, item.key.hotkey, item.work, item.score))
            self.history.append((closes, item))
        window = closes - timedelta(hours=self.scoring.similarity.window_hours + 1)
        self.history = [(t, i) for t, i in self.history if t >= window]

    def run(self, rounds: int) -> Outcome:
        emission: dict[str, float] = defaultdict(float)
        worth: dict[str, list[float]] = defaultdict(list)
        wins: dict[str, int] = defaultdict(int)
        eligible = set(self.owner_of)
        for number in range(1, rounds + 1):
            self.run_round(number)
            for hotkey, weight in miner_weights(self.worth, eligible).items():
                emission[self.owner_of[hotkey]] += weight / rounds
            for agent in self.agents:
                worth[agent.name].append(sum(self.worth.get(k.hotkey, 0.0) for k in agent.keys))
            for record in self.last_round:
                if record.kind == "merge":
                    wins[self.owner_of[self.hotkey_of[record.body["submission_id"]]]] += 1
        return Outcome(rounds, dict(emission), dict(worth), dict(wins), self.ledger)
