"""The miner's settings, in ~/.openware-agent-miner/config.yaml or the file OPENWARE_AGENT_MINER_CONFIG names."""

import os
from dataclasses import asdict, dataclass, field, fields, replace
from pathlib import Path
from typing import Any, Literal

import yaml
from dotenv import dotenv_values

from openware_agent_miner.files import write_whole

HOME = Path.home() / ".openware-agent-miner"
CONFIG_ENV = "OPENWARE_AGENT_MINER_CONFIG"
DEFAULT_KEYS = {"anthropic": "ANTHROPIC_API_KEY", "openai": "OPENAI_API_KEY"}
ENV_FILE = ".env"
TOKEN_ENV = "OPENWARE_DEVSIM_TOKEN"  # noqa: S105 - the variable name, not a token
SERVER_ENV = "OPENWARE_DEVSIM_SERVER"
COORDINATOR_ENV = "OPENWARE_COORDINATOR_URL"
CHAIN_ENV = "OPENWARE_CHAIN_URL"
NETUID_ENV = "OPENWARE_NETUID"
REPOSITORY_ENV = "OPENWARE_REPOSITORY_URL"
WALLET_ENV = "OPENWARE_MINER_WALLET"
"""With _NAME, _HOTKEY and _PATH, the wallet, in the variables the `miner` command reads."""
LOCAL_ENV_FILE = "subnet/.env.local"
"""Where the `miner` command keeps the subnet's settings, which this miner reads as well."""
DEVSIM, SUBNET = "devsim", "subnet"
EARLIER_CLAUDE = ("claude", "-p", "--dangerously-skip-permissions")
CLAUDE = (*EARLIER_CLAUDE, "--output-format", "stream-json", "--verbose")
"""Claude Code reports each step as it happens, so the miner's page shows what it is doing."""
EFFORTS = ("low", "medium", "high", "xhigh", "max")
"""Effort levels Claude Code and the Anthropic API accept."""
AFTER_TASKS = ("stop", "choose")


class ConfigError(Exception):
    pass


def env_value(repo: Path, name: str) -> str:
    """`name` from the environment, else from the `.env` file in the clone's root, else from
    subnet/.env.local. The files are read, not loaded into the environment, so a CLI agent such as
    Claude Code never sees an API key in them."""
    found = os.environ.get(name) or dotenv_values(repo / ENV_FILE).get(name)
    return found or dotenv_values(repo / LOCAL_ENV_FILE).get(name) or ""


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
    max_context_tokens: int | None = None
    """Above this many tokens the conversation starts afresh from the task, with the work so far
    in the tree; None leaves it to the model's own limit."""

    @property
    def key_variable(self) -> str:
        return self.key_env or DEFAULT_KEYS[self.provider]


@dataclass(frozen=True, slots=True)
class CliSettings:
    command: tuple[str, ...] = CLAUDE
    """The prompt goes to standard input, unless an argument contains {prompt_file}."""
    model: str | None = None
    """Claude Code's --model; None leaves Claude Code's own choice."""
    effort: str | None = None
    """Claude Code's --effort; None leaves Claude Code's own choice."""


@dataclass(frozen=True, slots=True)
class AgentSettings:
    mode: Literal["api", "cli"] = "cli"
    time_budget_minutes: float | None = None
    """Caps the agent's work in a round; by default it works until shortly before the round closes."""
    api: ApiSettings = field(default_factory=ApiSettings)
    cli: CliSettings = field(default_factory=CliSettings)


@dataclass(frozen=True, slots=True)
class TaskSettings:
    """Overrides for one task, a spec feature or bug; None keeps the project's setting."""

    model: str | None = None
    effort: str | None = None
    time_limit_minutes: float | None = None
    """Agent time for the task; when it runs out, the work is checked and the next task starts."""
    max_fix_rounds: int | None = None


@dataclass(frozen=True, slots=True)
class ProjectSettings:
    """How the miner works on one project; None keeps the miner's setting."""

    tasks: tuple[str, ...] = ()
    """Spec features and bugs to work on, in order. Empty lets the agent choose."""
    after_tasks: str = "stop"
    """When the picked tasks are done: stop the project for the round, or let the agent choose."""
    model: str | None = None
    effort: str | None = None
    time_limit_minutes: float | None = None
    """Agent time for the project in one round; None uses agent.time_budget_minutes."""
    max_fix_rounds: int | None = None
    direct: bool = False
    """Work without rounds: every agent run is pushed to the miner's direct ref, which the sim
    merges into staging at once. The owner has to allow the miner direct merges."""
    task_settings: dict[str, TaskSettings] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class Config:
    server: str
    name: str
    repo: Path
    network: str = DEVSIM
    """`subnet` for the public subnet, where `server` is the coordinator; `devsim` for a sim."""
    chain: str = ""
    netuid: int = 0
    repository: str = ""
    """The public repository's address, on the subnet."""
    wallet_name: str = ""
    wallet_hotkey: str = "default"
    wallet_path: str = ""
    """The wallets' folder; empty for ~/.bittensor/wallets."""
    token: str = ""
    token_env: str = TOKEN_ENV
    projects: tuple[str, ...] = ("pdf-toolkit",)
    parallel: int = 1
    """How many projects the miner works on at once. Above 1, each works in its own copy of the
    clone under cache/copies."""
    serve_ports: tuple[int, int] = (4173, 4174)
    jobs: int = 3
    push_margin_seconds: int = 120
    max_fix_rounds: int = 3
    cache: Path = HOME / "cache"
    interface_host: str = "127.0.0.1"
    interface_port: int = 8190
    """The miner's page while it mines; 0 turns it off."""
    agent: AgentSettings = field(default_factory=AgentSettings)
    project_settings: dict[str, ProjectSettings] = field(default_factory=dict)

    @property
    def git_url(self) -> str:
        return f"{self.server.rstrip('/')}/git/repo.git"

    def agent_log(self, project: str) -> Path:
        return self.cache / "logs" / f"agent-{project}.log"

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
    keyed = {"project_settings": ProjectSettings, "task_settings": TaskSettings}
    values: dict[str, Any] = {}
    for name, value in data.items():
        if name in nested:
            values[name] = _build(nested[name], value, f"{where}.{name}")
        elif name in keyed:
            if not isinstance(value, dict):
                raise ConfigError(f"{where}.{name} must be a mapping")
            values[name] = {
                str(key): _build(keyed[name], entry or {}, f"{where}.{name}.{key}")
                for key, entry in value.items()
            }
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


def _whole(value: object, low: int) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= low


def check_overrides(where: str, settings: ProjectSettings | TaskSettings) -> None:
    """Raises ConfigError when a project's or task's setting has the wrong kind of value."""
    if settings.model is not None and (not isinstance(settings.model, str) or not settings.model):
        raise ConfigError(f"{where}: model must be a model name")
    if settings.effort is not None and settings.effort not in EFFORTS:
        raise ConfigError(f"{where}: effort must be one of {', '.join(EFFORTS)}")
    limit = settings.time_limit_minutes
    if limit is not None and (
        isinstance(limit, bool) or not isinstance(limit, int | float) or limit <= 0
    ):
        raise ConfigError(f"{where}: time_limit_minutes must be a number of minutes above 0")
    if settings.max_fix_rounds is not None and not _whole(settings.max_fix_rounds, 0):
        raise ConfigError(f"{where}: max_fix_rounds must be a whole number, 0 or more")
    if isinstance(settings, ProjectSettings):
        if settings.after_tasks not in AFTER_TASKS:
            raise ConfigError(f"{where}: after_tasks must be stop or choose")
        if not isinstance(settings.direct, bool):
            raise ConfigError(f"{where}: direct must be true or false")
        if not all(isinstance(task, str) and task for task in settings.tasks):
            raise ConfigError(f"{where}: tasks must be feature or bug ids")
        for task, overrides in settings.task_settings.items():
            check_overrides(f"{where}, task {task}", overrides)


def _check(config: Config) -> Config:
    agent = config.agent
    if agent.mode not in ("api", "cli") or agent.api.provider not in DEFAULT_KEYS:
        raise ConfigError(
            "agent.mode must be api or cli, and agent.api.provider anthropic or openai"
        )
    numbers = [*config.serve_ports, config.jobs, config.push_margin_seconds, config.max_fix_rounds]
    if len(config.serve_ports) != 2 or not all(isinstance(n, int) for n in numbers):
        raise ConfigError("serve_ports needs two port numbers; jobs and the margins are integers")
    parallel = config.parallel
    if isinstance(parallel, bool) or not isinstance(parallel, int) or parallel < 1:
        raise ConfigError("parallel must be a whole number of projects, 1 or more")
    port = config.interface_port
    if isinstance(port, bool) or not isinstance(port, int) or not 0 <= port <= 65535:
        raise ConfigError("interface_port must be a port number, or 0 for no page")
    for name, settings in config.project_settings.items():
        check_overrides(f"project_settings.{name}", settings)
    cli = agent.cli
    for where, effort in (("agent.cli", cli.effort), ("agent.api", agent.api.effort)):
        if effort is not None and effort not in EFFORTS:
            raise ConfigError(f"{where}.effort must be one of {', '.join(EFFORTS)}")
    limit = agent.api.max_context_tokens
    if limit is not None and not _whole(limit, 1):
        raise ConfigError("agent.api.max_context_tokens must be a whole number of tokens, or null")
    if cli.command == EARLIER_CLAUDE:
        config = replace(config, agent=replace(agent, cli=replace(cli, command=CLAUDE)))
    if config.network not in (DEVSIM, SUBNET):
        raise ConfigError("network must be devsim or subnet")
    if config.network == SUBNET and (not config.chain or not _whole(config.netuid, 0)):
        raise ConfigError("chain and netuid must name the subnet")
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


def _set_only(values: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in values.items() if value is not None}


def save_config(config: Config, path: Path) -> None:
    """Writes every setting, but leaves out project and task settings that are not set."""
    data = _plain(asdict(config))
    for name, project in data["project_settings"].items():
        tasks = {t: _set_only(v) for t, v in project["task_settings"].items() if _set_only(v)}
        data["project_settings"][name] = _set_only(project) | {"task_settings": tasks}
    # Never readable by others, from the moment it exists: it holds the token after init --token.
    write_whole(path, yaml.safe_dump(data, sort_keys=False))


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
