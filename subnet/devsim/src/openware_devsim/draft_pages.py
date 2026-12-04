"""The owner's spec drafts pages: write a request, have Claude build it, review it, push it live."""

import difflib
from collections.abc import Sequence
from typing import Any

from openware_devsim.drafts import Draft
from openware_devsim.pages import (
    OWNER,
    alerts,
    badge,
    confirm,
    diff_html,
    e,
    facts,
    layout,
    project_filter,
    table,
    when,
)

TONE = {"written": "", "building": "warn", "built": "good", "failed": "bad", "live": "info"}


def _status(draft: Draft) -> str:
    return badge(draft.status, TONE.get(draft.status, ""))


def drafts_page(
    info: dict[str, Any], drafts: list[Draft], selected: str | None, problem: str = ""
) -> str:
    projects: Sequence[str] = info["projects"]
    options = "".join(
        f'<option value="{e(p)}"{" selected" if p == selected else ""}>{e(p)}</option>'
        for p in projects
    )
    rows = [
        [
            f'<a href="/owner/drafts/{e(d.id)}">{e(d.title)}</a>',
            e(d.project),
            e(d.kind),
            _status(d),
            when(d.updated_at),
        ]
        for d in drafts
    ]
    body = (
        f"<h1>Spec drafts</h1>{alerts([problem] if problem else [])}"
        "<p>Write a feature request or a bug in your own words. Build with Claude turns it into "
        "spec entries, commands and validation tests, still a draft. Review it, then push it "
        "live: it goes into your working tree and the owner update applies it.</p>"
        "<section><h2>New draft</h2>"
        '<form class="stack" method="post" action="/owner/drafts">'
        f'<label for="project">Project</label><select id="project" name="project">{options}</select>'
        '<label for="kind">Kind</label><select id="kind" name="kind">'
        '<option value="feature">Feature request</option><option value="bug">Bug</option></select>'
        '<label for="title">Title</label><input id="title" name="title" required maxlength="120">'
        '<label for="request">What you want, in your own words</label>'
        '<textarea id="request" name="request" rows="8" required></textarea>'
        '<div><button class="primary" type="submit">Save draft</button></div></form></section>'
        + project_filter(projects, selected, "/owner/drafts")
        + table(["Draft", "Project", "Kind", "Status", "Updated"], rows)
    )
    return layout("Spec drafts", body, OWNER, projects)


def _event_rows(events: list[dict[str, Any]]) -> list[str]:
    """What the session did, as short lines: the owner's words, the session's text and the tools
    it used."""
    lines: list[str] = []
    for event in events:
        kind = event.get("type")
        if kind == "owner":
            lines.append(f'<li class="owner"><strong>You</strong>: {e(event.get("text", ""))}</li>')
        elif kind == "assistant":
            for block in (event.get("message") or {}).get("content", []):
                if block.get("type") == "text" and block.get("text", "").strip():
                    lines.append(f"<li>{e(block['text'][:1500])}</li>")
                elif block.get("type") == "tool_use":
                    data = block.get("input") or {}
                    target = (
                        data.get("file_path") or data.get("command") or data.get("pattern") or ""
                    )
                    lines.append(
                        f'<li class="muted"><code>{e(block.get("name", ""))}</code> {e(str(target)[:200])}</li>'
                    )
        elif kind == "result":
            lines.append(
                f"<li><strong>Finished</strong>: {e(str(event.get('result', ''))[:3000])}</li>"
            )
    return lines


def _file_block(draft: Draft, path: str, before: str | None, after: str | None) -> str:
    if after is None:
        return f"<details><summary><code>{e(path)}</code> (a file that is not text)</summary></details>"
    diff = "".join(
        difflib.unified_diff(
            (before or "").splitlines(keepends=True),
            after.splitlines(keepends=True),
            f"a/{path}",
            f"b/{path}",
        )
    )
    editable = draft.status not in ("building", "live")
    editor = (
        f'<form class="stack" method="post" action="/owner/drafts/{e(draft.id)}/file">'
        f'<input type="hidden" name="path" value="{e(path)}">'
        f'<label for="edit-{e(path)}">Edit {e(path)}</label>'
        f'<textarea id="edit-{e(path)}" name="text" rows="18" spellcheck="false">{e(after)}</textarea>'
        f'<div><button type="submit" aria-label="Save file {e(path)}">Save file</button></div></form>'
        if editable
        else ""
    )
    return (
        f"<details><summary><code>{e(path)}</code> {'new' if before == '' else 'changed'}</summary>"
        + diff_html(diff)
        + editor
        + "</details>"
    )


def draft_page(
    info: dict[str, Any],
    draft: Draft,
    events: list[dict[str, Any]],
    files: dict[str, tuple[str | None, str | None]],
    problem: str = "",
) -> str:
    building = draft.status == "building"
    actions = []
    if draft.status in ("written", "failed") or (draft.status == "built" and not draft.session_id):
        actions.append(
            f'<form class="inline" method="post" action="/owner/drafts/{e(draft.id)}/build">'
            '<button class="primary" type="submit">Build with Claude</button></form>'
        )
    if draft.status == "built" and draft.problems:
        # The label that folds a confirmation away cannot be disabled, so a draft whose checks
        # failed keeps a plain button.
        actions.append(
            f'<form class="inline" method="post" action="/owner/drafts/{e(draft.id)}/push">'
            '<button class="primary" type="submit" disabled>Push live</button></form>'
        )
    elif draft.status == "built":
        actions.append(
            confirm(
                f"/owner/drafts/{draft.id}/push",
                "Push live",
                "The draft's files go into your working tree and an owner update is queued. A "
                "live draft can no longer be changed or deleted here.",
                "Push this draft live",
                "primary",
            )
        )
    if draft.changed and draft.status in ("built", "failed"):
        actions.append(
            f'<form class="inline" method="post" action="/owner/drafts/{e(draft.id)}/check">'
            '<button type="submit">Check again</button></form>'
        )
    if not building and draft.status != "live":
        actions.append(
            confirm(
                f"/owner/drafts/{draft.id}/delete",
                "Delete draft",
                "The draft, the files built for it and its session log are deleted. They "
                "cannot be brought back.",
                "Delete this draft",
            )
        )
    revise = (
        f'<section><h2>Ask for changes</h2><form class="stack" method="post" action="/owner/drafts/{e(draft.id)}/revise">'
        '<label for="notes">What should change</label><textarea id="notes" name="notes" rows="5" required></textarea>'
        '<div><button type="submit">Send to the session</button></div></form></section>'
        if draft.session_id and draft.status in ("built", "failed")
        else ""
    )
    request = (
        f'<form class="stack" method="post" action="/owner/drafts/{e(draft.id)}/request">'
        f'<label for="title">Title</label><input id="title" name="title" value="{e(draft.title)}" required maxlength="120">'
        f'<label for="request">Request</label><textarea id="request" name="request" rows="8" required>{e(draft.request)}</textarea>'
        '<div><button type="submit">Save</button></div></form>'
        if draft.status in ("written", "failed")
        else f"<p><strong>{e(draft.title)}</strong></p><pre>{e(draft.request)}</pre>"
    )
    checks = (
        "<h2>Checks</h2>"
        + (
            "".join(f'<p class="notice notice--danger">{e(p[:3000])}</p>' for p in draft.problems)
            if draft.problems
            else '<p class="notice">The specs load, every criterion and bug has one validation test, and the tests typecheck and lint.</p>'
        )
        if draft.changed
        else ""
    )
    ignored = (
        f'<p class="muted">Left out, as a draft changes only the spec, its tests, the state types and fixtures: {e(", ".join(draft.ignored))}</p>'
        if draft.ignored
        else ""
    )
    log_lines = _event_rows(events)
    body = (
        f"<h1>{e(draft.title)}</h1>{alerts([problem] if problem else [])}<section>"
        + facts([
            ("Project", e(draft.project)), ("Kind", e(draft.kind)), ("Status", _status(draft)),
            ("Created", when(draft.created_at)), ("Updated", when(draft.updated_at)),
        ])
        + (f"<pre>{e(draft.message[:6000])}</pre>" if draft.message else "")
        + "</section>"
        + "".join(actions)
        + f"<section><h2>Request</h2>{request}</section>"
        + revise
        + checks
        + (f"<h2>Files</h2>{ignored}" + "".join(_file_block(draft, p, b, a) for p, (b, a) in files.items()) if files else "")
        + "<h2>Session</h2>"
        + (f'<ol class="log">{"".join(log_lines)}</ol>' if log_lines else '<p class="muted">Not built yet.</p>')
    )  # fmt: skip
    return layout(draft.title, body, OWNER, info["projects"], refresh=5 if building else None)
