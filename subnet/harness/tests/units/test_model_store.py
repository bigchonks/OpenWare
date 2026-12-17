import stat
from pathlib import Path

import pytest

from openware_harness.model import store
from openware_harness.model.config import ModelConfig

KEY = "sk-test-0123456789abcdef"


def test_a_saved_model_is_read_back_and_only_its_owner_can_read_the_file(tmp_path: Path) -> None:
    where = tmp_path / "work" / store.FILE
    assert not store.load(where).configured
    config = ModelConfig(api="anthropic", name="claude-test", api_key=KEY, settings={"a": 1})
    store.save(where, config)
    assert store.load(where) == config
    mode = stat.S_IMODE(where.stat().st_mode)
    assert mode == 0o600
    shown = store.public(config)
    assert KEY not in str(shown) and shown["key_ending"] == "cdef" and shown["configured"]
    assert store.public(ModelConfig(api_key="short"))["key_ending"] == ""
    store.remove(where)
    assert not store.load(where).configured


def test_an_empty_key_keeps_the_saved_one_only_for_the_same_endpoint() -> None:
    saved = ModelConfig(api="openai", url="https://a.example/v1", name="m", api_key=KEY)
    kept = store.updated(saved, "openai", "https://a.example/v1/", "m2", "", {})
    assert (kept.api_key, kept.url, kept.name) == (KEY, "https://a.example/v1", "m2")
    for api, url in (("openai", "https://b.example/v1"), ("anthropic", "")):
        with pytest.raises(ValueError, match="enter its API key again"):
            store.updated(saved, api, url, "m", "", {})
    assert store.updated(saved, "anthropic", "", "c", "new", {}).api_key == "new"


def test_the_fields_are_checked_before_anything_is_sent() -> None:
    nothing = ModelConfig()
    with pytest.raises(ValueError, match="model name"):
        store.updated(nothing, "anthropic", "", " ", KEY, {})
    with pytest.raises(ValueError, match="before /chat/completions"):
        store.updated(nothing, "openai", "", "m", KEY, {})
    with pytest.raises(ValueError, match="must start with"):
        store.updated(nothing, "anthropic", "ftp://a.example", "m", KEY, {})
