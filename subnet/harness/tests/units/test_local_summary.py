from openware_harness.local.summary import summary

HOSTILE = "tests/validation/audio/hostile.test.ts"


def _row(title: str, base: str, candidate: str, spec_id: str | None = None) -> dict[str, object]:
    return {
        "file": HOSTILE,
        "title": title,
        "project": "code",
        "spec_id": spec_id,
        "base": base,
        "candidate": candidate,
        "error": f"{title} left the tool not answering",
    }


def test_only_tests_beside_the_spec_that_the_change_broke_are_listed() -> None:
    report = {
        "status": "failed",
        "project": "audio-editor",
        "base_commit": "a" * 40,
        "gates": [],
        "tests": [
            _row("generate.tone takes bad input", "failed", "failed"),
            _row("effect.amplify takes bad input", "passed", "failed"),
            _row("effect.echo takes bad input", "passed", "skipped"),
        ],
    }
    text = summary(report)
    assert f"failed: {HOSTILE} > effect.amplify takes bad input" in text
    assert "generate.tone" not in text, "what failed before the change is not the change's"
    assert "effect.echo" not in text
