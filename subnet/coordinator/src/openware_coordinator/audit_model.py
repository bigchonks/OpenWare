"""The AI model the owner sets on the owner page, in the coordinator's work folder
(docs/subnet.md#the-ai-model). The winner check's security review and the staging review use it."""

from pathlib import Path

from openware_coordinator.settings import Settings
from openware_harness.model import store
from openware_harness.model.config import ModelConfig


def model_file(settings: Settings) -> Path:
    return settings.work / store.FILE


def load(settings: Settings) -> ModelConfig:
    """The saved model; the scripted test model when OPENWARE_MODEL_FAKE is set; else none."""
    return store.load(model_file(settings), settings.model_fake)
