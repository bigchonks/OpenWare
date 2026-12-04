import pytest

from openware_chain.keys import dev_keys, verify
from openware_shared.images import ImageRelease, check_release, sign_release

IMAGE = "localhost:5000/openware-subnet@sha256:" + "a" * 64


def test_owner_signed_releases_verify_and_tampering_is_caught() -> None:
    owner = dev_keys("//Owner")
    release = sign_release(IMAGE, 2, "2026-11-05T09:00:00+00:00", owner.hotkey_ss58, owner.sign)
    check_release(ImageRelease.from_json(release.to_json()), owner.hotkey_ss58, verify)

    tampered = ImageRelease(**{**release.to_json(), "weights_version": 3})
    with pytest.raises(ValueError, match="does not match"):
        check_release(tampered, owner.hotkey_ss58, verify)

    other = dev_keys("//Mallory")
    forged = sign_release(IMAGE, 2, release.created_at, other.hotkey_ss58, other.sign)
    with pytest.raises(ValueError, match="not the subnet owner"):
        check_release(forged, owner.hotkey_ss58, verify)


def test_only_digest_pinned_images_are_signed() -> None:
    owner = dev_keys("//Owner")
    with pytest.raises(ValueError, match="pinned by sha256"):
        sign_release("openware-subnet:latest", 1, "x", owner.hotkey_ss58, owner.sign)
