"""The subnet hyperparameters the owner sets: product/chain.yaml plus the scoring code's version."""

from pathlib import Path

from openware_shared.incentives import WEIGHTS_VERSION
from openware_shared.schemas import load_validated

Hyperparameters = dict[str, int | bool]


def load_hyperparameters(root: Path, override: Path | None = None) -> Hyperparameters:
    """Every hyperparameter the owner sets, including `weights_version` from the scoring code."""
    path = override or root / "product/chain.yaml"
    data = load_validated(path, root / "schemas", "chain.schema.json")
    return {**data["hyperparameters"], "weights_version": WEIGHTS_VERSION}
