from pathlib import Path

import pytest
from bittensor import Wallet, sp_core

from openware_chain import subnet_cli
from openware_chain.auth import AuthError, RequestVerifier, is_signed, sign_request
from openware_chain.keys import dev_keys, keys_from_env, verify, wallet_keys


def test_dev_keys_sign_and_verify() -> None:
    keys = dev_keys("//Tester")
    assert keys.coldkey_ss58 != keys.hotkey_ss58
    signature = keys.sign(b"message")
    assert verify(keys.hotkey_ss58, b"message", signature)
    assert not verify(keys.hotkey_ss58, b"other", signature)
    assert not verify("not-an-address", b"message", signature)


def hotkey_only_wallet(path: Path, coldkeypub: bool = True) -> None:
    """A wallet as a server holds it: the hotkey, the coldkey's public half, no coldkey."""
    wallet = Wallet("validator", "default", str(path))
    cold = sp_core.Keypair.create_from_uri("//Cold")
    public = sp_core.Keypair(ss58_address=cold.ss58_address)
    hot = sp_core.Keypair.create_from_uri("//Cold//hot")
    if coldkeypub:
        wallet.coldkeypub_file.set_keypair(public, encrypt=False, overwrite=True)
    wallet.hotkey_file.set_keypair(hot, encrypt=False, overwrite=True)


def test_a_wallet_without_its_coldkey_signs_with_the_hotkey(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    hotkey_only_wallet(tmp_path)
    expected = dev_keys("//Cold")
    keys = wallet_keys("validator", "default", tmp_path)
    assert (keys.coldkey_ss58, keys.hotkey_ss58) == (expected.coldkey_ss58, expected.hotkey_ss58)
    assert verify(keys.hotkey_ss58, b"report", keys.sign(b"report"))
    headers = sign_request(keys, "POST", "/v1/reports", b"{}", expected.hotkey_ss58)
    assert RequestVerifier(expected.hotkey_ss58).caller(headers, b"{}", "POST", "/v1/reports")

    monkeypatch.setenv("OPENWARE_VALIDATOR_WALLET_NAME", "validator")
    monkeypatch.setenv("OPENWARE_VALIDATOR_WALLET_PATH", str(tmp_path))
    monkeypatch.delenv("OPENWARE_VALIDATOR_DEV_URI", raising=False)
    monkeypatch.delenv("OPENWARE_VALIDATOR_WALLET_HOTKEY", raising=False)
    assert keys_from_env("OPENWARE_VALIDATOR").hotkey_ss58 == expected.hotkey_ss58
    with pytest.raises(FileNotFoundError, match="coldkey"):
        wallet_keys("validator", "default", tmp_path, coldkey=True)


def test_a_wallet_without_coldkeypub_says_which_file_is_missing(tmp_path: Path) -> None:
    hotkey_only_wallet(tmp_path, coldkeypub=False)
    with pytest.raises(RuntimeError, match=r"coldkeypub\.txt"):
        wallet_keys("validator", "default", tmp_path)


@pytest.mark.parametrize("command", [["status"], ["setup", "--max-cost", "1"]])
def test_only_subnet_setup_unlocks_the_owner_coldkey(tmp_path: Path, command: list[str]) -> None:
    hotkey_only_wallet(tmp_path)
    wallet = ["--network", "local", "--wallet-name", "validator", "--wallet-path", str(tmp_path)]
    args = subnet_cli.parser().parse_args([*command, *wallet])
    if command[0] == "setup":
        with pytest.raises(FileNotFoundError, match="coldkey"):
            subnet_cli._owner_keys(args)
    else:
        assert subnet_cli._owner_keys(args).coldkey_ss58 == dev_keys("//Cold").coldkey_ss58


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


def test_a_request_without_the_signature_headers_is_known_before_its_body() -> None:
    sender, receiver = dev_keys("//Sender"), dev_keys("//Receiver")
    headers = sign_request(sender, "POST", "/v1/uploads", b"body", receiver.hotkey_ss58)
    assert is_signed({name.upper(): value for name, value in headers.items()})
    assert not is_signed({"content-type": "application/octet-stream"})
    for name in headers:
        if not is_signed({k: v for k, v in headers.items() if k != name}):
            with pytest.raises(AuthError):
                RequestVerifier(receiver.hotkey_ss58).caller(
                    {k: v for k, v in headers.items() if k != name}, b"body", "POST", "/v1/uploads"
                )
