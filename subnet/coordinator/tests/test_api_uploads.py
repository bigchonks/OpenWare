from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlencode

import pytest

from coordinator.tests.loop_fixture import Loop
from suite_chain.auth import sign_request
from suite_chain.keys import dev_keys
from suite_indexer.models import BurnRow
from suite_miner.submit import seal_bundle
from suite_shared.sealing import Bundle

pytestmark = pytest.mark.loop


@pytest.fixture
def loop(tmp_path: Path) -> Loop:
    lp = Loop(tmp_path, ["Alice"])
    lp.clock.now = datetime.now(UTC)
    lp.worker.tick()
    return lp


def upload(
    loop: Loop, uri: str, bundle: Bundle, blob: bytes | None = None
) -> tuple[int, dict[str, object]]:
    keys = dev_keys(uri)
    sealed = seal_bundle(bundle)
    query = urlencode(
        {
            "project": bundle.project,
            "bundle_sha256": sealed.entry.bundle_sha256.hex(),
            "round": loop.current_round().number,
        }
    )
    path = f"/v1/uploads?{query}"
    body = blob if blob is not None else sealed.blob
    headers = sign_request(keys, "POST", path, body, loop.coordinator.keys.hotkey_ss58)
    response = loop.http.post(path, content=body, headers=headers)
    return response.status_code, response.json()


def test_signed_upload_is_paid_from_burned_credit(loop: Loop) -> None:
    bundle = loop.bundle(
        "Alice",
        "pdf-toolkit",
        "split",
        ["pdf.split.ranges", "pdf.split.every-page", "pdf.split.invalid-range"],
    )
    status, body = upload(loop, "//Alice", bundle)
    assert status == 200, body
    assert body["price_rao"] == 10_000_000
    price = loop.http.get("/v1/rounds/current").json()["upload_price_rao"]
    assert 10_000_000 < price <= 11_500_000
    blob = loop.http.get(f"/v1/blobs/{body['blob_sha256']}")
    assert blob.status_code == 200 and blob.content.startswith(b"SUITEB1")


def test_uploads_are_refused_without_registration_credit_or_valid_blob(loop: Loop) -> None:
    bundle = loop.bundle(
        "Alice",
        "pdf-toolkit",
        "split",
        ["pdf.split.ranges", "pdf.split.every-page", "pdf.split.invalid-range"],
    )
    assert upload(loop, "//Stranger", bundle)[0] == 403
    assert upload(loop, "//Alice", bundle, blob=b"not a sealed bundle")[0] == 413
    with loop.coordinator.sessions.begin() as session:
        for row in session.query(BurnRow).all():
            session.delete(row)
    status, body = upload(loop, "//Alice", bundle)
    assert status == 402 and "credit" in str(body["detail"])


def test_unsigned_upload_is_rejected(loop: Loop) -> None:
    response = loop.http.post(
        "/v1/uploads?project=pdf-toolkit&bundle_sha256=00&round=1", content=b"x"
    )
    assert response.status_code == 401
