from openware_shared.errors import ErrorCode, HarnessError
from openware_shared.text import clean, clean_json


def test_what_cannot_be_stored_is_replaced_and_everything_else_kept() -> None:
    assert clean("a\x00b\ud800c\udfff") == "a\ufffdb\ufffdc\ufffd"
    kept = "line\n\ttab \x1b[0m é 日本 😀"
    assert clean(kept) == kept


def test_every_string_in_a_json_value_is_cleaned() -> None:
    dirty = {"a\x00": ["\ud800", {"b": "x"}, 1, 2.5, None, True], "t": ("\x00",)}
    assert clean_json(dirty) == {
        "a\ufffd": ["\ufffd", {"b": "x"}, 1, 2.5, None, True],
        "t": ["\ufffd"],
    }


def test_an_error_message_can_always_be_stored() -> None:
    error = HarnessError(ErrorCode.MINER_UNIT_TESTS, "printed \x00 and \ud800")
    assert error.message == "printed \ufffd and \ufffd"
    assert str(error).encode()
