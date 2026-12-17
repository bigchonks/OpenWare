"""The AI security review in the owner's checks: the model the owner sets on the owner page, and
the review of a change with it. Validation never uses it: only the winner check."""

import json
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any, Literal

import httpx

from openware_devsim.settings import Settings
from openware_harness.git import GitError, run_git
from openware_harness.model import store
from openware_harness.model.config import ModelConfig
from openware_harness.model.connect import direct_client
from openware_harness.review import RUBRIC, Review
from openware_harness.review import review_change as reviewed
from openware_shared.errors import ErrorCode, HarnessError

NO_MODEL = "Not reviewed: no AI model is set."
NOT_REACHED = "Not reviewed: the security review runs once the rest of the winner check passed."


def model_file(settings: Settings) -> Path:
    """In the data folder, which the sandbox user cannot reach: the file holds the API key."""
    return settings.data / store.FILE


def load_model(settings: Settings) -> ModelConfig:
    """The model the owner set, or none. Raises HarnessError when its file cannot be read."""
    path = model_file(settings)
    try:
        return store.load(path)
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise HarnessError(
            ErrorCode.VALIDATOR_CONFIG, f"The AI model's file {path} cannot be read: {error}"
        ) from error


def save_model(settings: Settings, form: Mapping[str, str]) -> None:
    """Saves the model the owner's form asks for, once it has answered one short request. Raises
    ValueError with what to tell the owner."""
    style = form.get("api", "")
    if style not in ("openai", "anthropic"):
        raise ValueError("Choose the endpoint style")
    api: Literal["openai", "anthropic"] = "anthropic" if style == "anthropic" else "openai"
    text = form.get("settings", "").strip()
    try:
        extra = json.loads(text) if text else {}
    except ValueError:
        extra = None
    if not isinstance(extra, dict):
        raise ValueError('The request settings must be a JSON object, such as {"temperature": 0}')
    try:
        saved = load_model(settings)
    except HarnessError:
        saved = ModelConfig()
    url, model, key = form.get("url", ""), form.get("model", ""), form.get("api_key", "").strip()
    config = store.updated(saved, api, url, model, key, extra)
    try:
        store.check(config)
    except (HarnessError, ValueError, httpx.InvalidURL) as error:
        reason = error.message if isinstance(error, HarnessError) else str(error)
        raise ValueError(f"The model did not answer, so nothing was saved. {reason}") from error
    store.save(model_file(settings), config)


def review_change(
    model: ModelConfig, repo: Path, commit: str, diff: str, read: Callable[[str], str | None]
) -> Review:
    """The model's review of `diff` against the rubric of `commit`, with each changed file as
    `read` gives it after the change. Raises HarnessError when the review cannot run: the commit
    has no rubric, or the model cannot be reached or gives no valid reply even for a known clean
    change."""
    try:
        rubric = run_git(repo, "show", f"{commit}:{RUBRIC}")
    except GitError as error:
        raise HarnessError(ErrorCode.VALIDATOR_CONFIG, f"{commit[:9]} has no {RUBRIC}") from error
    try:
        return reviewed(direct_client(model), diff, rubric, read)
    except ValueError as error:
        raise HarnessError(ErrorCode.VALIDATOR_MODEL, str(error)) from error


def record(model: ModelConfig, review: Review) -> dict[str, Any]:
    """A review as the reports keep it: failed when a finding is high or critical."""
    status = "failed" if review.blocking else "passed"
    return {"status": status, "model": model.label, **review.to_dict()}
