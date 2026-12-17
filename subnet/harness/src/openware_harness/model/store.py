"""The AI model the owner sets on an owner page, kept in a file only the service's user can read.

The file is not in a database, so the API key is in no backup. A page gets the key's last
characters back, never the key.
"""

import json
import os
import tempfile
from pathlib import Path
from typing import Any, Literal

from openware_harness.model.config import ModelConfig
from openware_harness.model.connect import direct_client

FILE = "audit-model.json"
CHECK_PROMPT = "Reply with the word OK."
KEY_ENDING = 4
"""Characters of the key a page shows, and only for a key at least four times as long."""


def load(path: Path, fake: Path | None = None) -> ModelConfig:
    """The saved model; the scripted test model when `fake` names one; else none."""
    if fake is not None:
        return ModelConfig(fake=fake)
    if not path.is_file():
        return ModelConfig()
    data = json.loads(path.read_text())
    return ModelConfig(
        api=data["api"],
        url=data["url"],
        name=data["model"],
        api_key=data["api_key"],
        settings=data["settings"],
    )


def public(config: ModelConfig) -> dict[str, Any]:
    """The model as an owner page shows it, without the key."""
    key = config.api_key
    return {
        "configured": config.configured,
        "api": config.api,
        "url": config.url,
        "model": config.label,
        "settings": config.settings,
        "key_set": key != "",
        "key_ending": key[-KEY_ENDING:] if len(key) >= KEY_ENDING * 4 else "",
    }


def endpoint_problem(api: str, url: str) -> str | None:
    if url and not url.startswith(("https://", "http://")):
        return "The endpoint URL must start with https:// or http://"
    if api == "openai" and not url:
        return "An OpenAI-compatible endpoint needs its URL, the part before /chat/completions"
    return None


def updated(
    saved: ModelConfig,
    api: Literal["openai", "anthropic"],
    url: str,
    model: str,
    api_key: str,
    settings: dict[str, Any],
) -> ModelConfig:
    """The model the owner asks for. An empty key keeps the saved one, unless the endpoint
    changed: a saved key is never sent anywhere but where it was entered for."""
    url, model = url.strip().rstrip("/"), model.strip()
    if not model:
        raise ValueError("Enter the model name")
    problem = endpoint_problem(api, url)
    if problem is not None:
        raise ValueError(problem)
    if not api_key:
        moved = saved.fake is None and saved.api_key and (saved.api, saved.url) != (api, url)
        if moved:
            raise ValueError("The endpoint changed: enter its API key again")
        api_key = saved.api_key
    return ModelConfig(api=api, url=url, name=model, api_key=api_key, settings=settings)


def check(config: ModelConfig) -> None:
    """Sends the model one short request with the saved settings. Raises HarnessError when it
    does not answer."""
    direct_client(config, quick=True).complete([{"role": "user", "content": CHECK_PROMPT}])


def save(path: Path, config: ModelConfig) -> None:
    """Replaces the file whole, readable by its owner only from its first byte."""
    path.parent.mkdir(parents=True, exist_ok=True)
    data = {
        "api": config.api,
        "url": config.url,
        "model": config.name,
        "api_key": config.api_key,
        "settings": config.settings,
    }
    handle, temporary = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    try:
        with os.fdopen(handle, "w") as file:
            json.dump(data, file)
        Path(temporary).replace(path)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise


def remove(path: Path) -> None:
    path.unlink(missing_ok=True)
