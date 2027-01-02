"""When a command counts as faster or slower than on main, and what a speedup is worth."""

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest

from e2e.practice import practice_root
from openware_harness import speed
from openware_harness.speed import (
    Speeds,
    judged,
    own_check,
    parse_speeds,
    quicker,
    speed_rows,
    speeds_from_rows,
    speedup_values,
    still_suspected,
    suspects,
    telling_tests,
    totals,
)
from openware_shared.repo import find_root
from openware_shared.scoring import CommandSpeed, load_scoring
from openware_shared.spec import Command, Feature, Spec

SCORING = load_scoring(find_root(Path(__file__)))
SETTINGS = replace(SCORING.perf.commands, min_ms=100, min_speedup=1.25, report_slowdown=2.0)
P = SCORING.perf.max_p_value


def key(title: str) -> tuple[str, str, str]:
    return ("t.test.ts", title, "code")


def ran(**tests: dict[str, float]) -> Speeds:
    """What each test's commands took, each run once."""
    return {key(t): {c: (1, ms, ms) for c, ms in uses.items()} for t, uses in tests.items()}


def test_readings_are_taken_from_passed_tests_only_and_survive_the_cache() -> None:
    def test(title: str, status: str, meta: Any) -> dict[str, Any]:
        return {"title": title, "status": status, "meta": meta}

    uses = {"save": [2, 300.5, 200.5], "": [1, 5, 5]}
    report = {
        "testResults": [
            {
                "name": "t.test.ts",
                "assertionResults": [
                    test("a", "passed", {"speed": uses}),
                    test("b", "failed", {"speed": uses}),
                    test("c", "passed", {}),
                ],
            }
        ]
    }
    found = parse_speeds(json.dumps(report), lambda _name, title: key(title))
    assert found == {key("a"): {"save": (2, 300.5, 200.5), "": (1, 5.0, 5.0)}}
    assert speeds_from_rows(json.loads(json.dumps(speed_rows(found)))) == found


def test_only_large_differences_in_long_commands_of_common_tests_are_suspected() -> None:
    base = ran(a={"open": 400, "save": 400, "turn": 9, "same": 300, "": 900}, gone={"old": 900})
    candidate = ran(
        a={"open": 300, "save": 900, "turn": 1, "same": 290, "": 100}, new={"fresh": 900}
    )
    assert suspects(base, candidate, SETTINGS) == ["open", "save"]
    assert suspects(base, base, SETTINGS) == []


def test_the_tests_run_again_are_those_where_the_command_takes_most() -> None:
    base = ran(a={"open": 10}, b={"open": 500}, c={"open": 90}, d={"save": 50})
    assert telling_tests(base, base, ["open"]) == [key("b")]
    assert telling_tests(base, base, ["open", "save"]) == [key("b"), key("d")]


def runs(median: float, other: float = 0.0, count: int = 8, start: float = 50) -> list[dict[str, float]]:  # fmt: skip
    """`count` runs in which save takes about `median` ms, spread by 2%, and open takes `other`."""
    spread = [1 + 0.02 * (n / (count - 1) - 0.5) for n in range(count)]
    return [{"save": median * s, "open": other, "": start} for s in spread]


@pytest.mark.parametrize(
    ("base", "candidate", "faster", "slower"),
    [
        (runs(400), runs(200), True, False),
        (runs(400), runs(330), False, False),
        (runs(400), runs(1000), False, True),
        (runs(400), runs(600), False, False),
        (runs(30), runs(90), False, False),
    ],
    ids=["twice as fast", "a little faster", "slower", "a little slower", "slow but short"],
)
def test_a_confirmed_difference_has_to_be_large(
    base: Any, candidate: Any, faster: bool, slower: bool
) -> None:
    [change] = judged(base, candidate, ["save"], SETTINGS, P)
    assert (change.faster, change.slower) == (faster, slower)


def test_runs_that_overlap_confirm_nothing() -> None:
    noisy = [{"save": ms} for ms in (900, 210, 200, 190, 880, 205, 195, 870)]
    [change] = judged(noisy, [{"save": ms} for ms in (600, 150, 620, 140, 610, 145, 630, 150)], ["save"], SETTINGS, P)  # fmt: skip
    assert not change.faster and not change.slower


def test_a_suspicion_that_two_runs_do_not_bear_out_is_dropped() -> None:
    def worth(base: float, candidate: float, count: int) -> bool:
        sides = ([{"save": ms}] * count for ms in (base, candidate))
        return still_suspected(*sides, ["save"], SETTINGS)

    assert worth(400, 400, 1), "one run says too little"
    assert not worth(400, 390, 2) and not worth(400, 500, 2)
    assert worth(400, 300, 2) and worth(400, 900, 2)
    assert worth(400, 350, 3) and not worth(400, 350, 4), "1.14 times will not become 1.25"
    assert worth(400, 700, 2), "one run may show less than there is"
    assert not worth(400, 580, 2), "a slowdown too small to report"


@pytest.mark.parametrize("moved", [{"other": 210}, {"start": 260}])
def test_work_that_only_moved_elsewhere_is_no_speedup(moved: dict[str, float]) -> None:
    [change] = judged(runs(400), runs(200, **moved), ["save"], SETTINGS, P)
    assert change.comparison.ratio == pytest.approx(2, abs=0.01) and not change.faster


def feature(name: str, priority: int, *commands: str) -> Feature:
    return Feature(name, priority, name, "", (), commands=tuple(Command(c, "") for c in commands))


def test_a_command_measured_for_looking_slower_is_no_speedup() -> None:
    """A miner's own check measures a short command again when one slow moment made it look slower.
    Validators never would, so a speedup found that way must not reach its claim."""
    base, candidate = ran(one={"save": 36.0}), ran(one={"save": 120.0})
    asked = suspects(base, candidate, SETTINGS)
    gains = suspects(base, candidate, SETTINGS, slowdowns=False)
    assert (asked, gains) == (["save"], [])
    [change] = judged(runs(36, start=5), runs(23, start=5), asked, SETTINGS, P, gains)
    assert not change.faster


@pytest.mark.parametrize(("longest", "after"), [(120.0, 60.0), (400.0, 310.0)])
def test_a_miners_own_check_leaves_out_speedups_another_machine_may_not_see(
    longest: float, after: float
) -> None:
    def faster(settings: CommandSpeed) -> bool:
        base = ran(one={"save": longest})
        gains = suspects(base, ran(one={"save": after}), settings, slowdowns=False)
        before, now = runs(longest, start=5), runs(after, start=5)
        return judged(before, now, ["save"], settings, P, gains)[0].faster

    assert faster(SETTINGS), "a validator counts it"
    assert not faster(own_check(SETTINGS)), "its miner does not rely on it"


def test_a_feature_that_got_faster_counts_once_by_its_priority() -> None:
    spec = Spec("p", (feature("split", 2, "file.split", "file.extract"),), ())
    base = [
        {"file.split": 400.0 + n, "file.extract": 400.0 + n, "save": 400.0 + n} for n in range(8)
    ]
    after = [
        {"file.split": 100.0 + n, "file.extract": 200.0 + n, "save": 200.0 + n} for n in range(8)
    ]
    changes = judged(base, after, ["file.extract", "file.split", "save"], SETTINGS, P)
    found = speedup_values(changes, spec, SCORING)
    rate = SCORING.value.perf_rate
    assert [item["benchmark"] for item in found] == ["file.split", "save"]
    assert found[0]["value"] == pytest.approx(rate * 2 / 2, rel=0.05), "4x at priority 2"
    assert found[1]["value"] == pytest.approx(rate * 1, rel=0.05), "2x, as a first priority"


def test_totals_add_up_what_each_command_took_in_the_chosen_tests() -> None:
    speeds = ran(a={"open": 10, "": 1}, b={"open": 5}, c={"open": 100})
    assert totals(speeds, [key("a"), key("b")]) == {"open": 15, "": 1}


def test_every_project_with_speed_tests_has_them_in_one_file() -> None:
    root = practice_root()
    assert speed.speed_test_file(root, "pdf-toolkit") == ["tests/speed/pdf-toolkit.test.ts"]
    assert speed.speed_test_file(root, "example") == []


def test_the_quicker_of_two_readings_of_main_counts() -> None:
    cold = ran(a={"bold": 400.0, "save": 90.0}, b={"bold": 20.0})
    warm = ran(a={"bold": 25.0, "save": 120.0})
    assert quicker(cold, warm) == ran(a={"bold": 25.0, "save": 90.0}, b={"bold": 20.0})
    after = ran(a={"bold": 24.0, "save": 91.0}, b={"bold": 21.0})
    assert suspects(cold, after, SETTINGS) == ["bold"]
    assert suspects(quicker(cold, warm), after, SETTINGS) == []
