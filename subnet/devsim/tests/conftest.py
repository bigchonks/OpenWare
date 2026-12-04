from pathlib import Path

import pytest

from devsim.tests.sim_fixture import sim_settings
from openware_devsim.settings import Settings


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return sim_settings(tmp_path)
