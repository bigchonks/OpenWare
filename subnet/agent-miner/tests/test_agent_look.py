import wave
from pathlib import Path

import pytest

from openware_agent_miner.look import Request, Seen, _linux_script, describe, parse_run
from openware_agent_miner.samples import samples


def test_commands_are_given_plain_or_with_json_arguments() -> None:
    assert parse_run(["transport.play", 'select.time={"start": 1, "end": 2.5}']) == (
        ("transport.play", {}),
        ("select.time", {"start": 1, "end": 2.5}),
    )
    with pytest.raises(ValueError, match=r"arguments of select\.time are not JSON"):
        parse_run(["select.time={start}"])
    with pytest.raises(ValueError, match="not a JSON object"):
        parse_run(["select.time=[1, 2]"])


def test_realistic_samples_are_made_once_and_are_as_long_as_a_song(tmp_path: Path) -> None:
    found = samples(tmp_path, "audio-editor-native")
    assert [path.name for path in found] == [
        "song-44100.wav",
        "song-48000.wav",
        "voice-22050-mono.wav",
    ]
    with wave.open(str(found[1])) as song:
        assert (song.getframerate(), song.getnchannels()) == (48000, 2)
        assert song.getnframes() / song.getframerate() == 180
    made = found[0].stat().st_mtime_ns
    assert samples(tmp_path, "audio-editor")[0].stat().st_mtime_ns == made
    assert samples(tmp_path, "pdf-toolkit") == []
    assert not list(tmp_path.rglob("*.partial"))


def test_what_was_seen_names_each_picture_and_what_went_wrong(tmp_path: Path) -> None:
    first, second = tmp_path / "1.png", tmp_path / "2.png"
    first.write_bytes(b"same picture")
    second.write_bytes(b"same picture")
    request = Request("audio-editor-native", (), (("transport.play", {}),), (1.0, 4.0))
    seen = Seen(
        [(1.0, first), (4.0, second)], [], ["the app was no longer running at the last picture"]
    )
    text = describe(seen, request, [Path("song-44100.wav")])
    assert "with song-44100.wav open and transport.play run" in text
    assert f"- {first}: 1 s after the commands" in text and f"- {second}: 4 s after" in text
    assert "These commands did not run: transport.play." in text
    assert "Nothing on screen changed up to the picture at 4 s" in text
    assert "Problem: the app was no longer running at the last picture" in text

    second.write_bytes(b"another picture")
    moving = describe(Seen([(1.0, first), (4.0, second)], ["transport.play"], []), request, [])
    assert "Nothing on screen changed" not in moving and "did not run" not in moving
    assert "Open each picture and look at it as a user would" in moving
    assert "phone" not in moving
    phone = Seen([(1.0, first)], ["transport.play"], ["on a phone, Save is cut off"], second)
    held = describe(phone, request, [])
    assert f"- {second}: the same on a phone" in held and "docs/styling.md, Phones" in held
    assert "Problem: on a phone, Save is cut off" in held
    assert "No picture was taken." in describe(Seen([], [], ["The build failed"]), request, [])


def test_the_desktop_session_takes_each_picture_at_its_time() -> None:
    script = _linux_script([(1.0, Path("/out/1.png")), (4.0, Path("/out/2.png"))])
    lines = script.splitlines()
    assert lines.index("sleep 1") < lines.index('import -window root "/out/1.png"')
    assert lines.index("sleep 3") < lines.index('import -window root "/out/2.png"')
    assert 'kill "$app" 2>/dev/null' in lines
