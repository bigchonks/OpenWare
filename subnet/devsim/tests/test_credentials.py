import json
import os
import time
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from devsim.tests.sim_fixture import sim_settings
from openware_devsim import credential_pages
from openware_devsim.api import AppContext, create_app
from openware_devsim.auth import Auth, issue_miner_token, read_owner_token
from openware_devsim.credentials import APPLY_SECONDS, EMAIL, Credentials, read, write
from openware_devsim.settings import Settings
from openware_devsim.store import Store
from openware_devsim.worker import Operations

SHELLS = ["https://app.test", "https://staging.app.test"]
CLIENT_ID = "1234-abc.apps.googleusercontent.com"
ACCOUNT_ID = "0123456789abcdef0123456789abcdef"


@dataclass
class Outside:
    """What answers in place of the shells, Google and Cloudflare."""

    file: Path
    follows: bool = True
    """Whether the shells offer what the file holds, as they do once the stack has read it."""
    google: tuple[int, dict[str, str]] = (400, {"error": "invalid_grant"})
    cloudflare: tuple[int, dict[str, Any]] = (200, {"success": True})
    asked: list[httpx.Request] = field(default_factory=list)

    def answer(self, request: httpx.Request) -> httpx.Response:
        if request.url.path == "/api/me":
            values = read(self.file) if self.follows else {}
            google = bool(values.get("GOOGLE_CLIENT_ID") and values.get("GOOGLE_CLIENT_SECRET"))
            email = all(values.get(name) for name in EMAIL)
            return httpx.Response(
                200, json={"user": None, "methods": {"google": google, "email": email}}
            )
        self.asked.append(request)
        status, body = (
            self.google if request.url.host.endswith("googleapis.com") else self.cloudflare
        )
        return httpx.Response(status, json=body)


class Panel:
    def __init__(self, settings: Settings, store: Store, miner: str) -> None:
        shells = zip(("production", "staging"), SHELLS, strict=True)
        settings.environments_file.write_text(
            json.dumps([{"name": name, "shell_origin": shell} for name, shell in shells])
        )
        self.file = settings.accounts_env_file
        self.outside = Outside(self.file)
        credentials = Credentials(
            self.file, settings.environments_file, httpx.MockTransport(self.outside.answer)
        )
        context = AppContext(
            settings,
            store,
            Auth(store, settings.owner_token_file),
            Operations(settings, store),
            credentials=credentials,
        )
        self.app = TestClient(create_app(context))
        self.owner = {"Authorization": f"Bearer {read_owner_token(settings.owner_token_file)}"}
        self.miner = {"Authorization": f"Bearer {miner}"}

    def page(self) -> str:
        answer = self.app.get("/owner/credentials", headers=self.owner)
        assert answer.status_code == 200
        return answer.text

    def post(self, path: str, **form: str) -> httpx.Response:
        return self.app.post(
            f"/owner/credentials/{path}", data=form, headers=self.owner, follow_redirects=False
        )


@pytest.fixture(scope="module")
def sim(tmp_path_factory: pytest.TempPathFactory) -> tuple[Settings, Store, str]:
    """One sim for the module: the tests change only the credentials file, which each has anew."""
    settings = sim_settings(tmp_path_factory.mktemp("sim"))
    store = Store(settings.db)
    return settings, store, issue_miner_token(store, "pc")


@pytest.fixture
def panel(sim: tuple[Settings, Store, str], tmp_path: Path) -> Panel:
    settings, store, miner = sim
    files = {name: tmp_path / name for name in ("accounts.env", "environments.json")}
    settings = replace(
        settings,
        accounts_env_file=files["accounts.env"],
        environments_file=files["environments.json"],
    )
    return Panel(settings, store, miner)


def test_a_write_keeps_the_other_lines_and_only_the_owner_can_read_the_file(tmp_path: Path) -> None:
    file = tmp_path / "accounts.env"
    file.write_text(
        "# Google sign-in\nGOOGLE_CLIENT_ID=old\nexport OTHER='kept as it is' # a note\n"
        'EMAIL_FROM="Old <old@example.com>"\nGOOGLE_CLIENT_ID=repeated\n'
    )
    write(
        file,
        {"GOOGLE_CLIENT_ID": CLIENT_ID, "EMAIL_FROM": "Chonks's Openware <no-reply@example.com>"},
    )
    assert file.read_text() == (
        f"# Google sign-in\nGOOGLE_CLIENT_ID={CLIENT_ID}\nexport OTHER='kept as it is' # a note\n"
        'EMAIL_FROM="Chonks\'s Openware <no-reply@example.com>"\n'
    ), "a repeated name is written once, since the last one would count"
    assert file.stat().st_mode & 0o777 == 0o600
    assert read(file) == {
        "GOOGLE_CLIENT_ID": CLIENT_ID,
        "OTHER": "kept as it is",
        "EMAIL_FROM": "Chonks's Openware <no-reply@example.com>",
    }
    write(file, {"NEW": "Openware <a@b.co>"})
    assert file.read_text().endswith("NEW='Openware <a@b.co>'\n")
    assert sorted(path.name for path in tmp_path.iterdir()) == ["accounts.env"]


@pytest.mark.parametrize("value", ["two\nlines", "a$HOME", "back\\slash", 'a "quote"', "tick`"])
def test_a_value_the_env_file_would_change_is_refused(tmp_path: Path, value: str) -> None:
    file = tmp_path / "accounts.env"
    with pytest.raises(ValueError, match="cannot keep"):
        write(file, {"EMAIL_FROM": value})
    assert not file.exists()


def test_google_is_saved_once_google_knows_the_client_and_the_secret_is_never_shown(
    panel: Panel,
) -> None:
    page = panel.page()
    assert "https://app.test/api/auth/google/callback" in page
    assert "https://staging.app.test/api/auth/google/callback" in page
    assert 'id="client_secret" name="client_secret" type="password"' in page
    assert 'autocomplete="new-password"' in page, "a browser must not fill in the owner token"

    panel.outside.google = (401, {"error": "invalid_client", "error_description": "Unauthorized"})
    refused = panel.post("google", client_id=CLIENT_ID, client_secret="GOCSPX-wrong")
    assert refused.status_code == 409
    assert (
        "Google does not accept this client ID with this client secret (Unauthorized)"
        in refused.text
    )
    assert not panel.file.exists()

    panel.outside.google = (400, {"error": "invalid_grant"})
    saved = panel.post("google", client_id=f" {CLIENT_ID} ", client_secret="GOCSPX-right")
    assert (saved.status_code, saved.headers["location"]) == (303, "/owner/credentials")
    assert read(panel.file) == {
        "GOOGLE_CLIENT_ID": CLIENT_ID,
        "GOOGLE_CLIENT_SECRET": "GOCSPX-right",
    }
    sent = dict(httpx.QueryParams(panel.outside.asked[-1].content.decode()))
    assert sent["client_secret"] == "GOCSPX-right"
    assert sent["redirect_uri"] == "https://app.test/api/auth/google/callback"

    page = panel.page()
    assert "GOCSPX" not in page
    assert f'value="{CLIENT_ID}"' in page and "Leave empty to keep it" in page
    assert "Turn off Google sign-in" in page

    other = CLIENT_ID.replace("1234", "5678")
    assert panel.post("google", client_id=other, client_secret="").status_code == 303
    assert read(panel.file) == {"GOOGLE_CLIENT_ID": other, "GOOGLE_CLIENT_SECRET": "GOCSPX-right"}


def test_google_values_are_saved_when_google_cannot_be_asked(panel: Panel) -> None:
    panel.outside.google = (503, {})
    assert panel.post("google", client_id=CLIENT_ID, client_secret="GOCSPX-x").status_code == 303
    assert read(panel.file)["GOOGLE_CLIENT_SECRET"] == "GOCSPX-x"


@pytest.mark.parametrize(
    ("form", "reason"),
    [
        (
            {"client_id": "not-a-client", "client_secret": "x"},
            "ends in .apps.googleusercontent.com",
        ),
        ({"client_id": CLIENT_ID, "client_secret": ""}, "Enter the client secret"),
        ({"client_id": CLIENT_ID, "client_secret": "two words"}, "Copy it again"),
    ],
)
def test_google_values_that_cannot_be_right_are_refused(
    panel: Panel, form: dict[str, str], reason: str
) -> None:
    refused = panel.post("google", **form)
    assert refused.status_code == 409 and reason in refused.text
    assert not panel.file.exists() and not panel.outside.asked


@pytest.mark.parametrize(
    ("form", "reason"),
    [
        ({"account_id": "short"}, "32 characters"),
        ({"api_token": ""}, "Enter the API token"),
        ({"sender": "Openware"}, "The sender is an address"),
        ({"sender": "Openware <no-reply>"}, "The sender is an address"),
    ],
)
def test_email_values_that_cannot_be_right_are_refused(
    panel: Panel, form: dict[str, str], reason: str
) -> None:
    good = {"account_id": ACCOUNT_ID, "api_token": "token-1", "sender": "no-reply@example.com"}
    refused = panel.post("email", **good | form)
    assert refused.status_code == 409 and reason in refused.text
    assert not panel.file.exists()


def test_email_is_saved_and_a_test_email_goes_out_as_the_accounts_service_sends(
    panel: Panel,
) -> None:
    assert "Send test email" not in panel.page(), "nothing to test before the values are saved"
    saved = panel.post(
        "email",
        account_id=ACCOUNT_ID.upper(),
        api_token="token-1",
        sender="Openware <no-reply@example.com>",
    )
    assert saved.status_code == 303
    assert read(panel.file) == {
        "EMAIL_ACCOUNT_ID": ACCOUNT_ID,
        "EMAIL_API_TOKEN": "token-1",
        "EMAIL_FROM": "Openware <no-reply@example.com>",
    }
    page = panel.page()
    assert "token-1" not in page and "Send test email" in page

    sent = panel.post("test-email", to=" Me@Example.com ")
    assert sent.status_code == 200
    assert "Cloudflare accepted the test email to Me@Example.com" in sent.text
    request = panel.outside.asked[-1]
    assert str(request.url) == (
        f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/email/sending/send"
    )
    assert request.headers["authorization"] == "Bearer token-1"
    message = json.loads(request.content)
    assert message["to"] == "me@example.com"
    assert message["from"] == {"address": "no-reply@example.com", "name": "Openware"}

    panel.outside.cloudflare = (
        403,
        {"errors": [{"code": 10000, "message": "Authentication error"}]},
    )
    failed = panel.post("test-email", to="me@example.com")
    assert failed.status_code == 409
    assert "Cloudflare answered 403: Authentication error" in failed.text

    assert (
        panel.post("email", account_id=ACCOUNT_ID, api_token="", sender="a@example.com").status_code
        == 303
    )
    assert read(panel.file)["EMAIL_API_TOKEN"] == "token-1", "an empty token keeps the saved one"
    panel.post("test-email", to="me@example.com")
    assert json.loads(panel.outside.asked[-1].content)["from"] == "a@example.com"


def test_turning_a_way_off_deletes_its_values_and_keeps_the_other(panel: Panel) -> None:
    panel.post("google", client_id=CLIENT_ID, client_secret="GOCSPX-x")
    panel.post("email", account_id=ACCOUNT_ID, api_token="token-1", sender="a@example.com")
    assert panel.post("google/off").status_code == 303
    values = read(panel.file)
    assert (values["GOOGLE_CLIENT_ID"], values["GOOGLE_CLIENT_SECRET"]) == ("", "")
    assert values["EMAIL_API_TOKEN"] == "token-1"
    assert panel.post("email/off").status_code == 303
    assert set(read(panel.file).values()) == {""}
    assert "Turn off" not in panel.page()


def test_the_page_loads_again_until_the_site_offers_what_was_saved(panel: Panel) -> None:
    refresh = '<meta http-equiv="refresh" content="3">'
    assert refresh not in panel.page(), "nothing is saved and nothing is offered"

    panel.outside.follows = False
    panel.post("google", client_id=CLIENT_ID, client_secret="GOCSPX-x")
    page = panel.page()
    assert refresh in page and "The accounts service is starting again" in page
    assert "does not offer what is saved here" not in page

    panel.outside.follows = True
    page = panel.page()
    assert refresh not in page and "starting again" not in page
    assert 'role="alert"' not in page

    panel.outside.follows = False
    late = time.time() - APPLY_SECONDS - 1
    os.utime(panel.file, (late, late))
    page = panel.page()
    assert refresh not in page
    assert "https://app.test does not offer what is saved here" in page
    assert "journalctl -u openware-platform -n 50" in page


def test_a_shell_that_does_not_answer_is_shown_as_such(panel: Panel) -> None:
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    credentials = Credentials(
        panel.file, panel.file.with_name("environments.json"), httpx.MockTransport(down)
    )
    assert credentials.live() == dict.fromkeys(SHELLS)
    page = credential_pages.credentials_page(
        {"projects": []}, credentials.saved(), credentials.live(), []
    )
    assert "https://app.test gave no answer, so what it offers is not known." in page
    assert page.count("no answer</span>") == 6


def test_only_the_owner_reads_or_changes_the_credentials(panel: Panel) -> None:
    posts = ("google", "email", "google/off", "email/off", "test-email")
    for key in ({}, panel.miner):
        seen = panel.app.get("/owner/credentials", headers=key, follow_redirects=False)
        assert (seen.status_code, seen.headers["location"]) == (303, "/login")
        for path in posts:
            refused = panel.app.post(
                f"/owner/credentials/{path}",
                data={"client_id": CLIENT_ID, "client_secret": "GOCSPX-x", "to": "a@example.com"},
                headers=key,
                follow_redirects=False,
            )
            assert (refused.status_code, refused.headers["location"]) == (303, "/login"), path
    assert not panel.file.exists() and not panel.outside.asked
