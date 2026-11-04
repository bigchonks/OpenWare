import pytest

from suite_chain.auth import AuthError, RequestVerifier, sign_request
from suite_chain.keys import dev_keys, verify


def test_dev_keys_sign_and_verify() -> None:
    keys = dev_keys("//Tester")
    assert keys.coldkey_ss58 != keys.hotkey_ss58
    signature = keys.sign(b"message")
    assert verify(keys.hotkey_ss58, b"message", signature)
    assert not verify(keys.hotkey_ss58, b"other", signature)
    assert not verify("not-an-address", b"message", signature)


def test_signed_requests_verify_once() -> None:
    sender, receiver = dev_keys("//Sender"), dev_keys("//Receiver")
    headers = sign_request(sender, "POST", "/v1/uploads?project=x", b"body", receiver.hotkey_ss58)
    verifier = RequestVerifier(receiver.hotkey_ss58)
    assert verifier.caller(headers, b"body", "POST", "/v1/uploads?project=x") == sender.hotkey_ss58
    with pytest.raises(AuthError):
        verifier.caller(headers, b"body", "POST", "/v1/uploads?project=x")
    fresh = sign_request(sender, "POST", "/v1/uploads", b"body", receiver.hotkey_ss58)
    with pytest.raises(AuthError):
        verifier.caller(fresh, b"tampered", "POST", "/v1/uploads")
    with pytest.raises(AuthError):
        RequestVerifier(sender.hotkey_ss58).caller(fresh, b"body", "POST", "/v1/uploads")
