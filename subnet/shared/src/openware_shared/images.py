"""Signed image releases: the owner signs the digest of the image validators must run.

The signer must be the subnet owner hotkey recorded on the chain, so validators need no key from
anyone else to check a release, and the coordinator can only withhold one, never forge it.
"""

import re
from collections.abc import Callable
from dataclasses import asdict, dataclass
from typing import Any

from openware_shared.ledger import Verifier, digest

IMAGE_REF = re.compile(r"^[a-z0-9][a-z0-9._/:-]*@sha256:[0-9a-f]{64}$")


@dataclass(frozen=True, slots=True)
class ImageRelease:
    image: str
    """An image pinned by digest, such as ghcr.io/owner/openware-subnet@sha256:<64 hex>."""
    weights_version: int
    created_at: str
    signer: str
    signature: str

    def payload(self) -> dict[str, Any]:
        return {
            "image": self.image,
            "weights_version": self.weights_version,
            "created_at": self.created_at,
        }

    def to_json(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_json(cls, data: dict[str, Any]) -> "ImageRelease":
        return cls(
            image=str(data["image"]),
            weights_version=int(data["weights_version"]),
            created_at=str(data["created_at"]),
            signer=str(data["signer"]),
            signature=str(data["signature"]),
        )


def sign_release(
    image: str,
    weights_version: int,
    created_at: str,
    signer: str,
    sign: Callable[[bytes], bytes],
) -> ImageRelease:
    if not IMAGE_REF.match(image):
        raise ValueError(f"{image} is not an image pinned by sha256 digest")
    payload = {"image": image, "weights_version": weights_version, "created_at": created_at}
    signature = sign(bytes.fromhex(digest(payload))).hex()
    return ImageRelease(image, weights_version, created_at, signer, signature)


def check_release(release: ImageRelease, owner_hotkey: str, verify: Verifier) -> None:
    """Raises ValueError unless the owner hotkey signed this release of a digest-pinned image."""
    if not IMAGE_REF.match(release.image):
        raise ValueError(f"{release.image} is not an image pinned by sha256 digest")
    if release.signer != owner_hotkey:
        raise ValueError(f"Signed by {release.signer}, not the subnet owner {owner_hotkey}")
    try:
        signature = bytes.fromhex(release.signature)
    except ValueError as error:
        raise ValueError("The signature is not hex") from error
    if not verify(owner_hotkey, bytes.fromhex(digest(release.payload())), signature):
        raise ValueError("The signature does not match the release")
