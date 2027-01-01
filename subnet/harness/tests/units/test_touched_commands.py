from openware_harness.gates.validation import touched_commands
from openware_shared.repo import find_root
from openware_shared.spec import load_spec


def test_a_change_names_the_commands_of_the_features_it_touches() -> None:
    spec = load_spec(find_root(), "press")
    text = next(feature for feature in spec.features if feature.directory == "text")
    touched = touched_commands(
        spec,
        "tools/press",
        ["tools/press/src/features/text/state.ts", "tools/press/src/model/document.ts"],
    )
    assert touched == {command.id for command in text.commands} and touched
    assert not touched_commands(spec, "tools/press", ["tools/press/src/model/document.ts"])
    assert touched_commands(spec, "tools/press", ["tools/press/src/features/text.rs"]) == touched
