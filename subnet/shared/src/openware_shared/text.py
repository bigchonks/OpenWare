"""Text from miners and sandboxes, made safe to hash, sign and store.

Lone surrogates cannot be encoded as UTF-8, and Postgres refuses NUL in text. JSON carries both as
escapes, so either can arrive in any string.
"""

import re
from typing import Any

UNSTORABLE = re.compile("[\x00\ud800-\udfff]")


def clean(text: str) -> str:
    return UNSTORABLE.sub("\ufffd", text)


def clean_json(value: Any) -> Any:
    """`value` with every string in it cleaned, keys included."""
    if isinstance(value, str):
        return clean(value)
    if isinstance(value, dict):
        return {clean_json(key): clean_json(item) for key, item in value.items()}
    if isinstance(value, list | tuple):
        return [clean_json(item) for item in value]
    return value
