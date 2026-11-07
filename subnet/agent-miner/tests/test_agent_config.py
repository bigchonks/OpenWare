import os
from pathlib import Path

import pytest

from suite_agent_miner.config import (
    Config,
    ConfigError,
    env_value,
    load_config,
    save_config,
    with_agent,
)


def test_round_trip_and_defaults(tmp_path: Path) -> None:
    path = tmp_path / "config.yaml"
    config = with_agent(
        Config("https://sim.example/", "pc", tmp_path / "repo", token="t"), "anthropic"
    )
    save_config(config, path)
    loaded = load_config(path)
    assert loaded == config
    assert loaded.git_url == "https://sim.example/git/repo.git"
    assert loaded.agent.mode == "api" and loaded.agent.api.key_variable == "ANTHROPIC_API_KEY"


def test_edited_settings_are_checked(tmp_path: Path) -> None:
    path = tmp_path / "config.yaml"
    path.write_text(
        "server: http://s\nname: pc\nrepo: /r\nagent: {mode: cli, cli: {command: [my-agent, '{prompt_file}']}}\n"
    )
    assert load_config(path).agent.cli.command == ("my-agent", "{prompt_file}")
    path.write_text("server: http://s\nname: pc\nrepo: /r\nagent: {modes: api}\n")
    with pytest.raises(ConfigError, match=r"Unknown setting in .*agent: modes"):
        load_config(path)
    path.write_text("server: http://s\nname: pc\nrepo: /r\nserve_ports: [4173]\n")
    with pytest.raises(ConfigError, match="serve_ports"):
        load_config(path)


def test_token_from_the_environment(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    config = Config("http://s", "pc", tmp_path)
    monkeypatch.delenv("SUITE_DEVSIM_TOKEN", raising=False)
    with pytest.raises(ConfigError):
        config.secret()
    monkeypatch.setenv("SUITE_DEVSIM_TOKEN", "from-env")
    assert config.secret() == "from-env"


def test_secrets_from_the_clones_env_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("SUITE_DEVSIM_TOKEN", "ANTHROPIC_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    (tmp_path / ".env").write_text(
        "# miner\nSUITE_DEVSIM_TOKEN=from-file\nANTHROPIC_API_KEY='sk-file'\n"
    )
    assert Config("http://s", "pc", tmp_path).secret() == "from-file"
    assert env_value(tmp_path, "ANTHROPIC_API_KEY") == "sk-file"
    assert "ANTHROPIC_API_KEY" not in os.environ
    monkeypatch.setenv("SUITE_DEVSIM_TOKEN", "from-env")
    assert Config("http://s", "pc", tmp_path).secret() == "from-env"


def test_openai_needs_a_model(tmp_path: Path) -> None:
    config = Config("http://s", "pc", tmp_path)
    with pytest.raises(ConfigError, match="--model"):
        with_agent(config, "openai")
    api = with_agent(config, "openai", "qwen", "http://localhost:11434/v1").agent.api
    assert (api.provider, api.model, api.base_url, api.key_variable) == (
        "openai",
        "qwen",
        "http://localhost:11434/v1",
        "OPENAI_API_KEY",
    )
