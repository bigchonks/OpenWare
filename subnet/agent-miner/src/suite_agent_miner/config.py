"""The miner's settings, in ~/.suite-agent-miner/config.yaml or the file SUITE_AGENT_MINER_CONFIG names."""

import os
import sys
from dataclasses import asdict, dataclass, field, fields, replace
from pathlib import Path
from typing import Any, Literal

import yaml
from dotenv import dotenv_values

HOME = Path.home() / ".suite-agent-miner"
CONFIG_ENV = "SUITE_AGENT_MINER_CONFIG"
DEFAULT_KEYS = {"anthropic": "ANTHROPIC_API_KEY", "openai": "OPENAI_API_KEY"}
ENV_FILE = ".env"
TOKEN_ENV = "SUITE_DEVSIM_TOKEN"  # noqa: S105 - the variable name, not a token
SERVER_ENV = "SUITE_DEVSIM_SERVER"


class ConfigError(Exception):
    pass


def env_value(repo: Path, name: str) -> str:
    """`name` from the environment, else from the `.env` file in the clone's root. The file is read,
    not loaded into the environment, so a CLI agent such as Claude Code never sees an API key in it."""
    return os.environ.get(name) or dotenv_values(repo / ENV_FILE).get(name) or ""


@dataclass(frozen=True, slots=True)
class ApiSettings:
    provider: Literal["anthropic", "openai"] = "anthropic"
    model: str = "claude-opus-5-5"
    key_env: str = ""
    """The variable in the clone's `.env` file (or the environment) that holds the API key; by
    default ANTHROPIC_API_KEY or OPENAI_API_KEY."""
    base_url: str | None = None
    effort: str | None = "high"
    fallbacks: bool = True
    max_steps: int = 200

    @property
    def key_variable(self) -> str:
        return self.key_env or DEFAULT_KEYS[self.provider]


@dataclass(frozen=True, slots=True)
class CliSettings:
    command: tuple[str, ...] = ("claude", "-p", "--dangerously-skip-permissions")
    """The prompt goes to standard input, unless an argument contains {prompt_file}."""


@dataclass(frozen=True, slots=True)
class AgentSettings:
    mode: Literal["api", "cli"] = "cli"
    time_budget_minutes: float | None = None
    """Caps the agent's work in a round; by default it works until shortly before the round closes."""
    api: ApiSettings = field(default_factory=ApiSettings)
    cli: CliSettings = field(default_factory=CliSettings)


@dataclass(frozen=True, slots=True)
class Config:
    server: str
    name: str
    repo: Path
    token: str = ""
    token_env: str = TOKEN_ENV
    projects: tuple[str, ...] = ("pdf-toolkit",)
    serve_ports: tuple[int, int] = (4173, 4174)
    jobs: int = 3
    push_margin_seconds: int = 120
    max_fix_rounds: int = 3
    cache: Path = HOME / "cache"
    agent: AgentSettings = field(default_factory=AgentSettings)

    @property
    def git_url(self) -> str:
        return f"{self.server.rstrip('/')}/git/repo.git"

    def secret(self) -> str:
        token = self.token or env_value(self.repo, self.token_env)
        if not token:
            raise ConfigError(f"Put {self.token_env}=<token> in {self.repo / ENV_FILE}")
        return token


def default_path() -> Path:
    return Path(os.environ.get(CONFIG_ENV) or HOME / "config.yaml")


def _build(cls: Any, data: Any, where: str) -> Any:
    """A settings dataclass from a mapping, refusing unknown keys and wrong value types."""
    if not isinstance(data, dict):
        raise ConfigError(f"{where} must be a mapping")
    known = {f.name: f for f in fields(cls)}
    unknown = sorted(set(data) - set(known))
    if unknown:
        raise ConfigError(f"Unknown setting in {where}: {', '.join(unknown)}")
    nested = {"agent": AgentSettings, "api": ApiSettings, "cli": CliSettings}
    values: dict[str, Any] = {}
    for name, value in data.items():
        if name in nested:
            values[name] = _build(nested[name], value, f"{where}.{name}")
        elif name in ("repo", "cache"):
            values[name] = Path(str(value)).expanduser()
        elif isinstance(value, list):
            values[name] = tuple(value)
        else:
            values[name] = value
    try:
        return cls(**values)
    except TypeError as error:
        raise ConfigError(f"{where}: {error}") from error


def _check(config: Config) -> Config:
    agent = config.agent
    if agent.mode not in ("api", "cli") or agent.api.provider not in DEFAULT_KEYS:
        raise ConfigError(
            "agent.mode must be api or cli, and agent.api.provider anthropic or openai"
        )
    numbers = [*config.serve_ports, config.jobs, config.push_margin_seconds, config.max_fix_rounds]
    if len(config.serve_ports) != 2 or not all(isinstance(n, int) for n in numbers):
        raise ConfigError("serve_ports needs two port numbers; jobs and the margins are integers")
    if not config.projects or not agent.cli.command or not config.server:
        raise ConfigError("server, projects and agent.cli.command must not be empty")
    return config


def load_config(path: Path) -> Config:
    if not path.is_file():
        raise ConfigError(f"No config at {path}; run agent-miner init first")
    with path.open(encoding="utf-8") as handle:
        data = yaml.safe_load(handle)
    return _check(_build(Config, data, str(path)))


def _plain(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, tuple | list):
        return [_plain(v) for v in value]
    return value.as_posix() if isinstance(value, Path) else value


def save_config(config: Config, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump(_plain(asdict(config)), sort_keys=False), encoding="utf-8")
    if sys.platform != "win32":
        path.chmod(0o600)


def with_agent(
    config: Config, choice: str, model: str | None = None, base_url: str | None = None
) -> Config:
    """`cli`, `anthropic` or `openai`, as init's --agent sets it."""
    if choice == "cli":
        return replace(config, agent=replace(config.agent, mode="cli"))
    api = replace(config.agent.api, provider="openai" if choice == "openai" else "anthropic")
    if choice == "openai":
        api = replace(api, base_url=base_url or api.base_url or "https://api.openai.com/v1")
    elif base_url:
        api = replace(api, base_url=base_url)
    if model:
        api = replace(api, model=model)
    if choice == "openai" and api.model.startswith("claude"):
        raise ConfigError("Name the model with --model for an OpenAI-compatible endpoint")
    return replace(config, agent=replace(config.agent, mode="api", api=api))
