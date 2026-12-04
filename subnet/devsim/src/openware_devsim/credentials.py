"""The sign-in credentials of the platform's accounts service on this deployment.

They live in the env file the platform's stack was started with (`--accounts-env`), which the
stack reads again when it changes. The owner's page writes that file, asks each shell which ways
to sign in it offers, and checks new values where a check exists. A secret is never read back to a
page: only whether it is set.
"""

import json
import os
import re
import tempfile
import time
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

GOOGLE = ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET")
EMAIL = ("EMAIL_ACCOUNT_ID", "EMAIL_API_TOKEN", "EMAIL_FROM")
GOOGLE_API = "https://oauth2.googleapis.com/token"
CLOUDFLARE_API = "https://api.cloudflare.com/client/v4"
APPLY_SECONDS = 90
"""How long after a save the accounts service may take to offer what was saved."""

_LINE = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$")
_PLAIN = re.compile(r"[A-Za-z0-9._~+/=:@-]*")
_UNSAFE = re.compile(r"[\x00-\x1f\x7f$\\`\"]")
_CLIENT_ID = re.compile(r"[0-9A-Za-z_-]+\.apps\.googleusercontent\.com")
_ACCOUNT_ID = re.compile(r"[0-9a-f]{32}")
_ADDRESS = re.compile(r"[^\s@<>'\",;:\\]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+")
_SENDER = re.compile(r"\s*(.*?)\s*<([^<>]+)>\s*")


def _value(raw: str) -> str:
    """A value as dotenv reads it: quoted, or up to a `#`."""
    if raw[:1] in ("'", '"'):
        end = raw.find(raw[0], 1)
        if end > 0:
            return raw[1:end]
    return raw.split("#", 1)[0].strip()


def read(path: Path) -> dict[str, str]:
    """The file's values by name. The last of a repeated name counts, as it does for dotenv."""
    if not path.is_file():
        return {}
    found = {}
    for line in path.read_text().splitlines():
        match = _LINE.match(line)
        if match:
            found[match[1]] = _value(match[2])
    return found


def _line(name: str, value: str) -> str:
    if _UNSAFE.search(value):
        raise ValueError(f"{name} holds a character an env file cannot keep")
    if _PLAIN.fullmatch(value):
        return f"{name}={value}"
    quote = '"' if "'" in value else "'"
    return f"{name}={quote}{value}{quote}"


def write(path: Path, changes: Mapping[str, str]) -> None:
    """Sets `changes` in the file and keeps every other line, comments included. The file is
    replaced in one step and stays readable by its owner only."""
    left = {name: _line(name, value) for name, value in changes.items()}
    lines = []
    for line in path.read_text().splitlines() if path.is_file() else []:
        match = _LINE.match(line)
        if match is None or match[1] not in changes:
            lines.append(line)
        elif match[1] in left:
            lines.append(left.pop(match[1]))
    lines += left.values()
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.")
    try:
        with os.fdopen(descriptor, "w") as handle:
            handle.write("\n".join(lines) + "\n")
        Path(temporary).replace(path)
    except BaseException:
        Path(temporary).unlink(missing_ok=True)
        raise


def _secret(label: str, value: str) -> str:
    if re.search(r"\s", value) or _UNSAFE.search(value) or "'" in value:
        raise ValueError(f"{label} holds a space or a character no such value has. Copy it again.")
    return value


def sender_address(sender: str) -> str:
    """The address of a sender written as `Name <address>` or as an address alone."""
    match = _SENDER.fullmatch(sender)
    return (match[2] if match else sender).strip()


def _sender(value: str) -> str:
    match = _SENDER.fullmatch(value)
    name = match[1] if match else ""
    if not _ADDRESS.fullmatch(sender_address(value).lower()) or _UNSAFE.search(name):
        raise ValueError(
            "The sender is an address such as no-reply@example.com, or a name with the address "
            "in angle brackets such as Openware <no-reply@example.com>"
        )
    return f"{name} <{match[2].strip()}>" if match and name else sender_address(value)


@dataclass(frozen=True, slots=True)
class Saved:
    """What the file holds, without its secrets."""

    client_id: str = ""
    client_secret: bool = False
    account_id: str = ""
    api_token: bool = False
    sender: str = ""
    changed_at: float = 0
    """When the file last changed, as seconds since 1970."""

    @property
    def google(self) -> bool:
        return bool(self.client_id) and self.client_secret

    @property
    def email(self) -> bool:
        return bool(self.account_id) and self.api_token and bool(self.sender)

    @property
    def methods(self) -> dict[str, bool]:
        """The ways to sign in the accounts service offers with these values."""
        return {"google": self.google, "email": self.email}


@dataclass
class Credentials:
    file: Path
    environments_file: Path
    transport: httpx.BaseTransport | None = None
    """Answers the requests in place of the network, for tests."""
    endpoints: dict[str, str] = field(
        default_factory=lambda: {"google": GOOGLE_API, "cloudflare": CLOUDFLARE_API}
    )

    def _client(self, seconds: float) -> httpx.Client:
        return httpx.Client(transport=self.transport, timeout=seconds, follow_redirects=False)

    def shells(self) -> list[str]:
        """The origin of each environment's shell, which is where its accounts service answers."""
        if not self.environments_file.is_file():
            return []
        return [entry["shell_origin"] for entry in json.loads(self.environments_file.read_text())]

    def redirect_uris(self) -> list[str]:
        """The addresses Google sends a signed-in user back to, one for each shell."""
        return [f"{shell}/api/auth/google/callback" for shell in self.shells()]

    def saved(self) -> Saved:
        values = read(self.file)
        return Saved(
            values.get("GOOGLE_CLIENT_ID", ""),
            bool(values.get("GOOGLE_CLIENT_SECRET")),
            values.get("EMAIL_ACCOUNT_ID", ""),
            bool(values.get("EMAIL_API_TOKEN")),
            values.get("EMAIL_FROM", ""),
            self.file.stat().st_mtime if self.file.is_file() else 0,
        )

    def live(self) -> dict[str, dict[str, bool] | None]:
        """The ways to sign in each shell offers now, or None for one that did not say."""
        found: dict[str, dict[str, bool] | None] = {}
        with self._client(5) as client:
            for shell in self.shells():
                try:
                    methods = client.get(f"{shell}/api/me").raise_for_status().json()["methods"]
                    found[shell] = {name: methods[name] is True for name in ("google", "email")}
                except (httpx.HTTPError, ValueError, KeyError, TypeError):
                    found[shell] = None
        return found

    def applying(self, saved: Saved, live: Mapping[str, Any]) -> bool:
        """Whether a shell does not offer what the file says and the file changed only just now."""
        behind = any(methods != saved.methods for methods in live.values())
        return behind and time.time() - saved.changed_at < APPLY_SECONDS

    def google_problem(self, client_id: str, client_secret: str) -> str:
        """Why Google refuses the client, or nothing when it knows it or cannot be asked. Google
        checks the client before the code, so a made-up code tells the two apart. It checks the
        form of the redirect address before either and takes only HTTPS ones, so a deployment
        without one, where Google could not send anybody back anyway, is not checked."""
        uris = [uri for uri in self.redirect_uris() if uri.startswith("https://")]
        if not uris:
            return ""
        form = {
            "grant_type": "authorization_code",
            "code": "check",
            "client_id": client_id,
            "client_secret": client_secret,
            "redirect_uri": uris[0],
        }
        try:
            with self._client(10) as client:
                answer = client.post(self.endpoints["google"], data=form).json()
        except (httpx.HTTPError, ValueError):
            return ""
        if not isinstance(answer, dict) or answer.get("error") != "invalid_client":
            return ""
        return (
            "Google does not accept this client ID with this client secret"
            f" ({answer.get('error_description') or 'invalid_client'}). Nothing was saved."
        )

    def save_google(self, client_id: str, client_secret: str) -> None:
        """Saves the OAuth client. An empty secret keeps the saved one."""
        client_id = client_id.strip()
        if not _CLIENT_ID.fullmatch(client_id):
            raise ValueError("A Google client ID ends in .apps.googleusercontent.com")
        secret = _secret("The client secret", client_secret.strip())
        secret = secret or read(self.file).get("GOOGLE_CLIENT_SECRET", "")
        if not secret:
            raise ValueError("Enter the client secret")
        problem = self.google_problem(client_id, secret)
        if problem:
            raise ValueError(problem)
        write(self.file, {"GOOGLE_CLIENT_ID": client_id, "GOOGLE_CLIENT_SECRET": secret})

    def save_email(self, account_id: str, api_token: str, sender: str) -> None:
        """Saves the email service's values. An empty token keeps the saved one."""
        account_id = account_id.strip().lower()
        if not _ACCOUNT_ID.fullmatch(account_id):
            raise ValueError("A Cloudflare account ID is 32 characters: digits and letters a to f")
        token = _secret("The API token", api_token.strip())
        token = token or read(self.file).get("EMAIL_API_TOKEN", "")
        if not token:
            raise ValueError("Enter the API token")
        values = {"EMAIL_ACCOUNT_ID": account_id, "EMAIL_API_TOKEN": token}
        write(self.file, values | {"EMAIL_FROM": _sender(sender)})

    def turn_off(self, names: Sequence[str]) -> None:
        write(self.file, dict.fromkeys(names, ""))

    def send_test(self, to: str) -> None:
        """Sends one email with the saved values, as the accounts service sends its codes."""
        to = to.strip().lower()
        if not _ADDRESS.fullmatch(to):
            raise ValueError("Enter the address to send the test email to")
        values = read(self.file)
        if not all(values.get(name) for name in EMAIL):
            raise ValueError("Save the email values first")
        sender = _SENDER.fullmatch(values["EMAIL_FROM"])
        text = "This is a test of the Openware accounts email. The values on the sim's owner page work."
        message = {
            "to": to,
            "from": (
                {"address": sender[2], "name": sender[1]}
                if sender and sender[1]
                else sender_address(values["EMAIL_FROM"])
            ),
            "subject": "Openware email test",
            "text": text,
            "html": f"<p>{text}</p>",
        }
        url = f"{self.endpoints['cloudflare']}/accounts/{values['EMAIL_ACCOUNT_ID']}/email/sending/send"
        try:
            with self._client(15) as client:
                answer = client.post(
                    url,
                    json=message,
                    headers={"Authorization": f"Bearer {values['EMAIL_API_TOKEN']}"},
                )
        except httpx.HTTPError as error:
            raise ValueError(f"Cloudflare could not be reached: {error}") from error
        if not answer.is_success:
            raise ValueError(f"Cloudflare answered {answer.status_code}: {_reasons(answer)}")


def _reasons(answer: httpx.Response) -> str:
    """The messages of a refused Cloudflare request, or the start of what it answered."""
    try:
        errors = answer.json().get("errors") or []
        messages = [str(item.get("message", item)) for item in errors if isinstance(item, dict)]
    except (ValueError, AttributeError):
        messages = []
    return "; ".join(messages) or answer.text[:300] or "no reason given"
