import os
import sys
from dataclasses import replace
from pathlib import Path
from typing import Any

import httpx
import pytest

from openware_agent_miner import cli
from openware_agent_miner.client import SimClient, SimError
from openware_agent_miner.config import (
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


def test_the_saved_config_is_private_and_never_half_written(tmp_path: Path) -> None:
    path = tmp_path / "home" / "config.yaml"
    config = Config("https://sim.example", "pc", tmp_path / "repo", token="secret")
    save_config(config, path)
    save_config(replace(config, parallel=2), path)
    assert load_config(path).parallel == 2
    assert [p.name for p in path.parent.iterdir()] == ["config.yaml"], "no working copy is left"
    if sys.platform != "win32":
        assert path.stat().st_mode & 0o777 == 0o600


def test_a_round_file_that_cannot_be_read_is_an_error_not_a_guess(tmp_path: Path) -> None:
    assert cli._round_state(tmp_path) == {}
    (tmp_path / ".agent-miner").mkdir()
    for left in ("", '{"round": 4, "proj', "[]"):
        (tmp_path / ".agent-miner/round.json").write_text(left)
        with pytest.raises(ConfigError, match=r"round\.json cannot be read"):
            cli._round_state(tmp_path)
    (tmp_path / ".agent-miner/round.json").write_text('{"project": "audio-editor"}')
    assert cli._round_state(tmp_path) == {"project": "audio-editor"}


def test_an_answer_from_the_server_that_is_not_json_is_a_server_error() -> None:
    def page(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/me":
            return httpx.Response(200, json={"name": "pc"})
        return httpx.Response(200, text="<html>Bad gateway</html>")

    client = SimClient("http://sim.example", "token")
    client.http = httpx.Client(base_url=client.server, transport=httpx.MockTransport(page))
    assert client.me() == {"name": "pc"}
    with pytest.raises(SimError, match="did not answer with JSON"):
        client.current_round()


def test_one_request_can_wait_less_long_than_the_client_does() -> None:
    waits: list[float] = []

    def answer(request: httpx.Request) -> httpx.Response:
        waits.append(request.extensions["timeout"]["read"])
        return httpx.Response(200, json={"name": "pc"})

    client = SimClient("http://sim.example", "token")
    transport = httpx.MockTransport(answer)
    client.http = httpx.Client(base_url=client.server, transport=transport, timeout=60)
    client.me()
    client.me(timeout=5)
    client.base_results("a" * 40, timeout=5)
    client.current_round()
    assert waits == [60, 5, 5, 60]


def test_the_context_limit_is_a_whole_number_of_tokens(tmp_path: Path) -> None:
    path = tmp_path / "config.yaml"
    head = "server: http://s\nname: pc\nrepo: /r\n"
    path.write_text(head + "agent: {api: {max_context_tokens: 150000}}\n")
    assert load_config(path).agent.api.max_context_tokens == 150000
    for bad in ("0", "many", "true"):
        path.write_text(head + f"agent: {{api: {{max_context_tokens: {bad}}}}}\n")
        with pytest.raises(ConfigError, match="max_context_tokens"):
            load_config(path)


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
    monkeypatch.delenv("OPENWARE_DEVSIM_TOKEN", raising=False)
    with pytest.raises(ConfigError):
        config.secret()
    monkeypatch.setenv("OPENWARE_DEVSIM_TOKEN", "from-env")
    assert config.secret() == "from-env"


def test_secrets_from_the_clones_env_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("OPENWARE_DEVSIM_TOKEN", "ANTHROPIC_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    (tmp_path / ".env").write_text(
        "# miner\nOPENWARE_DEVSIM_TOKEN=from-file\nANTHROPIC_API_KEY='sk-file'\n"
    )
    assert Config("http://s", "pc", tmp_path).secret() == "from-file"
    assert env_value(tmp_path, "ANTHROPIC_API_KEY") == "sk-file"
    assert "ANTHROPIC_API_KEY" not in os.environ
    monkeypatch.setenv("OPENWARE_DEVSIM_TOKEN", "from-env")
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
    for name in ("OPENWARE_DEVSIM_TOKEN", "OPENWARE_DEVSIM_SERVER"):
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
    (tmp_path / ".env").write_text("OPENWARE_DEVSIM_TOKEN=t\n")
    with pytest.raises(ConfigError, match="OPENWARE_DEVSIM_SERVER"):
        cli.init(cli._parser().parse_args(command))
    (tmp_path / ".env").write_text(
        "OPENWARE_DEVSIM_TOKEN=t\r\nOPENWARE_DEVSIM_SERVER=https://sim.example\r\n"
    )
    assert cli.init(cli._parser().parse_args(command)) == 0
    (tmp_path / ".env").write_text("OPENWARE_DEVSIM_TOKEN=t\n")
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
            return {"name": "pc", "direct": True, "pushes": [push], "submissions": []}

        def current_round(self) -> dict[str, Any]:
            return {"projects": {"pdf-toolkit": {"closes_at": "2026-11-07T18:56:00+00:00"}}}

        def direct_merges(self) -> list[dict[str, Any]]:
            row = {"project": "pdf-toolkit", "pushed_at": "2026-11-07T18:10:00+00:00"}
            return [
                row | {"miner": "pc", "commit": "a" * 40, "status": "refused",
                       "staging_after": None, "reason": "The push does not build. TS2304"},
                row | {"miner": "pc", "commit": "b" * 40, "status": "merged",
                       "staging_after": "c" * 40, "reason": None},
                row | {"miner": "other", "commit": "d" * 40, "status": "merged",
                       "staging_after": "e" * 40, "reason": None},
            ]  # fmt: skip

    settings = tmp_path / "config.yaml"
    save_config(Config("https://sim.example", "pc", tmp_path), settings)
    monkeypatch.setattr(cli, "_client", lambda config: Client())
    assert cli.status(cli._parser().parse_args(["--config", str(settings), "status"])) == 0
    out = capsys.readouterr().out
    assert "checked and ranked when each project's round closes" in out
    assert "pdf-toolkit    5f388beed at 18:05 UTC, closes at 18:56 UTC" in out
    assert "No checked submissions yet" in out
    assert "Direct merges: allowed" in out and "ddddddddd" not in out
    assert "aaaaaaaaa at 18:10 UTC, refused: The push does not build. TS2304" in out
    assert "bbbbbbbbb at 18:10 UTC, merged as ccccccccc" in out


def test_the_direct_command_turns_direct_work_on_and_off(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    settings = tmp_path / "config.yaml"
    config = Config("https://sim.example", "pc", tmp_path, projects=("pdf-toolkit", "audio-editor"))
    save_config(config, settings)
    run = ["--config", str(settings), "direct"]
    assert cli.main([*run, "on", "--project", "audio-editor"]) == 0
    saved = load_config(settings).project_settings
    assert saved["audio-editor"].direct and "pdf-toolkit" not in saved
    assert "Direct merges are on for audio-editor" in capsys.readouterr().out
    assert cli.main([*run, "on"]) == 0
    assert all(load_config(settings).project_settings[p].direct for p in config.projects)
    assert cli.main([*run, "off"]) == 0
    assert load_config(settings).project_settings == {}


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
