# /// script
# dependencies = ["numpy", "soundfile"]
# ///
"""Writes the audio editor fixtures in product/fixtures/audio-editor/ and audio-editor-native/.

Run: uv run subnet/harness/scripts/generate_audio_fixtures.py
The files are the same in both folders; the native folder also holds test-input.wav, a copy of tone.wav
that the test session's Test Input device plays, and eg-amp.lv2, built separately.
"""

import struct
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[3] / "product/fixtures"
PROJECTS = ("audio-editor", "audio-editor-native")
RATE = 44100


def sine(freq: float, seconds: float, amplitude: float, rate: int = RATE) -> np.ndarray:
    n = np.arange(round(seconds * rate))
    return amplitude * np.sin(2 * np.pi * freq * n / rate)


def silence(seconds: float) -> np.ndarray:
    return np.zeros(round(seconds * RATE))


def pcm16(samples: np.ndarray) -> np.ndarray:
    return np.clip(np.round(samples * 32768), -32768, 32767).astype("<i2")


def signals() -> dict[str, np.ndarray]:
    tone = sine(440, 1.0, 0.5)
    noise = np.random.default_rng(20261110).normal(0, 0.01, 2 * RATE)
    noisy = noise.copy()
    noisy[RATE // 2 : RATE // 2 * 3] += sine(440, 1.0, 0.5)
    clicks = tone.copy()
    for t in (0.25, 0.5, 0.75):
        clicks[round(t * RATE)] = 1.0
    pulses = silence(2.5)
    for start in (0.5, 1.0, 1.5, 2.0):
        i = round(start * RATE)
        pulses[i : i + round(0.1 * RATE)] = sine(1000, 0.1, 0.5)
    return {
        "tone": tone,
        "tone3": sine(440, 3.0, 0.5),
        "stereo": np.stack([tone, np.zeros_like(tone)], axis=1),
        "gap": np.concatenate([sine(440, 0.5, 0.5), silence(2.0), sine(440, 0.5, 0.5)]),
        "ramp": np.linspace(-0.5, 0.5, RATE),
        "chord": sine(100, 1.0, 0.25) + sine(5000, 1.0, 0.25),
        "noisy": noisy,
        "voice": np.concatenate([silence(1.0), sine(1000, 1.0, 0.5), silence(1.0)]),
        "clipped": np.clip(sine(440, 1.0, 1.5), -32767 / 32768, 32767 / 32768),
        "clicks": clicks,
        "pulses": pulses,
    }


def midi_file() -> bytes:
    """Format 0, 480 ticks per quarter note at 120 bpm: middle C from 0 to 0.5 s."""
    events = (
        b"\x00\xff\x03\x06melody"
        + b"\x00\xff\x51\x03\x07\xa1\x20"
        + b"\x00\x90\x3c\x64"
        + b"\x83\x60\x80\x3c\x40"
        + b"\x00\xff\x2f\x00"
    )
    return (
        b"MThd"
        + struct.pack(">IHHH", 6, 0, 1, 480)
        + b"MTrk"
        + struct.pack(">I", len(events))
        + events
    )


def write(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    data = signals()
    for name, samples in data.items():
        sf.write(out / f"{name}.wav", pcm16(samples), RATE, subtype="PCM_16")
    tone = pcm16(data["tone"])
    sf.write(out / "tone.aiff", tone, RATE, format="AIFF", subtype="PCM_16")
    sf.write(out / "tone.flac", tone, RATE, format="FLAC", subtype="PCM_16")
    sf.write(out / "tone.ogg", data["tone"], RATE, format="OGG", subtype="VORBIS")
    sf.write(out / "tone.mp3", data["tone"], RATE, format="MP3", subtype="MPEG_LAYER_III")
    sf.write(out / "tone.opus", sine(440, 1.0, 0.5, 48000), 48000, format="OGG", subtype="OPUS")
    (out / "tone.raw").write_bytes(tone.tobytes())
    (out / "labels.txt").write_text("0.200000\t0.200000\tIntro\n0.500000\t0.800000\tVerse\n")
    (out / "samples.txt").write_text("0.5\n" * 441)
    (out / "melody.mid").write_bytes(midi_file())
    (out / "notes.txt").write_text("Plain text, not audio.\n")


if __name__ == "__main__":
    for project in PROJECTS:
        write(ROOT / project)
    # What the native test session's Test Input device plays in a loop.
    native = ROOT / "audio-editor-native"
    (native / "test-input.wav").write_bytes((native / "tone.wav").read_bytes())
