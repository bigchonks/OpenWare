import json
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest

from suite_harness.model.client import ChatClient
from suite_harness.model.connect import FakeChat
from suite_harness.model.fake import FakeModel
from suite_harness.model.proxy import Budget, Upstream, handler
from suite_harness.quality import Review, components, number_hunks, quality_factor, review
from suite_shared.errors import ErrorCode, HarnessError
from suite_shared.repo import find_root
from suite_shared.scoring import load_scoring
from suite_shared.spec import load_spec

ROOT = find_root(Path(__file__))
SCORING = load_scoring(ROOT)
SCRIPT = {
    "criteria": {
        "pdf.merge.output": {
            "steps": [
                {
                    "name": "click",
                    "arguments": {"target": {"frame": "tool", "role": "button", "name": "Merge"}},
                }
            ],
            "pass_if": ["Alpha page 1"],
        }
    },
    "review": {
        "scores": dict.fromkeys(
            ("fit", "correctness", "clarity", "layers", "focus", "tests", "accessibility"), 0.8
        ),
        "unrelated_hunks": [2],
        "notes": "ok",
    },
}
TOOLS = [{"type": "function", "function": {"name": "verdict"}}]


def test_fake_model_replays_steps_then_judges() -> None:
    fake = FakeModel(SCRIPT)
    messages = [{"role": "user", "content": "Criterion id: pdf.merge.output"}]
    first = fake.reply({"messages": messages, "tools": TOOLS})
    call = first["choices"][0]["message"]["tool_calls"][0]
    assert call["function"]["name"] == "click"
    messages += [first["choices"][0]["message"], {"role": "tool", "content": "Alpha page 1"}]
    final = fake.reply({"messages": messages, "tools": TOOLS})["choices"][0]["message"][
        "tool_calls"
    ][0]
    assert json.loads(final["function"]["arguments"])["result"] == "pass"


def serve(upstream: Upstream, budget: Budget) -> str:
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler(upstream, budget))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}/v1"


def test_proxy_forces_the_model_and_enforces_the_budget() -> None:
    seen: list[dict[str, object]] = []

    class Recording(FakeModel):
        def reply(self, request: dict[str, object]) -> dict[str, object]:  # type: ignore[override]
            seen.append(request)
            return super().reply(request)

    upstream = Upstream("", "pinned-model", "", {"temperature": 0}, Recording(SCRIPT))
    client = ChatClient(serve(upstream, Budget(max_requests=1, max_tokens=100)), model="anything")
    client.complete([{"role": "user", "content": "hi"}])
    assert seen[0]["model"] == "pinned-model" and seen[0]["temperature"] == 0
    with pytest.raises(HarnessError) as error:
        client.complete([{"role": "user", "content": "again"}])
    assert error.value.code is ErrorCode.VALIDATOR_MODEL_BUDGET


def test_a_separator_inside_a_line_of_the_diff_starts_no_hunk() -> None:
    diff = "diff --git a/x b/x\n@@ -1 +1 @@\n-a\n+b\x0c@@ -9 +9 @@\r@@ -9 +9 @@\n"
    numbered, count = number_hunks(diff)
    assert count == 1 and numbered.count("[hunk") == 1


def test_review_takes_the_median_and_counts_unrelated_hunks() -> None:
    diff = "diff --git a/x b/x\n@@ -1 +1 @@\n-a\n+b\n@@ -5 +5 @@\n-c\n+d\n"
    assert number_hunks(diff)[1] == 2
    result = review(
        FakeChat(FakeModel(SCRIPT)),
        diff,
        load_spec(ROOT, "pdf-toolkit"),
        ["pdf.merge.add"],
        SCORING.quality,
        ROOT,
    )
    assert result.score == pytest.approx(0.8) and (result.unrelated, result.hunks) == (1, 2)
    parts = components(
        result,
        {"average_complexity": 2, "duplicated_lines": 0},
        {"average_complexity": 3, "duplicated_lines": 25},
    )
    assert parts == {"review": 0.8, "hunks": 0.5, "complexity": 0.5, "duplication": 0.5}
    assert quality_factor(parts, SCORING.quality) == pytest.approx(
        0.5 + 0.5 * (0.8 * 0.5 + 0.5 * 0.5)
    )


def test_review_without_valid_json_is_a_validator_error() -> None:
    bad = FakeChat(FakeModel({"review": "not json"}))

    with pytest.raises(HarnessError) as error:
        review(bad, "@@ -1 +1 @@\n+x\n", load_spec(ROOT, "pdf-toolkit"), [], SCORING.quality, ROOT)
    assert error.value.code is ErrorCode.VALIDATOR_MODEL


def test_quality_never_drops_below_the_minimum() -> None:
    parts = components(
        Review(0.0, 3, 3, []), {}, {"average_complexity": 99, "duplicated_lines": 999}
    )
    assert quality_factor(parts, SCORING.quality) == SCORING.quality.min
