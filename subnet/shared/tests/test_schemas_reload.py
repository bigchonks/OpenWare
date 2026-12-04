import json
import os
from pathlib import Path

from openware_shared.schemas import problems


def test_a_schema_that_changes_in_the_same_folder_is_read_again(tmp_path: Path) -> None:
    schema = tmp_path / "thing.schema.json"

    def write(allowed: list[str], stamp: int) -> None:
        properties = {name: {"type": "string"} for name in allowed}
        schema.write_text(
            json.dumps(
                {
                    "$schema": "https://json-schema.org/draft/2020-12/schema",
                    "type": "object",
                    "additionalProperties": False,
                    "properties": properties,
                }
            )
        )
        os.utime(schema, ns=(stamp, stamp))

    write(["open"], 1_000_000_000)
    assert problems(tmp_path, "thing.schema.json", {"focus": "x"})
    write(["open", "focus"], 2_000_000_000)
    assert problems(tmp_path, "thing.schema.json", {"focus": "x"}) == []
