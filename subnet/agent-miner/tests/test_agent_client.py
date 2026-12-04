from typing import Any

from openware_agent_miner.client import SimClient, SimError, not_merged


class FakeClient(SimClient):
    """The sim's answers as two dictionaries."""

    def __init__(self, submissions: list[dict[str, Any]], winners: dict[int, Any]) -> None:
        self.submissions, self.winners, self.down = submissions, winners, False

    def me(self, timeout: float | None = None) -> dict[str, Any]:
        if self.down:
            raise SimError("Cannot reach the sim")
        return {"name": "ada", "submissions": self.submissions}

    def submission(self, submission_id: int) -> dict[str, Any]:
        return {"submission": {}, "report": {}, "winner": self.winners.get(submission_id)}


ISSUES = {
    "status": "failed",
    "issues": [
        {"severity": "medium", "kind": "does not work", "detail": 'effect.vocoder: button "Apply"'},
        {"severity": "low", "kind": "accessibility", "detail": "label at Play"},
    ],
}


def test_the_latest_submission_of_the_project_says_why_it_was_not_merged() -> None:
    client = FakeClient(
        [
            {"id": 7, "project": "audio", "winner_status": "passed"},
            {"id": 9, "project": "audio", "winner_status": "failed"},
            {"id": 12, "project": "pdf", "winner_status": "passed"},
        ],
        {9: ISSUES},
    )
    assert not_merged(client, "audio") == (
        'does not work: effect.vocoder: button "Apply"',
        "accessibility: label at Play",
    )
    assert not_merged(client, "pdf") == ()
    assert not_merged(client, "unknown") == ()


def test_an_older_rejection_or_a_sim_that_cannot_be_asked_says_nothing() -> None:
    merged_since = FakeClient(
        [
            {"id": 9, "project": "audio", "winner_status": "failed"},
            {"id": 10, "project": "audio", "winner_status": "passed"},
        ],
        {9: ISSUES},
    )
    assert not_merged(merged_since, "audio") == ()
    waiting = FakeClient([{"id": 11, "project": "audio", "winner_status": None}], {})
    assert not_merged(waiting, "audio") == ()
    down = FakeClient([{"id": 9, "project": "audio", "winner_status": "failed"}], {9: ISSUES})
    down.down = True
    assert not_merged(down, "audio") == ()
