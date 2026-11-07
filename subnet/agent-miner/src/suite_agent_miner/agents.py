"""The agent the config asks for: API mode with a provider and repo tools, or a CLI agent."""

import os
from collections.abc import Callable
from pathlib import Path

import anthropic

from suite_agent_miner.checking import run_files
from suite_agent_miner.cli_agent import CliAgent
from suite_agent_miner.config import (
    CONFIG_ENV,
    ENV_FILE,
    ApiSettings,
    Config,
    ConfigError,
    env_value,
)
from suite_agent_miner.loop import ApiAgent
from suite_agent_miner.providers.anthropic import AnthropicProvider
from suite_agent_miner.providers.openai import OpenAIProvider
from suite_agent_miner.tools import RepoTools
from suite_agent_miner.turns import Provider, ToolSpec
from suite_agent_miner.workflow import Agent, AgentFactory
from suite_harness.model.client import ChatClient

SYSTEM = (
    "You are a careful senior engineer working as a coding agent. Use the tools to read and change "
    "the repository, keep every change small and clean, and call finish when the work is done."
)
API_CHECK = "call the run_checks tool"
CLI_CHECK = (
    "run `uv run --directory subnet --package suite-agent-miner agent-miner check` from the "
    "repository root"
)
API_FILES = "call the run_tests tool with their repository paths"
CLI_FILES = (
    "run `uv run --directory subnet --package suite-agent-miner agent-miner check --files "
    "<paths>` from the repository root"
)
# Claude Code stops a shell command after 2 minutes unless told otherwise; the check takes longer.
CLI_ENV = {"BASH_DEFAULT_TIMEOUT_MS": "1800000", "BASH_MAX_TIMEOUT_MS": "3600000"}


def provider(settings: ApiSettings, specs: list[ToolSpec], repo: Path) -> Provider:
    key = env_value(repo, settings.key_variable)
    if settings.provider == "openai":
        headers = {"Authorization": f"Bearer {key}"} if key else {}
        url = settings.base_url or "https://api.openai.com/v1"
        return OpenAIProvider(
            ChatClient(url, settings.model, timeout=900, headers=headers), SYSTEM, specs
        )
    if not key and not os.environ.get("ANTHROPIC_AUTH_TOKEN"):
        raise ConfigError(f"Put {settings.key_variable}=<key> in {repo / ENV_FILE}")
    client = anthropic.Anthropic(api_key=key or None, base_url=settings.base_url, timeout=900)
    return AnthropicProvider(
        client, settings.model, SYSTEM, specs, effort=settings.effort,
        fallbacks=settings.fallbacks, key_variable=settings.key_variable,
    )  # fmt: skip


def check_hint(config: Config) -> str:
    return API_CHECK if config.agent.mode == "api" else CLI_CHECK


def files_hint(config: Config) -> str:
    return API_FILES if config.agent.mode == "api" else CLI_FILES


def agent_factory(config: Config, config_path: Path, *, echo: bool = True) -> AgentFactory:
    logs = config.cache / "logs"

    def make(tool_dir: str, run_checks: Callable[[], str]) -> Agent:
        if config.agent.mode == "cli":
            env = CLI_ENV | dict(os.environ) | {CONFIG_ENV: str(config_path)}
            return CliAgent(
                config.agent.cli.command, config.repo, logs / "agent.log", env, echo=echo
            )
        tools = RepoTools(
            config.repo, tool_dir, run_checks, logs / "commands.log",
            tests=lambda files: run_files(config, tool_dir, files),
        )  # fmt: skip
        return ApiAgent(
            provider(config.agent.api, tools.specs(), config.repo),
            tools,
            config.agent.api.max_steps,
        )

    return make
