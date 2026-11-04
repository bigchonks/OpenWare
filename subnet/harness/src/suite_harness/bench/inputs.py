import hashlib
from pathlib import Path


def choose_inputs(directory: Path, seed: str, count: int) -> list[Path]:
    """A deterministic pick from the input set: every validator with the same seed picks the same files."""
    files = sorted(p for p in directory.iterdir() if p.is_file()) if directory.is_dir() else []
    ranked = sorted(files, key=lambda p: hashlib.sha256(f"{seed}:{p.name}".encode()).hexdigest())
    return ranked[:count]
