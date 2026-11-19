"""Realistic files for the miner's own trials: the kind of file a person opens, not a one-second
test tone. They are made on this machine, so the repository carries no large files, and no test of
the owner's reads them."""

import math
import wave
from array import array
from collections.abc import Callable
from pathlib import Path

SONG_SECONDS = 180
BAR_SECONDS = 2
VOICE_SECONDS = 60
CHORDS = (
    (220.0, 277.18, 329.63),
    (196.0, 246.94, 293.66),
    (174.61, 220.0, 261.63),
    (164.81, 207.65, 246.94),
)
"""The chord of each bar of the song, as the frequencies of its three notes in Hz."""
AUDIO_PROJECTS = ("audio-editor", "audio-editor-native")


def _bar(rate: int, chord: tuple[float, ...]) -> array[int]:
    """One bar of the song, left and right samples in turn: a chord struck on each beat and dying
    away, with a bass note to the left and a short noise on the off-beats to the right."""
    frames = rate * BAR_SECONDS
    beat = rate // 2
    out = array("h", bytes(4 * frames))
    seed = 12345
    for frame in range(frames):
        t = frame / rate
        since_beat = (frame % beat) / rate
        struck = math.exp(-4.0 * since_beat)
        tone = sum(math.sin(2 * math.pi * note * t) for note in chord) / len(chord)
        bass = math.sin(2 * math.pi * chord[0] / 2 * t) * math.exp(-2.0 * since_beat)
        seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
        off_beat = (frame + beat // 2) % beat
        hiss = (seed / 0x3FFFFFFF - 1.0) * math.exp(-60.0 * off_beat / rate)
        out[2 * frame] = int(32767 * (0.45 * tone * struck + 0.3 * bass))
        out[2 * frame + 1] = int(32767 * (0.45 * tone * struck + 0.2 * hiss))
    return out


def _song(path: Path, rate: int) -> None:
    """Three minutes of stereo music at `rate` Hz: the length and shape of a song a person opens."""
    bars = [_bar(rate, chord) for chord in CHORDS]
    with wave.open(str(path), "wb") as file:
        file.setnchannels(2)
        file.setsampwidth(2)
        file.setframerate(rate)
        for index in range(SONG_SECONDS // BAR_SECONDS):
            file.writeframes(bars[index % len(bars)].tobytes())


def _voice(path: Path, rate: int) -> None:
    """A minute of mono speech-like sound at `rate` Hz: phrases of a wavering tone with silence
    between them, as a recording of someone talking has."""
    phrase = array("h", bytes(2 * rate * 3))
    for frame in range(len(phrase)):
        t = frame / rate
        speaking = 0.0 if t > 2.2 else math.sin(math.pi * t / 2.2)
        pitch = 140 + 30 * math.sin(2 * math.pi * 3 * t)
        syllables = 0.6 + 0.4 * math.sin(2 * math.pi * 5 * t)
        phrase[frame] = int(32767 * 0.5 * speaking * syllables * math.sin(2 * math.pi * pitch * t))
    with wave.open(str(path), "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(rate)
        for _ in range(VOICE_SECONDS // 3):
            file.writeframes(phrase.tobytes())


def samples(cache: Path, project: str) -> list[Path]:
    """The project's realistic files, made the first time they are asked for. A project of a kind
    this module makes nothing for has none."""
    if project not in AUDIO_PROJECTS:
        return []
    folder = cache / "samples" / "audio"
    folder.mkdir(parents=True, exist_ok=True)
    wanted: dict[str, tuple[Callable[[Path, int], None], int]] = {
        "song-44100.wav": (_song, 44100),
        "song-48000.wav": (_song, 48000),
        "voice-22050-mono.wav": (_voice, 22050),
    }
    for name, (make, rate) in wanted.items():
        path = folder / name
        if not path.is_file():
            # Written under another name first, so a run that is stopped leaves no half file.
            partial = path.with_suffix(".partial")
            make(partial, rate)
            partial.replace(path)
    return [folder / name for name in wanted]
