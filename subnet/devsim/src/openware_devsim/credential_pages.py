"""The owner's page for the platform's sign-in credentials: Google sign-in and email."""

from collections.abc import Mapping, Sequence
from typing import Any

from openware_devsim.credentials import Saved
from openware_devsim.pages import OWNER, alerts, badge, confirm, e, layout, table

REFRESH_SECONDS = 3


def _offered(on: bool | None) -> str:
    if on is None:
        return '<span class="muted">no answer</span>'
    return badge("on", "good") if on else badge("off", "")


def _codes(values: Sequence[str]) -> str:
    return "<ul>" + "".join(f"<li><code>{e(value)}</code></li>" for value in values) + "</ul>"


def _secret(field: str, label: str, saved: bool) -> str:
    """A field for a secret. It is never filled in: an empty one keeps what is saved."""
    hint = "Saved. Leave empty to keep it." if saved else ""
    return (
        f'<label for="{field}">{e(label)}</label>'
        f'<input id="{field}" name="{field}" type="password" autocomplete="new-password" '
        f'spellcheck="false" placeholder="{e(hint)}"{"" if saved else " required"}>'
    )


def _text(field: str, label: str, value: str, placeholder: str = "") -> str:
    return (
        f'<label for="{field}">{e(label)}</label>'
        f'<input id="{field}" name="{field}" value="{e(value)}" placeholder="{e(placeholder)}" '
        'autocomplete="off" spellcheck="false" required>'
    )


def _google(saved: Saved, redirect_uris: Sequence[str]) -> str:
    off = (
        confirm(
            "/owner/credentials/google/off",
            "Turn off Google sign-in",
            "The client ID and the client secret are deleted from this server. Accounts that "
            "sign in only with Google cannot sign in until it is on again.",
            "Turn off Google sign-in",
        )
        if saved.client_id or saved.client_secret
        else ""
    )
    return (
        f"<section><h2>Google sign-in {_offered(saved.google)}</h2><ol>"
        '<li>Open <a href="https://console.cloud.google.com/auth/clients" rel="noreferrer">'
        "https://console.cloud.google.com/auth/clients</a> and create a client of the type "
        "<strong>Web application</strong>. Google asks for the consent screen first if the "
        "project has none.</li>"
        f"<li>Under <strong>Authorized redirect URIs</strong> add:{_codes(redirect_uris)}</li>"
        "<li>Copy the client ID and the client secret into the fields below.</li>"
        '<li>On <a href="https://console.cloud.google.com/auth/audience" rel="noreferrer">'
        "https://console.cloud.google.com/auth/audience</a>, publish the app. While it is in "
        "testing, only the test users listed there can sign in.</li></ol>"
        '<form class="stack" method="post" action="/owner/credentials/google">'
        + _text("client_id", "Client ID", saved.client_id, "….apps.googleusercontent.com")
        + _secret("client_secret", "Client secret", saved.client_secret)
        + '<div><button class="primary" type="submit">Save Google sign-in</button></div></form>'
        f"{off}</section>"
    )


def _email(saved: Saved) -> str:
    off = (
        confirm(
            "/owner/credentials/email/off",
            "Turn off email",
            "The account ID, the API token and the sender are deleted from this server. Nobody "
            "can create an account with an email address or reset a password until it is on "
            "again.",
            "Turn off email",
        )
        if saved.account_id or saved.api_token or saved.sender
        else ""
    )
    test = (
        '<form class="inline" method="post" action="/owner/credentials/test-email">'
        '<label for="to">Send a test email to</label>'
        '<input id="to" name="to" type="email" autocomplete="email" required>'
        '<button type="submit">Send test email</button></form>'
        if saved.email
        else ""
    )
    return (
        f"<section><h2>Email {_offered(saved.email)}</h2>"
        "<p>Accounts with an email address and a password need email: the 6-digit codes for a "
        "new account and for a forgotten password are sent with it.</p><ol>"
        '<li>On <a href="https://dash.cloudflare.com" rel="noreferrer">https://dash.cloudflare.com'
        "</a>, go to <strong>Compute</strong>, <strong>Email Service</strong>, "
        "<strong>Email Sending</strong>, press <strong>Onboard Domain</strong>, choose the "
        "sender's domain and add the records it lists.</li>"
        '<li>On <a href="https://dash.cloudflare.com/profile/api-tokens" rel="noreferrer">'
        "https://dash.cloudflare.com/profile/api-tokens</a>, create a custom token with the "
        "permission <strong>Email Sending: Edit</strong>. It is the API token below.</li>"
        "<li>The account ID is the 32-character ID in the dashboard's address, after "
        "<code>dash.cloudflare.com/</code>.</li></ol>"
        "<p>On the Workers Free plan Cloudflare delivers only to addresses that are verified in "
        "the account. Sending to any address needs the Workers Paid plan.</p>"
        '<form class="stack" method="post" action="/owner/credentials/email">'
        + _text("account_id", "Cloudflare account ID", saved.account_id)
        + _secret("api_token", "API token", saved.api_token)
        + _text("sender", "Sender", saved.sender, "Openware <no-reply@example.com>")
        + '<div><button class="primary" type="submit">Save email</button></div></form>'
        f"{test}{off}</section>"
    )


def _behind(saved: Saved, live: Mapping[str, Mapping[str, bool] | None]) -> list[str]:
    """What to tell the owner about each shell that does not offer what is saved."""
    found = []
    for shell, methods in live.items():
        if methods is None:
            found.append(f"{shell} gave no answer, so what it offers is not known.")
        elif methods != saved.methods:
            found.append(
                f"{shell} does not offer what is saved here. The platform's log says why: "
                "journalctl -u openware-platform -n 50"
            )
    return found


def credentials_page(
    info: dict[str, Any],
    saved: Saved,
    live: Mapping[str, Mapping[str, bool] | None],
    redirect_uris: Sequence[str],
    applying: bool = False,
    problem: str = "",
    done: str = "",
) -> str:
    """`problem` is why a form was refused and `done` what one achieved. While `applying`, the
    page loads itself again until every shell offers what is saved."""
    notices = alerts([problem] if problem else [])
    if done:
        notices += f'<p class="notice" role="status">{e(done)}</p>'
    if applying:
        notices += (
            '<p class="notice" role="status">Saved. The accounts service is starting again with '
            "the new values. This page loads itself again until the site offers them.</p>"
        )
    else:
        notices += alerts(_behind(saved, live))
    rows = [
        [
            f'<a href="{e(shell)}/account" rel="noreferrer">{e(shell)}</a>',
            *(_offered(on) for on in (True, methods["google"], methods["email"])),
        ]
        if methods is not None
        else [e(shell), *([_offered(None)] * 3)]
        for shell, methods in live.items()
    ]
    body = (
        f"<h1>Sign-in credentials</h1>{notices}"
        "<p>Passkeys always work. Google sign-in and email with a password are offered once "
        "their values are saved here. A save takes effect within about 15 seconds, with no "
        "restart. The secrets stay on this server and are not shown again.</p>"
        "<section><h2>What the site offers now</h2>"
        + table(["Site", "Passkeys", "Google", "Email and password"], rows)
        + "</section>"
        + _google(saved, redirect_uris)
        + _email(saved)
    )
    refresh = REFRESH_SECONDS if applying and not problem and not done else None
    return layout("Sign-in credentials", body, OWNER, info["projects"], refresh)
