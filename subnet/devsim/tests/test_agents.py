"""What agents are told about each tool is written from the specs and is current."""

import json

from devsim.tests.sim_fixture import ROOT
from openware_devsim import agents

SOURCE = """
/** The options of save(). Each is optional. */
export interface AudioSaveOptions {
\t/**
\t * What to write: wav (the default)
\t * or flac.
\t */
\treadonly format?: string;
\t/** The sample rate in Hz. */
\treadonly rate?: number;
\treadonly undocumented?: string;
}

// audio.plot-spectrum
export interface AudioSaveOptions {
\t/** For format spectrum: the Size. */
\treadonly size?: number;
\t/** project or selection. */
\treadonly range?: "project" | "selection";
}
"""


def test_every_projects_file_is_what_the_specs_say_now() -> None:
    assert agents.stale(ROOT) == [], "run `uv run openware-devsim agents` and commit the files"


def test_save_options_come_from_every_block_of_the_state_module() -> None:
    assert agents.save_options(SOURCE) == [
        {"name": "format", "about": "What to write: wav (the default) or flac.", "type": "string"},
        {"name": "rate", "about": "The sample rate in Hz.", "type": "number"},
        {"name": "size", "about": "For format spectrum: the Size.", "type": "number"},
        {"name": "range", "about": "project or selection."},
    ]


def test_a_command_carries_what_the_spec_says_of_its_arguments() -> None:
    found = json.loads((ROOT / agents.FOLDER / "audio-editor-native.json").read_text("utf-8"))
    amplify = next(command for command in found["commands"] if command["id"] == "effect.amplify")
    assert amplify["feature"] == "audio.effects"
    by_name = {arg["name"]: arg for arg in amplify["args"]}
    assert by_name["allowClipping"]["type"] == "boolean"
    assert by_name["allowClipping"]["default"] is False
    assert "type" not in by_name["amplification"], "an argument given in words has no type"
    imports = next(c for c in found["commands"] if c["id"] == "file.import-audio")
    assert imports["args"][0]["type"] == "files"
    assert [option["name"] for option in found["save"]][:2] == ["format", "name"]
