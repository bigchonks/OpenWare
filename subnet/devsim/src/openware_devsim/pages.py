"""Server-rendered results pages. Every value goes through html.escape; styles use the SDK tokens."""

import json
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from html import escape
from typing import Any

from openware_devsim.theme import css
from openware_shared.pagestyle import BASE
from openware_shared.pagestyle import tone as status_tone
from openware_shared.spec import Spec

STYLE = (
    BASE
    + """
a{color:var(--openware-accent)}a:hover{color:var(--openware-accent-hover)}
a:focus-visible,button:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--openware-focus);outline-offset:2px}
header{display:flex;flex-wrap:wrap;gap:var(--openware-space-4);align-items:center;padding:var(--openware-space-3) var(--openware-space-6);background:var(--openware-surface);border-bottom:1px solid var(--openware-border)}
header strong{font-size:var(--openware-font-size-lg)}
header nav{display:flex;flex-wrap:wrap;gap:var(--openware-space-4);flex:1}
header form{margin:0}
main{max-width:1180px;margin:0 auto;padding:var(--openware-space-6)}
h1{font-size:var(--openware-font-size-2xl);line-height:var(--openware-line-height-tight);margin:0 0 var(--openware-space-4)}
h2{font-size:var(--openware-font-size-lg);margin:var(--openware-space-8) 0 var(--openware-space-3)}
section>h2:first-child{margin-top:0}
section{background:var(--openware-surface);border:1px solid var(--openware-border);border-radius:var(--openware-radius-large);padding:var(--openware-space-4) var(--openware-space-5);margin-bottom:var(--openware-space-4)}
pre{background:var(--openware-surface-sunken);border:1px solid var(--openware-border);border-radius:var(--openware-radius);padding:var(--openware-space-3);overflow-x:auto;max-height:480px;white-space:pre-wrap;word-break:break-word}
.add{color:var(--openware-success)}.del{color:var(--openware-danger)}.hunk{color:var(--openware-info)}
.notice{border-left:4px solid var(--openware-accent);background:var(--openware-accent-subtle);padding:var(--openware-space-3) var(--openware-space-4);border-radius:var(--openware-radius);margin-bottom:var(--openware-space-4)}
.notice--danger{border-left-color:var(--openware-danger);background:var(--openware-danger-subtle)}
form.inline{display:inline-flex;gap:var(--openware-space-2);align-items:center;flex-wrap:wrap;vertical-align:top;margin:0 var(--openware-space-2) var(--openware-space-2) 0}
details summary{cursor:pointer;margin:var(--openware-space-2) 0}
details.confirm{display:inline-block;vertical-align:top;margin:0 var(--openware-space-2) var(--openware-space-2) 0}
details.confirm>summary{display:inline-flex;align-items:center;height:var(--openware-control-height);margin:0;padding:0 var(--openware-space-4);border:1px solid var(--openware-border-strong);border-radius:var(--openware-radius);background:var(--openware-surface);color:var(--openware-text);font-weight:var(--openware-font-weight-medium);list-style:none}
details.confirm>summary::-webkit-details-marker{display:none}
details.confirm>summary:hover{background:var(--openware-surface-hover)}
details.confirm[open]>summary{background:var(--openware-surface-active)}
details.confirm form{display:grid;gap:var(--openware-space-2);justify-items:start;max-width:420px;margin:var(--openware-space-2) 0 0;padding:var(--openware-space-3);border:1px solid var(--openware-border);border-radius:var(--openware-radius);background:var(--openware-surface-sunken)}
details.confirm p{margin:0}
.filter{display:flex;flex-wrap:wrap;gap:var(--openware-space-2);margin:0 0 var(--openware-space-4)}
.filter a{padding:var(--openware-space-1) var(--openware-space-3);border:1px solid var(--openware-border-strong);border-radius:var(--openware-radius-full);background:var(--openware-surface);color:var(--openware-text);text-decoration:none;font-size:var(--openware-font-size-sm)}
.filter a:hover{background:var(--openware-surface-hover);color:var(--openware-text)}
.filter a[aria-current]{background:var(--openware-accent-fill);color:var(--openware-accent-fill-text);border-color:transparent}
textarea,select{width:100%;padding:var(--openware-space-2) var(--openware-space-3);border:1px solid var(--openware-border-strong);border-radius:var(--openware-radius);background:var(--openware-surface);color:var(--openware-text);font:inherit}
select{height:var(--openware-control-height);padding:0 var(--openware-space-3)}
textarea{font-family:var(--openware-font-mono);font-size:var(--openware-font-size-sm);resize:vertical}
textarea:focus-visible,select:focus-visible{outline:2px solid var(--openware-focus);outline-offset:2px}
form.stack{display:grid;gap:var(--openware-space-2);margin:0 0 var(--openware-space-3)}
form.stack input{width:100%}
ol.log{margin:0;padding-left:var(--openware-space-6);display:grid;gap:var(--openware-space-2);font-size:var(--openware-font-size-sm);white-space:pre-wrap;overflow-wrap:anywhere}
ol.log .owner{color:var(--openware-accent)}
.login{max-width:420px;margin:var(--openware-space-16) auto}
.login input{width:100%;margin:var(--openware-space-2) 0 var(--openware-space-4)}
@media (max-width:640px){main{padding:var(--openware-space-4)}header{padding:var(--openware-space-3) var(--openware-space-4)}header nav{order:3;flex-basis:100%}dl{grid-template-columns:1fr}dd{margin-bottom:var(--openware-space-2)}}
"""
)


@dataclass(frozen=True, slots=True)
class Viewer:
    kind: str
    name: str


OWNER = Viewer("owner", "owner")


def e(value: object) -> str:
    return escape("" if value is None else str(value))


def when(stamp: str | None) -> str:
    """An ISO time as "2026-01-01 12:00 UTC"."""
    if not stamp:
        return ""
    return e(f"{stamp[:10]} {stamp[11:16]} UTC") if len(stamp) >= 16 else e(stamp)


def short(commit: str | None) -> str:
    return f"<code>{e((commit or '')[:9])}</code>" if commit else '<span class="muted">none</span>'


def badge(status: str | None, tone: str | None = None) -> str:
    label = status or "none"
    if tone is None:
        tone = status_tone(label)
    return f'<span class="badge {tone}">{e(label)}</span>'


def number(value: float | int | None, digits: int = 2) -> str:
    return (
        "" if value is None else f"{value:.{digits}f}" if isinstance(value, float) else str(value)
    )


def table(
    headers: Sequence[str], rows: Iterable[Sequence[str]], numeric: frozenset[int] = frozenset()
) -> str:
    """`rows` hold HTML already escaped by the caller."""
    head = "".join(
        f'<th scope="col"{" class=number" if i in numeric else ""}>{e(h)}</th>'
        for i, h in enumerate(headers)
    )
    body = "".join(
        "<tr>"
        + "".join(
            f"<td{' class=number' if i in numeric else ''}>{cell}</td>"
            for i, cell in enumerate(row)
        )
        + "</tr>"
        for row in rows
    )
    if not body:
        body = f'<tr><td colspan="{len(headers)}" class="muted">Nothing yet</td></tr>'
    return f'<div class="table"><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>'


def facts(items: Sequence[tuple[str, str]]) -> str:
    return "<dl>" + "".join(f"<dt>{e(k)}</dt><dd>{v}</dd>" for k, v in items) + "</dl>"


def layout(
    title: str,
    body: str,
    viewer: Viewer | None = None,
    projects: Sequence[str] = (),
    refresh: int | None = None,
) -> str:
    nav = ""
    if viewer:
        links = [
            '<a href="/">Rounds</a>',
            *(f'<a href="/spec/{e(p)}">{e(p)} spec</a>' for p in projects),
        ]
        if viewer.kind == "owner":
            links += [
                '<a href="/owner/drafts">Drafts</a>',
                '<a href="/owner/credentials">Credentials</a>',
                '<a href="/owner">Owner</a>',
            ]
        logout = (
            '<form method="post" action="/logout"><button type="submit">Log out</button></form>'
        )
        nav = f'<nav aria-label="Main">{"".join(links)}</nav><span class="muted">{e(viewer.name)}</span>{logout}'
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        + (f'<meta http-equiv="refresh" content="{refresh}">' if refresh else "")
        + f"<title>{e(title)} · Dev sim</title><style>{css()}{STYLE}</style></head>"
        f"<body><header><strong>Dev sim</strong>{nav}</header><main>{body}</main></body></html>"
    )


def alerts(messages: Sequence[str]) -> str:
    return "".join(f'<p class="notice notice--danger" role="alert">{e(m)}</p>' for m in messages)


def confirm(
    action: str, label: str, consequence: str, go: str, tone: str = "danger", name: str = ""
) -> str:
    """The form of an action that cannot be taken back. The pages run no script, so the form stays
    folded behind `label` and says what the action does beside the button that runs it. `name`
    tells apart labels a page repeats, for someone who hears them and does not see their rows."""
    named = f' aria-label="{e(name)}"' if name else ""
    return (
        f'<details class="confirm"><summary{named}>{e(label)}</summary>'
        f'<form method="post" action="{e(action)}"><p>{e(consequence)}</p>'
        f'<button class="{e(tone)}" type="submit">{e(go)}</button></form></details>'
    )


def login_page(error: str = "") -> str:
    body = (
        '<section class="login"><h1>Sign in</h1>'
        "<p>Use your miner token or the owner token.</p>"
        f"{alerts([error] if error else [])}"
        '<form method="post" action="/login"><label for="token">Token</label>'
        '<input id="token" name="token" type="password" autocomplete="current-password" required>'
        '<button class="primary" type="submit">Sign in</button></form></section>'
    )
    return layout("Sign in", body)


def error_page(
    status: int, message: str, viewer: Viewer | None = None, projects: Sequence[str] = ()
) -> str:
    """What a page's address or a form could not be answered with, in the pages' own frame."""
    title = "Page not found" if status == 404 else "Something went wrong"
    back = '<a href="/">Back to Rounds</a>' if viewer else '<a href="/login">Sign in</a>'
    body = f"<h1>{title}</h1>{alerts([message])}<p>{back}</p>"
    return layout(title, body, viewer, projects)


SHARED = "shared"
"""Stands for the project in the address of a round every project shared."""


def round_name(project: str | None, number: int) -> str:
    """Each project numbers its rounds from 1; rounds every project shared keep their own numbers."""
    return f"Round {number}" if project else f"Shared round {number}"


def round_link(project: str | None, number: int) -> str:
    return f'<a href="/rounds/{e(project or SHARED)}/{number}">{round_name(project, number)}</a>'


def project_link(project: str | None) -> str:
    """The project's name, linking to its rounds."""
    return f'<a href="/?project={e(project)}">{e(project)}</a>' if project else "Every project"


def project_filter(projects: Sequence[str], selected: str | None, base: str = "/") -> str:
    """Links to the page at `base` for every project and for each one."""
    choices = [("All projects", base, selected is None)]
    choices += [(p, f"{base}?project={p}", p == selected) for p in projects]
    current = ' aria-current="page"'
    links = "".join(
        f'<a href="{e(href)}"{current if on else ""}>{e(label)}</a>' for label, href, on in choices
    )
    return f'<nav class="filter" aria-label="Project">{links}</nav>'


def _round_row(row: dict[str, Any], merges: dict[int, int], with_project: bool) -> list[str]:
    return [
        round_link(row["project"], row["number"]),
        *([project_link(row["project"])] if with_project else []),
        badge(row["status"]),
        short(row["base_commit"]),
        when(row["opens_at"]),
        when(row["closes_at"]),
        str(merges.get(row["id"], 0)),
    ]


def _current_row(project: str, row: dict[str, Any] | None) -> list[str]:
    if row is None:
        return [
            project_link(project),
            '<span class="muted">Opens once its base is tested</span>',
            "",
            "",
            "",
        ]
    closes = when(row["closes_at"]) if row["status"] == "open" else ""
    return [
        project_link(project),
        round_link(row["project"], row["number"]),
        badge(row["status"]),
        short(row["base_commit"]),
        closes,
    ]


REFRESH_SECONDS = 15
DIRECT_SHOWN = 20
REASON_SHOWN = 200


def _direct_row(row: dict[str, Any], with_project: bool) -> list[str]:
    reason = (row["reason"] or "").strip()
    return [
        f'<a href="/direct/{row["id"]}">#{row["id"]}</a>',
        *([project_link(row["project"])] if with_project else []),
        e(row["miner"]),
        badge(row["status"]),
        short(row["commit_sha"]),
        short(row["staging_after"]) if row["staging_after"] else "",
        when(row["pushed_at"]),
        e(reason[:REASON_SHOWN] + ("..." if len(reason) > REASON_SHOWN else "")),
    ]


def _direct_block(direct: Sequence[dict[str, Any]], with_project: bool) -> str:
    """The latest direct pushes; nothing on a sim that never had one."""
    if not direct:
        return ""
    headers = ["Push", *(["Project"] if with_project else []), "Miner", "Status", "Commit"]
    return "<h2>Direct merges</h2>" + table(
        [*headers, "Staging", "Pushed", "Reason"],
        [_direct_row(row, with_project) for row in direct[:DIRECT_SHOWN]],
    )


def direct_page(info: dict[str, Any], row: dict[str, Any], viewer: Viewer) -> str:
    title = f"Direct push #{row['id']}"
    reason = (row["reason"] or "").strip()
    body = (
        f"<h1>{e(title)}</h1><section>"
        + facts([
            ("Project", project_link(row["project"])),
            ("Miner", e(row["miner"])),
            ("Status", badge(row["status"])),
            ("Commit", short(row["commit_sha"])),
            ("Staging before", short(row["staging_before"])),
            ("Staging after", short(row["staging_after"])),
            ("Pushed", when(row["pushed_at"])),
            ("Finished", when(row["finished_at"])),
        ])
        + "</section>"
        + (f"<h2>Reason</h2><pre>{e(reason)}</pre>" if reason else "")
    )  # fmt: skip
    waiting = row["status"] in ("queued", "running")
    return layout(title, body, viewer, info["projects"], REFRESH_SECONDS if waiting else None)


def _while_evaluating(rounds: Iterable[dict[str, Any] | None]) -> int | None:
    """How often a page that shows these rounds loads itself again: only while one of them is
    being evaluated, which is when what it shows changes without anyone asking."""
    evaluating = any(row is not None and row["status"] == "evaluating" for row in rounds)
    return REFRESH_SECONDS if evaluating else None


def index_page(
    info: dict[str, Any],
    current: dict[str, dict[str, Any] | None],
    rounds: list[dict[str, Any]],
    merges: dict[int, int],
    viewer: Viewer,
    messages: Sequence[str],
    selected: str | None = None,
    direct: Sequence[dict[str, Any]] = (),
) -> str:
    """Each project has its own rounds: its latest round first, then the history, of every project
    or of the `selected` one. `direct` holds the latest direct pushes, newest first."""
    alert = alerts(messages)
    latest = {p: row for p, row in current.items() if selected in (None, p)}
    now_block = (
        "<section>"
        + facts([
            ("Git", f"<code>{e(info['git_url'])}</code>"),
            ("Push to", "<code>refs/heads/miners/&lt;miner&gt;/&lt;project&gt;</code>, while that project's round is open"),
            ("Direct merges", "<code>refs/heads/direct/&lt;miner&gt;/&lt;project&gt;</code>, at any time, for a miner the owner allows them"),
        ])
        + "</section>"
        + table(
            ["Project", "Latest round", "Status", "Base", "Closes"],
            [_current_row(project, row) for project, row in latest.items()],
        )
    )  # fmt: skip
    every = selected is None
    # The history holds rounds that are open and rounds that are over, so its heading names the
    # close without a tense; the latest-round table shows the time of open rounds only.
    headers = ["Round", *(["Project"] if every else []), "Status", "Base", "Opened", "Close"]
    rows = [_round_row(row, merges, every) for row in rounds]
    title = f"Rounds of {selected}" if selected else "Rounds"
    body = (
        f"<h1>{e(title)}</h1>{project_filter(info['projects'], selected)}{alert}{now_block}"
        + _direct_block(direct, every)
        + "<h2>History</h2>"
        + table([*headers, "Merges"], rows, frozenset({len(headers)}))
    )
    merging = any(row["status"] in ("queued", "running") for row in direct)
    refresh = REFRESH_SECONDS if merging else _while_evaluating(latest.values())
    return layout(title, body, viewer, info["projects"], refresh)


def round_page(
    info: dict[str, Any],
    row: dict[str, Any],
    submissions: list[dict[str, Any]],
    merges: list[dict[str, Any]],
    newly: dict[int, int],
    viewer: Viewer,
) -> str:
    merged = {m["submission_id"]: m for m in merges}
    lines = [
        [
            e(s["rank"] or ""),
            f'<a href="/submissions/{s["id"]}">#{s["id"]}</a>',
            e(s["miner"]),
            e(s["project"]),
            badge("merged" if s["id"] in merged else s["status"]),
            e(s["code"] or ""),
            str(newly.get(s["id"], 0)),
            number(s["value"]),
            number(s["score"], 3),
            winner_badge(s),
            str(s["changed_lines"]),
            when(s["pushed_at"]),
        ]
        for s in submissions
    ]
    winners = [
        f'<li>{e(m["project"])}: submission <a href="/submissions/{m["submission_id"]}">#{m["submission_id"]}</a>, staging {short(m["staging_after"])}</li>'
        for m in merges
    ]
    title = round_name(row["project"], row["number"])
    heading = f"{title} of {e(row['project'])}" if row["project"] else title
    closes = "Closes" if row["status"] == "open" else "Closed"
    body = (
        f"<h1>{heading}</h1><section>"
        + facts([("Project", project_link(row["project"])), ("Status", badge(row["status"])), ("Base", short(row["base_commit"])), ("Opened", when(row["opens_at"])), (closes, when(row["closes_at"])), ("Finished", when(row["finished_at"]))])
        + "</section><h2>Submissions</h2>"
        + table(["Rank", "Submission", "Miner", "Project", "Status", "Code", "Features and bugs", "Value", "Score", "Winner check", "Changed lines", "Pushed"], lines, frozenset({6, 7, 8, 10}))
        + "<h2>Winners</h2>"
        + (f"<section><ul>{''.join(winners)}</ul></section>" if winners else '<p class="muted">No merge this round.</p>')
    )  # fmt: skip
    return layout(title, body, viewer, info["projects"], _while_evaluating([row]))


def _gate_rows(report: dict[str, Any], submission_id: int, logs: set[str]) -> list[list[str]]:
    rows = []
    for gate in report.get("gates", []):
        message = (gate.get("message") or "").strip().splitlines()
        log = (
            f'<a href="/api/submissions/{submission_id}/logs/{e(gate["name"])}">log</a>'
            if gate["name"] in logs
            else ""
        )
        rows.append(
            [
                e(gate["name"]),
                badge(gate["status"]),
                number(gate.get("seconds"), 1),
                e(gate.get("code", "")),
                e(message[0] if message else ""),
                log,
            ]
        )
    return rows


def _change(test: dict[str, Any]) -> int:
    """0 for a newly passing test, 1 for one that stopped passing, 2 for one that did not change."""
    if test["candidate"] == "passed" and test["base"] != "passed":
        return 0
    return 1 if test["base"] == "passed" and test["candidate"] != "passed" else 2


def _criteria_row(test: dict[str, Any], spec: Spec | None) -> list[str]:
    spec_id = test.get("spec_id")
    feature = spec.feature_of(spec_id) if spec and spec_id else None
    error = (
        f"<details><summary>First error</summary><pre>{e(test['error'])}</pre></details>"
        if test.get("error")
        else ""
    )
    flaky = ' <span class="badge warn">passed on a second run</span>' if test.get("flaky") else ""
    return [
        e(spec_id or ""), e(feature.priority if feature else ""), f"<code>{e(test['file'])}</code><br>{e(test['title'])}{flaky}{error}",
        badge(test["base"]), badge(test["candidate"]), "yes" if _change(test) == 0 and spec_id else "",
    ]  # fmt: skip


CRITERIA_HEADERS = ["Spec id", "Priority", "Test", "Base", "Candidate", "Newly passing"]


def _criteria_tables(report: dict[str, Any], spec: Spec | None) -> str:
    """Newly passing tests first, then tests that stopped passing; unchanged ones fold away."""
    tests = sorted(report.get("tests", []), key=_change)
    changed = [_criteria_row(t, spec) for t in tests if _change(t) < 2]
    same = [_criteria_row(t, spec) for t in tests if _change(t) == 2]
    folded = (
        f"<details><summary>{len(same)} tests with the same result on the base and the "
        f"candidate</summary>{table(CRITERIA_HEADERS, same, frozenset({1}))}</details>"
        if same
        else ""
    )
    return table(CRITERIA_HEADERS, changed, frozenset({1})) + folded


def _score_block(report: dict[str, Any], submission: dict[str, Any]) -> str:
    score = report.get("score")
    if not score:
        return '<p class="muted">No score: a gate failed or the check did not finish.</p>'
    parts = score["components"]
    details = score["details"]
    new_axe = details.get("new_axe", [])
    axe = "".join(
        f"<li><code>{e(rule)}</code> on <code>{e(target)}</code></li>" for rule, target in new_axe
    )
    # Validation scored accessibility once; the winner check covers it now, and only reports
    # from before have the component.
    accessibility = (
        [("Accessibility", f"{number(parts.get('accessibility'))} ({len(new_axe)} new violations)" + (f"<ul>{axe}</ul>" if axe else ""))]
        if "accessibility" in parts or new_axe
        else []
    )  # fmt: skip
    proof = "".join(
        f"<li>{e(target)}: {e(', '.join(tests) or 'no proving test')}</li>"
        for target, tests in details.get("proving_tests", {}).items()
    )
    complexity = details.get("complexity")
    complexity = complexity if isinstance(complexity, dict) else {}
    duplicated = details.get("duplicated_lines", [0, 0])
    over = "".join(f"<li><code>{e(item)}</code></li>" for item in complexity.get("over_limit", []))
    completed = ", ".join(f"{e(f['id'])} ({number(f['value'])})" for f in score.get("features", []))
    fixed = ", ".join(f"{e(b['id'])} ({number(b['value'])})" for b in score.get("bugs", []))
    incomplete = "".join(
        f"<li>{e(f['id'])}: {f['passing']} of {f['total']} criteria pass; failing "
        f"{e(', '.join(f['failing']))}</li>"
        for f in details.get("incomplete_features", [])
    )
    waiting = "".join(
        f"<li>{e(f['id'])}: waiting on {e(', '.join(f['waiting_on']))}</li>"
        for f in details.get("waiting_features", [])
    )
    return "<section>" + facts([
        ("Completed features", completed or "none"),
        ("Fixed bugs", fixed or "none"),
        *([("Not complete, worth nothing yet", f"<ul>{incomplete}</ul>")] if incomplete else []),
        *([("Complete, but worth nothing until what it depends on is complete", f"<ul>{waiting}</ul>")] if waiting else []),
        ("Value of completed features and fixed bugs (V)", number(score["raw_value"])),
        ("Complexity", f"{number(parts.get('complexity'))} ({len(complexity.get('over_limit', []))} of {e(complexity.get('changed_functions', 0))} changed functions over cognitive complexity {e(complexity.get('limit', ''))})" + (f"<ul>{over}</ul>" if over else "")),
        ("Duplicated lines", f"{e(duplicated[0])} to {e(duplicated[1])} (the ratchet refuses any increase)"),
        *accessibility,
        # Reports from before the miner's own tests stopped counting have the component.
        *([("Tests", f"{number(parts.get('tests'))}" + (f"<ul>{proof}</ul>" if proof else ""))] if "tests" in parts else []),
        ("Quality factor", number(score["quality"])),
        ("Value", number(score["value"])),
        ("Score", number(score["score"], 3)),
        ("Tie-break", f"{score['changed_lines']} changed lines, pushed {when(submission['pushed_at'])}"),
    ]) + "</section>"  # fmt: skip


def diff_html(diff: str, limit: int = 400_000) -> str:
    lines = []
    for line in diff[:limit].splitlines():
        tone = (
            "hunk"
            if line.startswith("@@")
            else "add"
            if line.startswith("+") and not line.startswith("+++")
            else "del"
            if line.startswith("-") and not line.startswith("---")
            else ""
        )
        lines.append(f'<span class="{tone}">{e(line)}</span>' if tone else e(line))
    cut = "\n... (cut)" if len(diff) > limit else ""
    return f"<pre>{chr(10).join(lines)}{cut}</pre>"


def submission_page(
    info: dict[str, Any],
    submission: dict[str, Any],
    report: dict[str, Any],
    diff: str,
    logs: dict[str, str],
    spec: Spec | None,
    viewer: Viewer,
    winner: dict[str, Any] | None = None,
) -> str:
    error = report.get("error")
    alert = (
        f'<div class="notice notice--danger" role="alert"><strong>{e(error["code"])}</strong><pre>{e(error["message"][:6000])}</pre></div>'
        if error
        else ""
    )
    log_blocks = "".join(
        f"<details><summary>{e(name)}</summary><pre>{e(text[-60_000:])}</pre></details>"
        for name, text in logs.items()
    )
    body = (
        f"<h1>Submission #{submission['id']}</h1>{alert}<section>"
        + facts(
            [
                ("Miner", e(submission["miner"])),
                ("Project", e(submission["project"])),
                ("Round", round_link(submission["round_project"], submission["round_number"])),
                ("Commit", short(submission["commit_sha"])),
                ("Base", short(report.get("base_commit"))),
                ("Rebased onto", short(submission["rebased_onto"])),
                ("Status", badge("merged" if submission["merged"] else submission["status"])),
                ("Rank", e(submission["rank"] or "")),
            ]
        )
        + "</section><h2>Gates</h2>"
        + table(
            ["Gate", "Result", "Seconds", "Code", "Message", "Log"],
            _gate_rows(report, submission["id"], set(logs)),
            frozenset({2}),
        )
        + "<h2>Criteria and tests</h2>"
        + _criteria_tables(report, spec)
        + "<h2>Score</h2>"
        + _score_block(report, submission)
        + _winner_block(winner)
        + "<h2>Logs</h2>"
        + (log_blocks or '<p class="muted">No logs.</p>')
        + "<h2>Diff</h2>"
        + (diff_html(diff) if diff else '<p class="muted">No diff.</p>')
    )
    return layout(f"Submission {submission['id']}", body, viewer, info["projects"])


SEVERITY_TONE = {"critical": "bad", "high": "bad", "medium": "warn", "low": "info"}


def winner_badge(submission: dict[str, Any]) -> str:
    status = submission.get("winner_status")
    if not status:
        return ""
    if status != "failed":
        return badge(status)
    severity = submission.get("winner_severity") or ""
    return badge(f"{severity} issue, -{number(submission.get('penalty') or 0.0)}", "bad")


def _winner_block(winner: dict[str, Any] | None) -> str:
    """The owner's winner check: run on a round's best submission before it merges."""
    if winner is None:
        return ""
    issues = [
        [
            badge(i["severity"], SEVERITY_TONE.get(i["severity"], "")),
            e(i["kind"]),
            f"<pre>{e(i['detail'][:2000])}</pre>",
        ]
        for i in winner.get("issues", [])
    ]
    failed = [
        [
            e(t["title"]),
            e(t["browser"]),
            e(t["file"]),
            f"<pre>{e((t.get('error') or '')[:1500])}</pre>",
        ]
        for t in winner.get("tests", [])
        if t["outcome"] == "failed"
    ]
    message = f"<pre>{e(winner['message'][-4000:])}</pre>" if winner.get("message") else ""
    review = winner.get("security_review")
    findings = review_findings(review)
    return (
        "<h2>Winner check</h2><section>"
        + facts([
            ("Result", badge(winner["status"])),
            ("Worst issue", e(winner.get("severity") or "none")),
            ("Penalty", number(float(winner.get("penalty") or 0.0))),
            ("Staging", short(winner.get("staging"))),
            ("Checks", e(winner.get("checks", 0))),
            *([("Security review", review_text(review))] if review else []),
        ])
        + message
        + "</section>"
        + (table(["Severity", "Kind", "Detail"], issues) if issues else "")
        + (f"<h2>Security review findings</h2>{table(['Severity', 'File', 'Finding'], findings)}" if findings else "")
        + (f"<details><summary>{len(failed)} failing tests</summary>" + table(["Test", "Browser", "File", "Error"], failed) + "</details>" if failed else "")
    )  # fmt: skip


def review_text(review: dict[str, Any]) -> str:
    """What an AI security review of a winner check came to."""
    status = str(review.get("status") or "")
    if status == "skipped":
        return f'<span class="muted">{e(review.get("reason"))}</span>'
    if status == "error":
        return f"{badge('error')} {e(review.get('reason'))}"
    count = len(review.get("findings") or [])
    found = (
        "High or critical findings: the change is held back."
        if status == "failed"
        else f"No high or critical finding. Lesser findings: {count}."
        if count
        else "No findings."
    )
    return f"{badge(status)} Reviewed by {e(review.get('model'))}. {found}"


def review_findings(review: dict[str, Any] | None) -> list[list[str]]:
    """An AI security review's findings, worst first, as table rows."""
    order = list(SEVERITY_TONE)
    findings = sorted(
        (review or {}).get("findings") or [],
        key=lambda f: order.index(f["severity"]) if f.get("severity") in order else len(order),
    )
    return [
        [
            badge(f.get("severity"), SEVERITY_TONE.get(f.get("severity", ""), "")),
            f"<code>{e(f.get('file'))}</code>",
            e(f.get("summary")),
        ]
        for f in findings
    ]


@dataclass(frozen=True, slots=True)
class SpecState:
    met: dict[str, str]
    """passed or failed per criterion and bug id on the base."""
    base: str | None
    feature_base: float


def spec_page(info: dict[str, Any], spec: Spec, current: SpecState, viewer: Viewer) -> str:
    met = current.met

    def state(item: str) -> str:
        outcome = met.get(item)
        if outcome is None:
            return badge("no test", "warn")
        return badge("met", "good") if outcome == "passed" else badge("open", "")

    blocks = []
    passed = {item for item, outcome in met.items() if outcome == "passed"}
    for feature in spec.by_priority():
        controls = "".join(
            f"<li><code>{e(c.role)}</code> {e(' > '.join([*c.menu, c.name]))}"
            + (f" runs <code>{e(c.command)}</code>" if c.command else "")
            + (f" in the {e(c.dialog)} dialog" if c.dialog else "")
            + (f' <span class="muted">({e(c.note)})</span>' if c.note else "")
            + "</li>"
            for c in feature.controls
        )
        commands = "".join(
            f"<li><code>{e(c.id)}</code> {e(c.summary)}"
            + (f" ({e(', '.join(arg.text() for arg in c.args))})" if c.args else "")
            + (f" <kbd>{e(', '.join(c.shortcut))}</kbd>" if c.shortcut else "")
            + "</li>"
            for c in feature.commands
        )
        complete = feature.complete(passed)
        value = number(feature.value(current.feature_base))
        waiting = spec.waiting_on(feature, passed)
        depends = (
            f"<p>Depends on {e(', '.join(feature.depends_on))}"
            + (
                f"; waiting on {e(', '.join(waiting))}, so worth nothing until then."
                if waiting
                else ", all complete."
            )
            + "</p>"
            if feature.depends_on
            else ""
        )
        rows = [[e(c.id), state(c.id), e(c.given), e(c.when), e(c.then)] for c in feature.criteria]
        blocks.append(
            f"<section><h2>Priority {feature.priority}: {e(feature.summary)} <code>{e(feature.id)}</code></h2>"
            + f"<p>{badge('complete', 'good') if complete else badge('open', '')} Worth {value} "
            + "once every criterion is met.</p>"
            + depends
            + (
                f"<details><summary>Commands the validation tests run</summary><ul>{commands}</ul></details>"
                if commands
                else ""
            )
            + (
                f"<details><summary>Controls</summary><ul>{controls}</ul></details>"
                if controls
                else ""
            )
            + table(["Criterion", "State", "Given", "When", "Then"], rows)
            + "</section>"
        )
    bug_rows = [[e(b.id), state(b.id), e(b.severity), e(b.summary)] for b in spec.bugs]
    interface = "".join(f"<li>{e(line)}</li>" for line in spec.interface)
    body = (
        f"<h1>{e(spec.project)} spec</h1><p>Met or open on the current base {short(current.base)}. "
        "Features are in priority groups, 1 the most important. A feature counts, with its worth, "
        "once every one of its criteria is met and every feature it depends on is complete; the "
        "value of a submission decides which one wins.</p>"
        + (
            f"<section><h2>How the tool fits together</h2><ul>{interface}</ul></section>"
            if interface
            else ""
        )
        + "".join(blocks)
        + "<h2>Bugs</h2>"
        + table(["Bug", "State", "Severity", "Summary"], bug_rows)
    )
    return layout(f"{spec.project} spec", body, viewer, info["projects"])


@dataclass(frozen=True, slots=True)
class OwnerJobs:
    """The owner update and the republish the owner queued: whether one is still to run or
    running, and when the last one ended."""

    updating: bool = False
    retire: Sequence[str] = ()
    """The tests a waiting update deletes."""
    reset: Sequence[str] = ()
    """The tool directories a waiting update puts back."""
    republishing: bool = False
    updated_at: str = ""
    republished_at: str = ""


def _jobs_block(jobs: OwnerJobs) -> tuple[str, str]:
    """What is queued, as notices, and when each kind last ended, as a line under the actions."""
    queued = []
    if jobs.updating:
        text = (
            "An owner update is queued. Staging takes it once the worker is free and its "
            "checks pass."
        )
        if jobs.retire:
            text += f" It deletes {', '.join(jobs.retire)}."
        if jobs.reset:
            text += f" It puts {', '.join(jobs.reset)} back to your copy."
        queued.append(text)
    if jobs.republishing:
        queued.append("Republishing the releases is queued.")
    ended = [
        f"The last {name} ended {when(stamp)}."
        for name, stamp in (
            ("owner update", jobs.updated_at),
            ("queued republish", jobs.republished_at),
        )
        if stamp
    ]
    return (
        "".join(f'<p class="notice" role="status">{e(text)}</p>' for text in queued),
        f'<p class="muted">{" ".join(ended)}</p>' if ended else "",
    )


API_STYLES = {
    "openai": "OpenAI-compatible: chat completions",
    "anthropic": "Anthropic-compatible: Messages API",
}
SETTINGS_EXAMPLE = '{"temperature": 0}'


def _model_block(model: Mapping[str, Any], posted: Mapping[str, str] | None) -> str:
    """The AI model of the security reviews: what is set, and the form that checks and saves one.
    `posted` holds what a refused form sent, so it is not typed again; never the key."""
    on = bool(model.get("configured"))
    settings = model.get("settings") or {}
    values = posted or {
        "api": str(model.get("api") or "openai"),
        "url": str(model.get("url") or ""),
        "model": str(model.get("model") or "") if on else "",
        "settings": json.dumps(settings) if settings else "",
    }
    key_ending = str(model.get("key_ending") or "")
    shown = (
        facts([
            ("Endpoint style", e(API_STYLES.get(str(model.get("api")), model.get("api")))),
            ("Endpoint URL", f"<code>{e(model['url'])}</code>" if model.get("url") else "Anthropic's API"),
            ("Model", e(model.get("model"))),
            ("API key", f"Saved, ending in <code>{e(key_ending)}</code>" if key_ending else "Saved" if model.get("key_set") else "None"),
            ("Request settings", f"<code>{e(json.dumps(settings))}</code>" if settings else "None"),
        ])
        if on
        else "<p>No AI model is set, so winner checks are not reviewed.</p>"
    )  # fmt: skip
    hint = (
        f"Saved, ending in {key_ending}. Leave empty to keep it."
        if key_ending
        else "Saved. Leave empty to keep it."
        if model.get("key_set")
        else ""
    )
    options = "".join(
        f'<option value="{value}"{" selected" if values.get("api") == value else ""}>{label}</option>'
        for value, label in API_STYLES.items()
    )
    remove = (
        confirm(
            "/owner/model/remove",
            "Remove model",
            "The model and its API key are deleted from this server. Winner checks are not "
            "reviewed until a model is set again.",
            "Remove model",
        )
        if on or model.get("key_set")
        else ""
    )
    return (
        "<h2>AI security review</h2><section>"
        "<p>Once the rest of a winner check passed, a model reviews the winner's change against "
        "<code>product/audit-rubric.md</code>. A high or critical finding fails the winner check. "
        "Check and save sends the model one short request and saves it only if it answers. The "
        "API key stays on this server and is not shown again.</p>"
        f"{shown}"
        '<form class="stack" method="post" action="/owner/model">'
        f'<label for="model-api">Endpoint style</label><select id="model-api" name="api">{options}</select>'
        '<label for="model-url">Endpoint URL</label>'
        f'<input id="model-url" name="url" value="{e(values.get("url"))}" placeholder="https://api.example.com/v1" autocomplete="off" spellcheck="false" aria-describedby="model-url-hint">'
        '<p id="model-url-hint" class="muted">The part before <code>/chat/completions</code> or '
        "<code>/v1/messages</code>. Leave it empty with the Anthropic style for Anthropic's own API.</p>"
        '<label for="model-name">Model</label>'
        f'<input id="model-name" name="model" value="{e(values.get("model"))}" autocomplete="off" spellcheck="false" required>'
        '<label for="model-key">API key</label>'
        f'<input id="model-key" name="api_key" type="password" autocomplete="new-password" spellcheck="false" placeholder="{e(hint)}">'
        '<label for="model-settings">Request settings, as JSON (optional)</label>'
        f'<textarea id="model-settings" name="settings" rows="2" spellcheck="false" placeholder="{e(SETTINGS_EXAMPLE)}">{e(values.get("settings"))}</textarea>'
        '<div><button class="primary" type="submit">Check and save</button></div></form>'
        f"{remove}</section>"
    )  # fmt: skip


def owner_page(
    info: dict[str, Any],
    miners: list[dict[str, Any]],
    full_tests: list[dict[str, Any]],
    releases: dict[str, Any],
    issued: tuple[str, str] | None,
    messages: Sequence[str],
    problem: str = "",
    jobs: OwnerJobs | None = None,
    model: Mapping[str, Any] | None = None,
    posted: Mapping[str, str] | None = None,
) -> str:
    """`model` is the AI model as a page may show it (`store.public`), and `posted` what a refused
    model form sent."""
    issued_block = (
        f'<div class="notice" role="status">Token for <strong>{e(issued[0])}</strong>, shown once: <code>{e(issued[1])}</code></div>'
        if issued
        else ""
    )
    alert = alerts([*messages, problem] if problem else messages)
    queued, ended = _jobs_block(jobs or OwnerJobs())

    def revoke(name: str) -> str:
        return confirm(
            f"/owner/miners/{name}/revoke",
            "Revoke",
            f"The token and the page sessions of {name} stop working at once. Adding the name "
            "again gives it a new token.",
            f"Revoke {name}",
            name=f"Revoke {name}",
        )

    def direct(miner: dict[str, Any]) -> str:
        name, on = miner["name"], bool(miner["direct"])
        if on:
            go, text = (
                "Stop direct merges",
                (
                    f"Pushes of {name} to its direct refs are refused from now on. One already "
                    "queued still merges."
                ),
            )
        else:
            go, text = (
                "Allow direct merges",
                (
                    f"Pushes of {name} to refs/heads/direct/{name}/<project> merge into staging at "
                    "once, with no round, no check and no winner check. A push has to keep to its "
                    "project's tool directory and to build."
                ),
            )
        return confirm(
            f"/owner/miners/{name}/direct?on={0 if on else 1}", go, text, go,
            "danger" if not on else "", name=f"{go} for {name}",
        )  # fmt: skip

    miner_rows = [
        [e(m["name"]), when(m["created_at"]), badge("revoked") if m["revoked_at"] else badge("active"),
         "" if m["revoked_at"] else badge("allowed", "warn") if m["direct"] else '<span class="muted">off</span>',
         "" if m["revoked_at"] else direct(m) + revoke(m["name"])]
        for m in miners
    ]  # fmt: skip
    full_test_rows = [
        [
            e(t["id"]),
            badge(t["status"]),
            short(t["commit_sha"]),
            when(t["queued_at"]),
            when(t["finished_at"]),
            e((t["message"] or "")[:300]),
        ]
        for t in full_tests
    ]
    release_rows = [
        [e(env), e(item.get("commit", "")[:9]), e(item.get("builds", ""))]
        for env, item in releases.items()
    ]
    body = (
        f"<h1>Owner</h1>{alert}{issued_block}{queued}"
        "<section><h2>Actions</h2>"
        '<form class="inline" method="post" action="/owner/republish"><button type="submit">Republish releases</button></form>'
        + confirm(
            "/owner/close",
            "Close the open rounds",
            "Every project's open round closes now, with the submissions pushed so far. A "
            "closed round does not open again.",
            "Close the rounds now",
        )
        + '<form class="inline" method="post" action="/owner/update"><label for="retire">Tests to retire</label>'
        '<input id="retire" name="retire" placeholder="tools/&lt;tool&gt;/tests/e2e/...spec.ts">'
        '<button type="submit">Queue an owner update</button></form>'
        f"{ended}</section><h2>Miners</h2>"
        '<form class="inline" method="post" action="/owner/miners"><label for="name">New miner</label>'
        '<input id="name" name="name" required pattern="[a-z0-9][a-z0-9_-]{0,39}">'
        '<label><input type="checkbox" name="direct" value="1"> Direct merges</label>'
        '<button class="primary" type="submit">Add</button></form>'
        + table(["Miner", "Added", "State", "Direct merges", "Actions"], miner_rows)
        + "<h2>Full tests</h2><section>"
        "<p>The full test runs every check, the repository's own checks and each project's "
        "browser tests in Chromium, Firefox and WebKit on a clean build of staging, which the "
        "site shows. It reports what it finds and changes nothing.</p>"
        '<form class="inline" method="post" action="/owner/full-test">'
        '<button class="primary" type="submit">Run the full test</button></form></section>'
        + table(["Id", "Status", "Commit", "Queued", "Finished", "Message"], full_test_rows)
        + _model_block(model or {}, posted)
        + "<h2>On the site</h2>"
        + table(["Site", "Commit", "Sim builds"], release_rows)
    )
    return layout("Owner", body, OWNER, info["projects"])
