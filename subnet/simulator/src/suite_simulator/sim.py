"""Runs synthetic miners through the real scoring, similarity, consensus, ledger and weight code.

Only the harness's measurements are simulated: a criterion counts as verified when the work
implements it. Everything after that is the production code path.
"""

import hashlib
import hmac
import random
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from suite_harness.scoring import inflated, submission_score, submission_value
from suite_harness.similarity.fingerprint import Fingerprints
from suite_harness.similarity.verdict import best_match, comparison_set, multiplier, should_check
from suite_shared.consensus import SignedReport, combine
from suite_shared.context import Comparison, EvaluationContext
from suite_shared.incentives import Contender, ema_alpha, miner_weights, ranked, update_scores
from suite_shared.ledger import GENESIS, Record, make_record, round_results
from suite_shared.scoring import Scoring
from suite_simulator.agents import Agent, Key, Revealed, Work
from suite_simulator.market import Market

START = datetime(2026, 1, 1, tzinfo=UTC)
VALIDATORS = (("v1", 600.0), ("v2", 300.0), ("v3", 100.0))


@dataclass
class Live:
    """A submission that is still eligible: new this round, or carried over."""

    id: str
    key: Key
    work: Work
    round: int
    committed_at: datetime
    revealed_at: datetime
    block: int
    carry_left: int = 0
    score: float = 0.0


@dataclass
class Outcome:
    rounds: int
    emission: dict[str, float]
    """Each agent's share of all miner emission over the run, summed across its hotkeys."""
    scores: dict[str, list[float]]
    """Each agent's best hotkey moving score after every round."""
    submission_scores: dict[str, list[float]]
    """Each agent's best submission score in each round it submitted, the moving average's input."""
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
        shares: dict[str, float],
        seed: int = 1,
        round_seconds: int = 3600,
        carry_rounds: int = 6,
    ) -> None:
        self.agents = agents
        self.scoring = scoring
        self.shares = shares
        self.rng = random.Random(seed)
        self.market = Market(shares, self.rng)
        self.round_seconds = round_seconds
        self.carry_rounds = carry_rounds
        self.owner_of = {k.hotkey: a.name for a in agents for k in a.keys}
        self.ledger: list[Record] = []
        self.revealed: list[Revealed] = []
        self.history: list[tuple[datetime, Live]] = []
        self.live: list[Live] = []
        self.scores: dict[tuple[str, str], float] = {}
        self.block = 0
        self.last_round: list[Record] = []
        self.hotkey_of: dict[str, str] = {}

    def _append(self, kind: str, number: int, body: dict[str, Any]) -> None:
        prev = self.ledger[-1].hash if self.ledger else GENESIS
        self.ledger.append(make_record(len(self.ledger), kind, number, body, prev, _sign, "sim"))

    def _context(self, item: Live) -> EvaluationContext:
        comparisons = tuple(
            Comparison(
                other.id,
                other.key.coldkey,
                other.score,
                revealed,
                other.work.fingerprints,
                other.carry_left > 0,
            )
            for revealed, other in self.history
            if other.score >= self.scoring.similarity.min_score
        )
        return EvaluationContext(
            item.id,
            item.key.coldkey,
            item.committed_at,
            frozenset(self.market.met),
            comparisons=comparisons,
        )

    def _report(self, item: Live) -> dict[str, Any]:
        """What every validator's harness would report: verified value, similarity and score."""
        project, work = item.work.project, item.work
        claimed = sum(self.market.value(project, c) for c in work.claimed)
        verified_ids = [
            c for c in work.claimed if c in work.implemented and c not in self.market.met
        ]
        verified = sum(self.market.value(project, c) for c in verified_ids)
        if inflated(verified, claimed, self.scoring):
            return {
                "status": "failed",
                "error": {"code": "MINER_CLAIMS_INFLATED"},
                "value": 0.0,
                "submission_score": 0.0,
                "claims": [],
            }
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
            "claims": [
                {"type": "feature", "criteria": [{"id": c, "verified": True} for c in verified_ids]}
            ],
            "fingerprints": [],
        }

    def run_round(self, number: int) -> None:
        opens = START + timedelta(seconds=(number - 1) * self.round_seconds)
        closes = opens + timedelta(seconds=self.round_seconds)
        new: list[Live] = []
        entries = [
            (agent, key, work)
            for agent in self.agents
            for key, work in agent.submit(number, self.market, self.revealed)
        ]
        self.rng.shuffle(entries)
        for offset, (_, key, work) in enumerate(entries):
            self.block += 1
            committed = opens + timedelta(seconds=1 + offset)
            new.append(
                Live(
                    f"{number}-{work.project}-{key.hotkey}",
                    key,
                    work,
                    number,
                    committed,
                    closes,
                    self.block,
                )
            )
        competing = new + self.live
        first = len(self.ledger)
        results: dict[str, Any] = {}
        for item in competing:
            report = self._report(item)
            result = combine([SignedReport(v, stake, report, item.id) for v, stake in VALIDATORS])
            results[item.id] = result
            item.score = result.submission_score if result.status == "scored" else 0.0
            self._append("submission", number, {
                "submission_id": item.id, "project": item.work.project, "hotkey": item.key.hotkey,
                "coldkey": item.key.coldkey, "status": result.status, "submission_score": item.score,
            })  # fmt: skip
        by_project: dict[str, list[Contender]] = defaultdict(list)
        for item in competing:
            if results[item.id].status == "scored":
                by_project[item.work.project].append(Contender(item.id, item.score, item.block))
        merged: set[str] = set()
        for project, contenders in sorted(by_project.items()):
            order = ranked(contenders)
            if order:
                winner = order[0].submission_id
                merged.add(winner)
                self.market.close(project, set(results[winner].criteria))
                self._append("merge", number, {"submission_id": winner, "project": project})
        self._append("round", number, {
            "length_seconds": self.round_seconds,
            "half_life_hours": self.scoring.score.half_life_hours,
            "winner_boost": self.scoring.score.winner_boost,
        })  # fmt: skip
        alpha = ema_alpha(self.round_seconds, self.scoring.score.half_life_hours)
        this_round = self.ledger[first:]
        self.scores = update_scores(
            self.scores, round_results(this_round, number), alpha, self.scoring.score.winner_boost
        )
        self.last_round = this_round
        self.hotkey_of |= {item.id: item.key.hotkey for item in competing}
        for item in new:
            self.revealed.append(Revealed(number, item.key.hotkey, item.work, item.score))
            self.history.append((closes, item))
        self.live = []
        for item in competing:
            if item.id in merged or results[item.id].status != "scored":
                continue
            item.carry_left = self.carry_rounds if item.round == number else item.carry_left - 1
            if item.carry_left >= 1:
                self.live.append(item)
        window = closes - timedelta(hours=self.scoring.similarity.window_hours + 1)
        self.history = [(t, i) for t, i in self.history if t >= window or i in self.live]

    def run(self, rounds: int) -> Outcome:
        emission: dict[str, float] = defaultdict(float)
        best: dict[str, list[float]] = defaultdict(list)
        sub_scores: dict[str, list[float]] = defaultdict(list)
        wins: dict[str, int] = defaultdict(int)
        eligible = set(self.owner_of)
        for number in range(1, rounds + 1):
            self.run_round(number)
            weights = miner_weights(
                self.scores, self.shares, eligible,
                self.scoring.score.concentration_cap, self.scoring.score.cap_min_miners,
            )  # fmt: skip
            for hotkey, weight in weights.items():
                emission[self.owner_of[hotkey]] += weight / rounds
            for agent in self.agents:
                own = [self.scores.get((k.hotkey, p), 0.0) for k in agent.keys for p in self.shares]
                best[agent.name].append(max(own, default=0.0))
            round_best: dict[str, float] = {}
            for record in self.last_round:
                if record.kind == "submission":
                    owner = self.owner_of[record.body["hotkey"]]
                    round_best[owner] = max(
                        round_best.get(owner, 0.0), record.body["submission_score"]
                    )
                if record.kind == "merge":
                    wins[self.owner_of[self.hotkey_of[record.body["submission_id"]]]] += 1
            for owner, score in round_best.items():
                sub_scores[owner].append(score)
        return Outcome(
            rounds, dict(emission), dict(best), dict(sub_scores), dict(wins), self.ledger
        )
