import os
from pathlib import Path
from typing import Any

import pytest

from suite_agent_miner import cli
from suite_agent_miner.config import (
    CLAUDE,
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
    path.write_text("server: http://s\nname: pc\nrepo: /r\ninterface_port: 70000\n")
    with pytest.raises(ConfigError, match="interface_port"):
        load_config(path)
    for value in ("0", "true", "two"):
        path.write_text(f"server: http://s\nname: pc\nrepo: /r\nparallel: {value}\n")
        with pytest.raises(ConfigError, match="parallel"):
            load_config(path)
    path.write_text("server: http://s\nname: pc\nrepo: /r\nparallel: 2\n")
    assert load_config(path).parallel == 2


def test_the_earlier_claude_command_streams_its_steps(tmp_path: Path) -> None:
    path = tmp_path / "config.yaml"
    path.write_text(
        "server: http://s\nname: pc\nrepo: /r\n"
        "agent: {cli: {command: [claude, -p, --dangerously-skip-permissions]}}\n"
    )
    assert load_config(path).agent.cli.command == CLAUDE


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


def test_init_takes_the_server_from_the_env_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name in ("SUITE_DEVSIM_TOKEN", "SUITE_DEVSIM_SERVER"):
        monkeypatch.delenv(name, raising=False)
    servers: list[str] = []

    class Client:
        def __init__(self, server: str, token: str) -> None:
            servers.append(server)

        def me(self) -> dict[str, str]:
            return {"name": "pc"}

    monkeypatch.setattr(cli, "SimClient", Client)
    monkeypatch.setattr(cli.git_repo, "configure", lambda *args: None)
    monkeypatch.setattr(cli.git_repo, "remote", lambda *args: "")
    settings = tmp_path / "config.yaml"
    command = ["--config", str(settings), "init", "--repo", str(tmp_path), "--skip-install"]
    (tmp_path / ".env").write_text("SUITE_DEVSIM_TOKEN=t\n")
    with pytest.raises(ConfigError, match="SUITE_DEVSIM_SERVER"):
        cli.init(cli._parser().parse_args(command))
    (tmp_path / ".env").write_text(
        "SUITE_DEVSIM_TOKEN=t\r\nSUITE_DEVSIM_SERVER=https://sim.example\r\n"
    )
    assert cli.init(cli._parser().parse_args(command)) == 0
    (tmp_path / ".env").write_text("SUITE_DEVSIM_TOKEN=t\n")
    assert cli.init(cli._parser().parse_args(command)) == 0
    assert servers == ["https://sim.example", "https://sim.example"]
    assert load_config(settings).server == "https://sim.example"


def test_status_shows_this_rounds_push(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    class Client:
        def me(self) -> dict[str, Any]:
            push = {
                "project": "pdf-toolkit",
                "commit": "5f388beed0",
                "pushed_at": "2026-11-07T18:05:00+00:00",
            }
            return {"name": "pc", "pushes": [push], "submissions": []}

        def current_round(self) -> dict[str, Any]:
            return {"projects": {"pdf-toolkit": {"closes_at": "2026-11-07T18:56:00+00:00"}}}

    settings = tmp_path / "config.yaml"
    save_config(Config("https://sim.example", "pc", tmp_path), settings)
    monkeypatch.setattr(cli, "_client", lambda config: Client())
    assert cli.status(cli._parser().parse_args(["--config", str(settings), "status"])) == 0
    out = capsys.readouterr().out
    assert "checked and ranked when each project's round closes" in out
    assert "pdf-toolkit    5f388beed at 18:05 UTC, closes at 18:56 UTC" in out
    assert "No checked submissions yet" in out


def test_project_and_task_settings_are_checked_and_kept(tmp_path: Path) -> None:
    path = tmp_path / "config.yaml"
    head = "server: http://s\nname: pc\nrepo: /r\n"
    for bad, word in (
        ("project_settings: {pdf-toolkit: {effort: huge}}", "effort"),
        ("project_settings: {pdf-toolkit: {after_tasks: maybe}}", "after_tasks"),
        (
            "project_settings: {pdf-toolkit: {task_settings: {pdf.merge: {time_limit_minutes: 0}}}}",
            "time_limit",
        ),
        ("project_settings: {pdf-toolkit: {task_settings: {pdf.merge: {colour: red}}}}", "colour"),
        ("agent: {cli: {effort: huge}}", "effort"),
    ):
        path.write_text(head + bad + "\n")
        with pytest.raises(ConfigError, match=word):
            load_config(path)
    path.write_text(
        head + "project_settings:\n  pdf-toolkit:\n    tasks: [pdf.merge]\n"
        "    task_settings: {pdf.merge: {model: haiku}}\n"
    )
    settings = load_config(path).project_settings["pdf-toolkit"]
    assert settings.tasks == ("pdf.merge",) and settings.after_tasks == "stop"
    assert settings.task_settings["pdf.merge"].model == "haiku"
