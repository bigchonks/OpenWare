"""The agent the config asks for: API mode with a provider and repo tools, or a CLI agent."""

import os
from dataclasses import replace
from pathlib import Path

import anthropic

from openware_agent_miner.checking import run_files
from openware_agent_miner.cli_agent import CliAgent
from openware_agent_miner.config import (
    CONFIG_ENV,
    DEFAULT_KEYS,
    ENV_FILE,
    TOKEN_ENV,
    ApiSettings,
    Config,
    ConfigError,
    env_value,
)
from openware_agent_miner.loop import ApiAgent
from openware_agent_miner.providers.anthropic import AnthropicProvider
from openware_agent_miner.providers.openai import OpenAIProvider
from openware_agent_miner.tools import RepoTools
from openware_agent_miner.turns import Provider, ToolSpec
from openware_agent_miner.workflow import Agent, AgentFactory, AgentJob
from openware_harness.model.client import ChatClient

SYSTEM = (
    "You are a careful senior engineer working as a coding agent. Use the tools to read and change "
    "the repository, keep every change small and clean, and call finish when the work is done."
)
API_CHECK = "call the run_checks tool"
API_FILES = "call the run_tests tool with their repository paths"
# Claude Code stops a shell command after 2 minutes unless told otherwise; the check takes longer.
CLI_ENV = {"BASH_DEFAULT_TIMEOUT_MS": "1800000", "BASH_MAX_TIMEOUT_MS": "3600000"}


def provider(
    settings: ApiSettings, specs: list[ToolSpec], repo: Path, check_seconds: float = 0.0
) -> Provider:
    """`check_seconds` is how long a check keeps the model waiting, which decides how long
    Anthropic's prompt cache is asked to last."""
    key = env_value(repo, settings.key_variable)
    if settings.provider == "openai":
        headers = {"Authorization": f"Bearer {key}"} if key else {}
        url = settings.base_url or "https://api.openai.com/v1"
        return OpenAIProvider(
            # The agent tries again itself, with longer waits that a stop from the page ends.
            ChatClient(url, settings.model, timeout=900, headers=headers, retries=0),
            SYSTEM,
            specs,
        )
    if not key and not os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        raise ConfigError(f"Put {settings.key_variable}=<key> in {repo / ENV_FILE}")
    client = anthropic.Anthropic(api_key=key or None, base_url=settings.base_url, timeout=900)
    return AnthropicProvider(
        client, settings.model, SYSTEM, specs, effort=settings.effort,
        fallbacks=settings.fallbacks, key_variable=settings.key_variable,
        check_seconds=check_seconds,
    )  # fmt: skip


def secret_names(config: Config) -> frozenset[str]:
    """The environment variables that hold the miner's token and model keys, which the commands
    an API agent runs have no use for."""
    api = config.agent.api
    names = {TOKEN_ENV, config.token_env, api.key_variable, *DEFAULT_KEYS.values()}
    return frozenset({*names, "ANTHROPIC_AUTH_TOKEN"})


def _command(config: Config, extra: str = "") -> str:
    """The miner's own command, run from the clone's subnet/ folder but in the directory the agent
    is in, so an agent in a project's copy checks that copy."""
    subnet = (config.repo / "subnet").as_posix()
    return (
        f'run `uv run --project "{subnet}" --package openware-agent-miner agent-miner check{extra}` '
        "from the repository root"
    )


def check_hint(config: Config) -> str:
    return API_CHECK if config.agent.mode == "api" else _command(config)


def files_hint(config: Config) -> str:
    return API_FILES if config.agent.mode == "api" else _command(config, " --files <paths>")


def look_hint(config: Config) -> str:
    """How the agent looks at what it built: the miner's look command, for an agent that can open
    the pictures it saves. An API agent has no way to see them, so it is told of none."""
    if config.agent.mode == "api":
        return ""
    return _command(config).replace("agent-miner check", "agent-miner look")


def is_claude(command: tuple[str, ...]) -> bool:
    return bool(command) and Path(command[0]).stem.lower() == "claude"


def with_choices(
    command: tuple[str, ...], model: str | None, effort: str | None
) -> tuple[str, ...]:
    """Claude Code's command with --model and --effort set, in place of any it already has. Other
    commands are left as they are."""
    if not is_claude(command):
        return command
    parts = list(command)
    for flag, value in (("--model", model), ("--effort", effort)):
        if value is None:
            continue
        while flag in parts[:-1]:
            at = parts.index(flag)
            del parts[at : at + 2]
        parts = [part for part in parts if not part.startswith(f"{flag}=")] + [flag, value]
    return tuple(parts)


def choices_apply(config: Config) -> tuple[bool, bool]:
    """Whether a model and an effort level chosen on the page reach the agent: Claude Code takes
    both, the Anthropic API both, an OpenAI-compatible endpoint only the model."""
    if config.agent.mode == "cli":
        claude = is_claude(config.agent.cli.command)
        return claude, claude
    return True, config.agent.api.provider == "anthropic"


def defaults(config: Config) -> tuple[str | None, str | None]:
    """The model and effort an agent gets when neither its project nor its task sets one."""
    if config.agent.mode == "cli":
        return config.agent.cli.model, config.agent.cli.effort
    return config.agent.api.model, config.agent.api.effort


def agent_factory(config: Config, config_path: Path, *, echo: bool = True) -> AgentFactory:
    logs = config.cache / "logs"

    def make(job: AgentJob) -> Agent:
        log = config.agent_log(job.project)
        if config.agent.mode == "cli":
            env = CLI_ENV | dict(os.environ) | {CONFIG_ENV: str(config_path)}
            command = with_choices(config.agent.cli.command, job.model, job.effort)
            return CliAgent(
                command, job.tree.path, log, env,
                echo=echo, label=job.project, retry=is_claude(command),
            )  # fmt: skip
        tools = RepoTools(
            job.tree.path, job.tool_dir, job.run_checks, logs / f"commands-{job.project}.log",
            tests=lambda files: run_files(config, job.tree, job.tool_dir, files),
            hidden=secret_names(config),
        )  # fmt: skip
        api = config.agent.api
        settings = replace(api, model=job.model or api.model, effort=job.effort or api.effort)
        return ApiAgent(
            provider(settings, tools.specs(), config.repo, job.check_seconds),
            tools,
            api.max_steps,
            transcript=log,
            max_context_tokens=api.max_context_tokens,
        )

    return make
