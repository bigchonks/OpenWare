"""The results pages' colours, spacing and type: a copy of the tool SDK's theme tokens.

`openware-devsim theme` regenerates theme.json from packages/tool-sdk/src/theme.ts, and a unit
test keeps the copy equal to the SDK.
"""

import json
import subprocess
from functools import cache
from pathlib import Path

THEME_FILE = Path(__file__).with_name("theme.json")
SCRIPT = (
    "const m = await import(process.argv[1]);"
    "console.log(JSON.stringify({light: m.themeFor('light').tokens, dark: m.themeFor('dark').tokens}));"
)


def generate(root: Path) -> dict[str, dict[str, str]]:
    path = (root / "packages/tool-sdk/src/theme.ts").resolve()
    output = subprocess.run(
        ["node", "--input-type=module", "-e", SCRIPT, path.as_uri()],
        capture_output=True, text=True, check=True,
    ).stdout  # fmt: skip
    tokens: dict[str, dict[str, str]] = json.loads(output)
    return tokens


def write(root: Path) -> Path:
    THEME_FILE.write_text(json.dumps(generate(root), indent="\t", sort_keys=True) + "\n")
    return THEME_FILE


@cache
def css() -> str:
    """Light tokens on :root, dark ones when the system prefers dark."""
    tokens: dict[str, dict[str, str]] = json.loads(THEME_FILE.read_text())

    def block(mode: str) -> str:
        return "".join(
            f"--openware-{name}:{value};" for name, value in sorted(tokens[mode].items())
        )

    return (
        f":root{{color-scheme:light;{block('light')}}}"
        f"@media (prefers-color-scheme: dark){{:root{{color-scheme:dark;{block('dark')}}}}}"
    )
