from pathlib import Path

import sqlalchemy as sa
from alembic import command

from openware_coordinator.db import alembic_config


def test_met_criteria_keep_their_rows_and_take_the_same_id_in_two_projects(tmp_path: Path) -> None:
    url = f"sqlite:///{tmp_path / 'coordinator.db'}"
    config = alembic_config(url)
    command.upgrade(config, "0006")
    engine = sa.create_engine(url)
    add = "INSERT INTO met_criteria VALUES ('{}', '{}', {}, {})"

    def rows(table: str = "met_criteria") -> list[tuple[object, ...]]:
        with engine.connect() as connection:
            found = connection.execute(sa.text(f"SELECT * FROM {table} ORDER BY 1, 2"))
            return [tuple(row) for row in found]

    with engine.begin() as connection:
        connection.execute(sa.text(add.format("audio.open.wav", "native", "NULL", 7)))
        connection.execute(sa.text(add.format("press.open.docx", "press", "'9-press-x'", 9)))
        connection.execute(sa.text("INSERT INTO fixed_bugs VALUES ('press.bug', 'press', NULL, 9)"))
    kept = rows()

    command.upgrade(config, "0007")
    assert rows() == kept and rows("fixed_bugs") == [("press.bug", "press", None, 9)]
    with engine.begin() as connection:
        connection.execute(sa.text(add.format("audio.open.wav", "browser", "NULL", 8)))
    assert len(rows()) == 3

    command.downgrade(config, "0006")
    assert rows() == [("audio.open.wav", "browser", None, 8), kept[1]]
    command.upgrade(config, "head")
    assert len(rows()) == 2
