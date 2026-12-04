import json

import httpx
import pytest

from openware_releaser.client import ReleaseApi, ReleaseApiError


def api(handler: httpx.MockTransport) -> ReleaseApi:
    client = ReleaseApi("http://releases.test", "token")
    client.client = httpx.Client(base_url="http://releases.test", transport=handler)
    return client


def test_an_answer_that_is_not_json_is_a_failing_service_not_a_refusal() -> None:
    """A proxy in front of the release service can answer 200 with a page of its own."""
    page = httpx.MockTransport(lambda request: httpx.Response(200, html="<html>Welcome</html>"))
    with pytest.raises(ReleaseApiError, match="not JSON") as raised:
        api(page).state()
    assert raised.value.status == 502


def test_an_error_carries_the_status_and_what_the_api_said() -> None:
    refusal = httpx.MockTransport(lambda request: httpx.Response(413, json={"error": "too big"}))
    with pytest.raises(ReleaseApiError, match="too big") as raised:
        api(refusal).publish("c" * 40, [])
    assert raised.value.status == 413


def test_the_schedule_is_sent_with_its_two_fields_only() -> None:
    """The release service refuses a schedule that holds anything else."""
    sent: list[tuple[str, str, bytes]] = []

    def answer(request: httpx.Request) -> httpx.Response:
        sent.append((request.method, request.url.path, request.content))
        return httpx.Response(200, json={"schedule": {"enabled": False, "hours_utc": [9]}})

    found = api(httpx.MockTransport(answer)).set_schedule(False, [9])
    assert found == {"schedule": {"enabled": False, "hours_utc": [9]}}
    [(method, path, body)] = sent
    assert (method, path) == ("PUT", "/admin/schedule")
    assert json.loads(body) == {"enabled": False, "hours_utc": [9]}
