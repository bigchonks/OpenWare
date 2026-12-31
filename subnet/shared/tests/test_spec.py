import json
from pathlib import Path
from typing import Any

import pytest
import yaml

from e2e.practice import practice_root
from openware_shared.errors import HarnessError
from openware_shared.repo import find_root, parse_yaml
from openware_shared.spec import load_spec

ROOT = find_root(Path(__file__))


def feature(name: str, priority: int, depends_on: list[str] | None = None) -> dict[str, Any]:
    item: dict[str, Any] = {
        "id": f"demo.{name}",
        "priority": priority,
        "directory": name,
        "summary": name,
        "criteria": [{"id": f"demo.{name}.a", "given": "g", "when": "w", "then": "t"}],
    }
    if depends_on is not None:
        item["depends_on"] = depends_on
    return item


def write(tmp_path: Path, features: list[dict[str, Any]]) -> Path:
    (tmp_path / "schemas").symlink_to(ROOT / "schemas")
    (tmp_path / "product/spec").mkdir(parents=True)
    spec = {"project": "demo", "features": features}
    (tmp_path / "product/spec/demo.yaml").write_text(yaml.safe_dump(spec))
    return tmp_path


def test_features_share_priority_groups_and_wait_on_their_dependencies(tmp_path: Path) -> None:
    spec = load_spec(
        write(
            tmp_path,
            [
                feature("menu", 1),
                feature("reverb", 2, ["demo.menu"]),
                feature("echo", 1, ["demo.menu"]),
            ],
        ),
        "demo",
    )
    assert [f.id for f in spec.by_priority()] == ["demo.menu", "demo.echo", "demo.reverb"]
    reverb = spec.feature("demo.reverb")
    assert reverb is not None and reverb.value(100) == 50
    assert spec.waiting_on(reverb, {"demo.reverb.a"}) == ["demo.menu"]
    assert not spec.counts(reverb, {"demo.reverb.a"}, set())
    assert spec.counts(reverb, {"demo.reverb.a", "demo.menu.a"}, set())


@pytest.mark.parametrize(
    ("features", "problem"),
    [
        ([feature("reverb", 1, ["demo.menu"])], "depends on unknown feature demo.menu"),
        (
            [feature("a", 1, ["demo.c"]), feature("b", 1, ["demo.a"]), feature("c", 1, ["demo.b"])],
            "in a loop: demo.a -> demo.c -> demo.b -> demo.a",
        ),
        ([feature("a", 1, ["demo.a"])], "in a loop: demo.a -> demo.a"),
    ],
)
def test_unknown_dependencies_and_loops_are_rejected(
    tmp_path: Path, features: list[dict[str, Any]], problem: str
) -> None:
    with pytest.raises(HarnessError, match=problem):
        load_spec(write(tmp_path, features), "demo")


@pytest.mark.parametrize(
    "path", sorted((ROOT / "product/spec").glob("*.yaml")), ids=lambda p: p.stem
)
def test_the_spec_of_every_app_is_valid(path: Path) -> None:
    assert load_spec(ROOT, path.stem).features


def test_the_pdf_toolkit_spec_loads_with_its_dependencies() -> None:
    spec = load_spec(practice_root(), "pdf-toolkit")
    history, watermark = spec.feature("pdf.history"), spec.feature("pdf.watermark")
    assert history is not None and history.depends_on == ("pdf.workspace", "pdf.delete")
    assert watermark is not None and "pdf.reverse" in watermark.depends_on
    assert {f.priority for f in spec.features} == {1, 2, 3}


def with_command(args: dict[str, Any], presets: list[str] | None = None) -> list[dict[str, Any]]:
    item = feature("echo", 1)
    command: dict[str, Any] = {"id": "effect.echo", "summary": "Echo", "args": args}
    if presets is not None:
        command["presets"] = presets
    item["commands"] = [command]
    return [item]


def test_a_setting_carries_its_default_and_its_range_or_options(tmp_path: Path) -> None:
    args = {
        "delay": {"about": "Delay in seconds", "default": 1, "min": 0.5, "max": 5},
        "shape": {"about": "The curve", "default": "soft", "options": ["soft", "hard"]},
        "wetOnly": {"about": "Leaves out the original", "default": False},
        "track": "the track's index",
    }
    spec = load_spec(write(tmp_path, with_command(args, ["Cave", "Hall"])), "demo")
    by_name = {arg.name: arg for arg in spec.commands()["effect.echo"].args}
    delay, shape, wet_only, track = (by_name[n] for n in ("delay", "shape", "wetOnly", "track"))
    assert (delay.default, delay.min, delay.max) == (1, 0.5, 5)
    assert delay.text() == "delay: Delay in seconds (default 1; 0.5 to 5)"
    assert shape.text() == "shape: The curve (default soft; one of soft, hard)"
    assert wet_only.setting and wet_only.text().endswith("(default false)")
    assert not track.setting and track.text() == "track: the track's index"
    assert spec.settings() == {
        "demo.echo": [
            {
                "command": "effect.echo",
                "settings": {
                    "delay": {"default": 1, "min": 0.5, "max": 5},
                    "shape": {"default": "soft", "options": ["soft", "hard"]},
                    "wetOnly": {"default": False},
                },
                "presets": ["Cave", "Hall"],
            }
        ]
    }


@pytest.mark.parametrize(
    ("setting", "problem"),
    [
        ({"about": "a", "default": 9, "min": 0, "max": 5}, "default outside its range"),
        ({"about": "a", "default": 1, "min": 0}, "needs both min and max"),
        ({"about": "a", "default": "soft", "min": 0, "max": 5}, "a range that does not fit"),
        ({"about": "a", "default": "loud", "options": ["soft", "hard"]}, "not one of its options"),
    ],
)
def test_a_setting_whose_default_it_cannot_take_is_rejected(
    tmp_path: Path, setting: dict[str, Any], problem: str
) -> None:
    with pytest.raises(HarnessError, match=problem):
        load_spec(write(tmp_path, with_command({"delay": setting})), "demo")


def test_each_feature_with_settings_has_a_settings_criterion() -> None:
    spec = load_spec(ROOT, "audio-editor-native")
    with_settings = spec.settings()
    assert len(with_settings) > 30
    for feature_id in with_settings:
        assert spec.criterion(f"{feature_id}.settings") is not None, feature_id
    reverb = spec.commands()["effect.reverb"]
    assert "Cathedral" in reverb.presets and reverb.args[0].default == 75


def test_a_control_that_plays_audio_names_a_criterion_of_the_spec(tmp_path: Path) -> None:
    item = feature("play", 1)
    item["commands"] = [{"id": "transport.play", "summary": "Plays"}]
    item["controls"] = [
        {"role": "button", "name": "Play", "command": "transport.play", "sounds": "demo.play.a"}
    ]
    spec = load_spec(write(tmp_path, [item]), "demo")
    assert spec.features[0].controls[0].sounds == "demo.play.a"
    item["controls"][0]["sounds"] = "demo.play.heard"
    (tmp_path / "product/spec/demo.yaml").write_text(
        yaml.safe_dump({"project": "demo", "features": [item]})
    )
    with pytest.raises(HarnessError, match=r"names unknown criterion demo\.play\.heard"):
        load_spec(tmp_path, "demo")


def test_the_native_editors_play_button_is_listened_to() -> None:
    spec = load_spec(ROOT, "audio-editor-native")
    playback = spec.feature("audio.playback")
    assert playback is not None
    play = next(c for c in playback.controls if c.name == "Play")
    assert play.sounds == "audio.playback.sound" and spec.criterion(play.sounds) is not None
    formats = spec.feature("audio.import-formats")
    assert formats is not None and formats.priority == 1


def test_an_argument_named_on_keeps_its_name() -> None:
    """PyYAML reads on, off, yes and no as true and false, which gave AI apps a wrong name."""
    text = "{on: x, off: y, yes: z, no: off, bold: true, light: false}"
    assert parse_yaml(text) == {
        "on": "x", "off": "y", "yes": "z", "no": "off", "bold": True, "light": False,
    }  # fmt: skip
    for path in sorted((ROOT / "product/agents").glob("*.json")):
        commands = json.loads(path.read_text(encoding="utf-8"))["commands"]
        names = {arg["name"] for command in commands for arg in command.get("args", [])}
        assert not names & {"True", "False"}, path.name
