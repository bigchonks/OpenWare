import json

from devsim.tests.sim_fixture import ROOT
from openware_devsim.theme import THEME_FILE, css, generate


def test_the_page_tokens_equal_the_sdk_theme() -> None:
    assert json.loads(THEME_FILE.read_text()) == generate(ROOT), (
        "Run `uv run openware-devsim theme` to regenerate theme.json"
    )


def test_the_css_switches_to_dark_tokens_when_the_system_prefers_dark() -> None:
    styles = css()
    assert styles.startswith(":root{color-scheme:light;")
    assert "@media (prefers-color-scheme: dark){:root{color-scheme:dark;" in styles
