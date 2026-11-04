import os
from pathlib import Path

LOCAL_ENV = Path(__file__).resolve().parents[3] / ".env.local"


def parse_env(text: str) -> dict[str, str]:
    """KEY=VALUE lines. Blank lines and # comments are skipped; matching outer quotes are removed."""
    values: dict[str, str] = {}
    for raw in text.splitlines():
        line = raw.strip().removeprefix("export ").strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = (part.strip() for part in line.split("=", 1))
        if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
            value = value[1:-1]
        values[key] = value
    return values


def load_local_env(path: Path = LOCAL_ENV) -> None:
    """Reads subnet/.env.local into the environment. Variables already set in the shell win."""
    if not path.is_file():
        return
    for key, value in parse_env(path.read_text(encoding="utf-8")).items():
        os.environ.setdefault(key, value)
