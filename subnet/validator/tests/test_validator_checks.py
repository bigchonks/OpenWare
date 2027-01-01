import hashlib
import hmac
from dataclasses import dataclass

import pytest

from openware_chain.chain import Neuron
from openware_shared.ledger import GENESIS, Record, digest, make_record
from openware_shared.sealing import (
    Bundle,
    CommitmentEntry,
    SealError,
    encode_commitment,
    new_key,
    seal,
    sha256,
)
from openware_validator.tasks import Task, verify_task
from openware_validator.weights import check_round, compute_weights


@dataclass
class Reveals:
    fields: list[bytes]
    block: int = 50

    def revealed(self, hotkey: str, block: int | None = None) -> list[tuple[bytes, int]]:
        return [(f, self.block) for f in self.fields]


def sealed_task(bundle_project: str = "pdf-toolkit") -> tuple[Task, bytes, Reveals]:
    """A task filed under pdf-toolkit whose commitment entry names pdf-toolkit too."""
    bundle = Bundle(bundle_project, {"project": bundle_project}, "diff")
    key = new_key()
    blob = seal(bundle.encode(), key)
    entry = CommitmentEntry("pdf-toolkit", sha256(blob), sha256(bundle.encode()), key)
    task = Task(
        "s",
        "pdf-toolkit",
        "hot",
        "cold",
        3,
        40,
        50,
        sha256(blob).hex(),
        sha256(bundle.encode()).hex(),
        key.hex(),
        False,
        {},
    )
    return task, blob, Reveals(encode_commitment(3, [entry]))


def test_task_matches_the_chain_reveal() -> None:
    task, blob, reveals = sealed_task()
    assert verify_task(reveals, task, blob).patch == "diff"


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"key": "00" * 32}, "differ"),
        ({"round_submitted": 4}, "another round"),
        ({"project": "example"}, "no entry"),
        ({"revealed_block": 51}, "No reveal"),
    ],
)
def test_task_that_differs_from_the_chain_is_refused(
    change: dict[str, object], message: str
) -> None:
    task, blob, reveals = sealed_task()
    altered = Task(**{k: change.get(k, getattr(task, k)) for k in Task.__slots__})  # type: ignore[arg-type]
    with pytest.raises(SealError, match=message):
        verify_task(reveals, altered, blob)


def test_a_bundle_for_another_project_than_its_task_is_refused() -> None:
    task, blob, reveals = sealed_task(bundle_project="example")
    with pytest.raises(SealError, match="The bundle is for example, the task for pdf-toolkit"):
        verify_task(reveals, task, blob)


SECRETS = {"v1": b"one", "v2": b"two", "coord": b"c"}


def sign_as(who: str, message: bytes) -> bytes:
    return hmac.new(SECRETS[who], message, hashlib.sha256).digest()


def verify(who: str, message: bytes, signature: bytes) -> bool:
    return who in SECRETS and hmac.compare_digest(sign_as(who, message), signature)


MAIN = "a" * 40


def published(
    validator: str, sid: str, value: float, signed_for: str | None = None, main: str = MAIN
) -> dict[str, object]:
    """A published report. `signed_for` is the submission the validator evaluated, when it is not
    the one the report is published under."""
    report = {
        "submission": {"id": signed_for or sid, "main_commit": main},
        "status": "scored",
        "value": value,
        "submission_score": round(value / (value + 20), 4),
        "criteria": [],
        "similarity": {"score": 0},
    }
    sha = digest(report)
    return {
        "submission_id": sid,
        "validator": validator,
        "report": report,
        "report_sha256": sha,
        "signature": sign_as(validator, bytes.fromhex(sha)).hex(),
    }


def records(bodies: list[tuple[str, int, dict[str, object]]]) -> list[Record]:
    out: list[Record] = []
    for kind, rnd, body in bodies:
        out.append(
            make_record(
                len(out),
                kind,
                rnd,
                body,
                out[-1].hash if out else GENESIS,
                lambda m: sign_as("coord", m),
                "coord",
            )
        )
    return out


def round_ledger(value: float, submission_score: float) -> list[Record]:
    """Round 1 with one scored submission `s` and validators v1 (stake 10) and v2 (stake 5)."""
    scored = {
        "submission_id": "s",
        "hotkey": "m",
        "coldkey": "c",
        "project": "p",
        "status": "scored",
        "value": value,
        "submission_score": submission_score,
        "report_hashes": [],
    }
    return records(
        [
            ("submission", 1, scored),
            (
                "round",
                1,
                {
                    "validators": [{"hotkey": "v1", "stake": 10}, {"hotkey": "v2", "stake": 5}],
                    "main_commit": MAIN,
                    "length_seconds": 3600,
                    "half_life_hours": 24,
                    "winner_boost": 0.5,
                },
            ),
        ]
    )


def test_ledger_values_are_corrected_to_verified_reports() -> None:
    ledger = round_ledger(99.0, 0.9)
    reports = [published("v1", "s", 20.0), published("v2", "s", 60.0)]
    forged = published("v2", "s", 1000.0) | {"signature": "00" * 32}
    fixed, found = check_round(ledger, 1, [*reports, forged], verify)
    assert {d.field for d in found} == {"value", "submission_score"}
    assert fixed[0].body["value"] == 20.0 and fixed[0].body["submission_score"] == 0.5


@pytest.mark.parametrize(
    "refiled",
    [
        published("v1", "s", 60.0, signed_for="another-submission"),
        published("v1", "s", 60.0, main="b" * 40),
    ],
)
def test_a_report_signed_for_another_submission_or_main_is_not_counted(
    refiled: dict[str, object],
) -> None:
    """The coordinator publishes v1's genuine report for other work under submission `s`."""
    ledger = round_ledger(60.0, 0.75)
    fixed, found = check_round(ledger, 1, [refiled, published("v2", "s", 20.0)], verify)
    assert {d.field for d in found} == {"value", "submission_score"}
    assert fixed[0].body["value"] == 20.0 and fixed[0].body["submission_score"] == 0.5


def test_a_malformed_published_report_does_not_stop_the_check() -> None:
    ledger = round_ledger(20.0, 0.5)
    malformed = published("v2", "s", 60.0)
    report = {"submission": {"id": "s", "main_commit": MAIN}, "status": "scored", "value": "x"}
    sha = digest(report)
    malformed |= {
        "report": report,
        "report_sha256": sha,
        "signature": sign_as("v2", bytes.fromhex(sha)).hex(),
    }
    fixed, found = check_round(ledger, 1, [published("v1", "s", 20.0), malformed], verify)
    assert found == [] and fixed == ledger


def test_weights_skip_the_owner_and_banned_coldkeys() -> None:
    round_body = {
        "validators": [],
        "length_seconds": 86400,
        "half_life_hours": 24,
        "winner_boost": 0.5,
    }
    ledger = records(
        [
            (
                "submission",
                1,
                {
                    "submission_id": "a",
                    "hotkey": "ha",
                    "coldkey": "ca",
                    "project": "p",
                    "status": "scored",
                    "submission_score": 0.8,
                },
            ),
            (
                "submission",
                1,
                {
                    "submission_id": "b",
                    "hotkey": "hb",
                    "coldkey": "cb",
                    "project": "p",
                    "status": "scored",
                    "submission_score": 0.4,
                },
            ),
            (
                "submission",
                1,
                {
                    "submission_id": "o",
                    "hotkey": "owner",
                    "coldkey": "co",
                    "project": "p",
                    "status": "scored",
                    "submission_score": 0.9,
                },
            ),
            ("round", 1, round_body),
        ]
    )
    neurons = [
        Neuron(0, "owner", "co", 1, True),
        Neuron(1, "ha", "ca", 1, False),
        Neuron(2, "hb", "cb", 1, False),
    ]
    weights = compute_weights(ledger, {"p": 1.0}, neurons, "owner", 0.25, 8)
    assert weights == pytest.approx({1: 2 / 3, 2: 1 / 3})
    banned = [
        *ledger,
        *records([("control", 1, {"action": "ban", "target": "ca", "reason": "x"})])[0:1],
    ]
    assert compute_weights(banned, {"p": 1.0}, neurons, "owner", 0.25, 8) == pytest.approx({2: 1.0})
