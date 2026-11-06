from pathlib import Path

import pytest

from suite_shared.chain_settings import load_hyperparameters
from suite_shared.errors import HarnessError
from suite_shared.incentives import WEIGHTS_VERSION
from suite_shared.repo import find_root

ROOT = find_root(Path(__file__))


def test_the_owner_settings_hold_plan_section_3_and_the_scoring_code_version() -> None:
    wanted = load_hyperparameters(ROOT)
    assert wanted["tempo"] == 360 and wanted["immunity_period"] == 28_800
    assert wanted["commit_reveal_weights_enabled"] is True and wanted["commit_reveal_period"] == 1
    assert wanted["weights_version"] == WEIGHTS_VERSION


def test_an_unknown_hyperparameter_is_refused(tmp_path: Path) -> None:
    settings = (ROOT / "product/chain.yaml").read_text() + "  kappa: 32767\n"
    (tmp_path / "chain.yaml").write_text(settings)
    with pytest.raises(HarnessError, match="kappa"):
        load_hyperparameters(ROOT, tmp_path / "chain.yaml")
