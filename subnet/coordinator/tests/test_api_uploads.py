from collections.abc import Iterator
from dataclasses import replace
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlencode

import pytest

from coordinator.tests.loop_fixture import Loop
from openware_chain.auth import sign_request
from openware_chain.keys import dev_keys
from openware_coordinator.api import BODY_LIMIT, REPORT_BODY_LIMIT
from openware_miner.submit import seal_bundle
from openware_shared.rounds import UploadSettings
from openware_shared.sealing import Bundle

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


SPLIT = ["pdf.split.extract", "pdf.split.every-page"]


def split(loop: Loop, miner: str, seed: str | None = None) -> Bundle:
    return loop.bundle(miner, "pdf-toolkit", "split", SPLIT, seed=seed)


def limits(loop: Loop, monkeypatch: pytest.MonkeyPatch, per_miner: int, per_project: int) -> None:
    settings = replace(
        loop.coordinator.rounds(),
        uploads=UploadSettings(1024, per_miner, per_project),
    )
    monkeypatch.setattr(loop.coordinator, "rounds", lambda commit=None: settings)


def test_a_signed_upload_is_free_and_takes_a_place(loop: Loop) -> None:
    before = loop.http.get("/v1/rounds/current").json()
    assert before["miners"] == {}
    assert before["projects_per_miner"] >= 1 and before["miners_per_project"] >= 1
    status, body = upload(loop, "//Alice", split(loop, "Alice"))
    assert status == 200, body
    assert loop.http.get("/v1/rounds/current").json()["miners"] == {"pdf-toolkit": 1}
    blob = loop.http.get(f"/v1/blobs/{body['blob_sha256']}")
    assert blob.status_code == 200 and blob.content.startswith(b"OPENWAREB1")


def test_uploads_are_refused_without_registration_or_a_valid_blob(loop: Loop) -> None:
    bundle = split(loop, "Alice")
    assert upload(loop, "//Stranger", bundle)[0] == 403
    assert upload(loop, "//Alice", bundle, blob=b"not a sealed bundle")[0] == 413


def test_a_miner_submits_to_so_many_projects_a_round(
    loop: Loop, monkeypatch: pytest.MonkeyPatch
) -> None:
    limits(loop, monkeypatch, per_miner=1, per_project=30)
    assert upload(loop, "//Alice", split(loop, "Alice"))[0] == 200
    other = loop.bundle("Alice", "example", "convert", ["example.convert.uppercase"])
    status, body = upload(loop, "//Alice", other)
    assert status == 409 and "already did: pdf-toolkit" in str(body["detail"])
    limits(loop, monkeypatch, per_miner=2, per_project=30)
    assert upload(loop, "//Alice", other)[0] == 200


def test_a_full_project_takes_no_new_miner_but_lets_its_own_replace_their_work(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    loop = Loop(tmp_path, ["Alice", "Bob"])
    loop.clock.now = datetime.now(UTC)
    loop.worker.tick()
    limits(loop, monkeypatch, per_miner=1, per_project=1)
    assert upload(loop, "//Alice", split(loop, "Alice"))[0] == 200
    status, body = upload(loop, "//Bob", split(loop, "Bob"))
    assert status == 409 and "another project" in str(body["detail"])
    assert upload(loop, "//Alice", split(loop, "Alice", "again"))[0] == 200
    elsewhere = loop.bundle("Bob", "example", "convert", ["example.convert.uppercase"])
    assert upload(loop, "//Bob", elsewhere)[0] == 200


def test_replaced_uploads_take_no_room(loop: Loop) -> None:
    sent = [upload(loop, "//Alice", split(loop, "Alice", str(n)))[1] for n in range(6)]
    kept = [loop.http.get(f"/v1/blobs/{body['blob_sha256']}").status_code == 200 for body in sent]
    assert kept == [False] * 3 + [True] * 3


def test_unsigned_upload_is_rejected(loop: Loop) -> None:
    response = loop.http.post(
        "/v1/uploads?project=pdf-toolkit&bundle_sha256=00&round=1", content=b"x"
    )
    assert response.status_code == 401


def test_a_body_over_the_limit_of_its_path_is_refused_before_the_sender_is_checked(
    loop: Loop,
) -> None:
    limit = loop.coordinator.rounds().uploads.max_blob_kb * 1024
    path = "/v1/uploads?project=pdf-toolkit&bundle_sha256=00&round=1"
    assert loop.http.post(path, content=b"x" * limit).status_code == 401
    assert loop.http.post(path, content=b"x" * (limit + 1)).status_code == 413

    def undeclared() -> Iterator[bytes]:
        yield b"x" * limit
        yield b"x"

    receiver = loop.coordinator.keys.hotkey_ss58
    headers = sign_request(dev_keys("//Alice"), "POST", path, b"", receiver)
    response = loop.http.post(path, content=undeclared(), headers=headers)
    assert response.status_code == 413 and "at most" in response.json()["detail"]

    assert loop.http.post("/v1/reports", content=b"x" * REPORT_BODY_LIMIT).status_code == 401
    assert loop.http.post("/v1/reports", content=b"x" * (REPORT_BODY_LIMIT + 1)).status_code == 413
    control = {"target": "x" * BODY_LIMIT, "reason": "test"}
    assert loop.http.post("/v1/admin/controls/pause", json=control).status_code == 413
