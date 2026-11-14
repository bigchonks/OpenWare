"""Server-rendered results pages. Every value goes through html.escape; styles use the SDK tokens."""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from html import escape
from typing import Any

from suite_devsim.theme import css
from suite_shared.spec import Spec

STYLE = """
*{box-sizing:border-box}
body{margin:0;background:var(--suite-bg);color:var(--suite-text);font:var(--suite-font-size-md)/var(--suite-line-height) var(--suite-font-sans)}
a{color:var(--suite-accent)}a:hover{color:var(--suite-accent-hover)}
a:focus-visible,button:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--suite-focus);outline-offset:2px}
header{display:flex;flex-wrap:wrap;gap:var(--suite-space-4);align-items:center;padding:var(--suite-space-3) var(--suite-space-6);background:var(--suite-surface);border-bottom:1px solid var(--suite-border)}
header strong{font-size:var(--suite-font-size-lg)}
header nav{display:flex;flex-wrap:wrap;gap:var(--suite-space-4);flex:1}
header form{margin:0}
main{max-width:1180px;margin:0 auto;padding:var(--suite-space-6)}
h1{font-size:var(--suite-font-size-2xl);line-height:var(--suite-line-height-tight);margin:0 0 var(--suite-space-4)}
h2{font-size:var(--suite-font-size-lg);margin:var(--suite-space-8) 0 var(--suite-space-3)}
section>h2:first-child{margin-top:0}
section{background:var(--suite-surface);border:1px solid var(--suite-border);border-radius:var(--suite-radius-large);padding:var(--suite-space-4) var(--suite-space-5);margin-bottom:var(--suite-space-4)}
dl{display:grid;grid-template-columns:max-content 1fr;gap:var(--suite-space-1) var(--suite-space-4);margin:0}
dt{color:var(--suite-text-muted)}dd{margin:0;min-width:0;overflow-wrap:anywhere}
.table{overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:var(--suite-font-size-sm)}
th,td{text-align:left;padding:var(--suite-space-2) var(--suite-space-3);border-bottom:1px solid var(--suite-border);vertical-align:top}
th{color:var(--suite-text-muted);font-weight:var(--suite-font-weight-medium)}
td.number,th.number{text-align:right;font-variant-numeric:tabular-nums}
code,pre{font-family:var(--suite-font-mono);font-size:var(--suite-font-size-sm)}
pre{background:var(--suite-surface-sunken);border:1px solid var(--suite-border);border-radius:var(--suite-radius);padding:var(--suite-space-3);overflow-x:auto;max-height:480px;white-space:pre-wrap;word-break:break-word}
.badge{display:inline-block;padding:0 var(--suite-space-2);border-radius:var(--suite-radius-full);font-size:var(--suite-font-size-xs);font-weight:var(--suite-font-weight-medium);background:var(--suite-surface-sunken);color:var(--suite-text-muted);border:1px solid var(--suite-border)}
.good{background:var(--suite-success-subtle);color:var(--suite-success);border-color:transparent}
.bad{background:var(--suite-danger-subtle);color:var(--suite-danger);border-color:transparent}
.warn{background:var(--suite-warning-subtle);color:var(--suite-warning);border-color:transparent}
.info{background:var(--suite-info-subtle);color:var(--suite-info);border-color:transparent}
.muted{color:var(--suite-text-muted)}
.add{color:var(--suite-success)}.del{color:var(--suite-danger)}.hunk{color:var(--suite-info)}
.notice{border-left:4px solid var(--suite-accent);background:var(--suite-accent-subtle);padding:var(--suite-space-3) var(--suite-space-4);border-radius:var(--suite-radius);margin-bottom:var(--suite-space-4)}
.error{border-left-color:var(--suite-danger);background:var(--suite-danger-subtle)}
form.inline{display:inline-flex;gap:var(--suite-space-2);align-items:center;flex-wrap:wrap;margin:0 var(--suite-space-2) var(--suite-space-2) 0}
input{height:var(--suite-control-height);padding:0 var(--suite-space-3);border:1px solid var(--suite-border-strong);border-radius:var(--suite-radius);background:var(--suite-surface);color:var(--suite-text);font:inherit}
button{height:var(--suite-control-height);padding:0 var(--suite-space-4);border:1px solid transparent;border-radius:var(--suite-radius);background:var(--suite-accent-fill);color:var(--suite-accent-fill-text);font:inherit;font-weight:var(--suite-font-weight-medium);cursor:pointer}
button:hover{background:var(--suite-accent-fill-hover)}
button.secondary{background:var(--suite-surface);color:var(--suite-text);border-color:var(--suite-border-strong)}
button.secondary:hover{background:var(--suite-surface-hover)}
button.danger{background:var(--suite-danger-fill);color:var(--suite-danger-fill-text)}
details summary{cursor:pointer;margin:var(--suite-space-2) 0}
.filter{display:flex;flex-wrap:wrap;gap:var(--suite-space-2);margin:0 0 var(--suite-space-4)}
.filter a{padding:var(--suite-space-1) var(--suite-space-3);border:1px solid var(--suite-border-strong);border-radius:var(--suite-radius-full);background:var(--suite-surface);color:var(--suite-text);text-decoration:none;font-size:var(--suite-font-size-sm)}
.filter a:hover{background:var(--suite-surface-hover);color:var(--suite-text)}
.filter a[aria-current]{background:var(--suite-accent-fill);color:var(--suite-accent-fill-text);border-color:transparent}
textarea,select{width:100%;padding:var(--suite-space-2) var(--suite-space-3);border:1px solid var(--suite-border-strong);border-radius:var(--suite-radius);background:var(--suite-surface);color:var(--suite-text);font:inherit}
select{height:var(--suite-control-height);padding:0 var(--suite-space-3)}
textarea{font-family:var(--suite-font-mono);font-size:var(--suite-font-size-sm);resize:vertical}
textarea:focus-visible,select:focus-visible{outline:2px solid var(--suite-focus);outline-offset:2px}
form.stack{display:grid;gap:var(--suite-space-2);margin:0 0 var(--suite-space-3)}
form.stack input{width:100%}
ol.log{margin:0;padding-left:var(--suite-space-6);display:grid;gap:var(--suite-space-2);font-size:var(--suite-font-size-sm);white-space:pre-wrap;overflow-wrap:anywhere}
ol.log .owner{color:var(--suite-accent)}
.login{max-width:420px;margin:var(--suite-space-16) auto}
.login input{width:100%;margin:var(--suite-space-2) 0 var(--suite-space-4)}
@media (max-width:640px){main{padding:var(--suite-space-4)}header{padding:var(--suite-space-3) var(--suite-space-4)}header nav{order:3;flex-basis:100%}dl{grid-template-columns:1fr}dd{margin-bottom:var(--suite-space-2)}}
"""


@dataclass(frozen=True, slots=True)
class Viewer:
    kind: str
    name: str


OWNER = Viewer("owner", "owner")
GOOD = {"passed", "scored", "done", "open", "merged"}
BAD = {"failed", "error"}
WARN = {"evaluating", "running", "queued", "missing"}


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
        tone = (
            "good" if label in GOOD else "bad" if label in BAD else "warn" if label in WARN else ""
        )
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
            links += ['<a href="/owner/drafts">Drafts</a>', '<a href="/owner">Owner</a>']
        logout = '<form method="post" action="/logout"><button class="secondary" type="submit">Log out</button></form>'
        nav = f'<nav aria-label="Main">{"".join(links)}</nav><span class="muted">{e(viewer.name)}</span>{logout}'
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        + (f'<meta http-equiv="refresh" content="{refresh}">' if refresh else "")
        + f"<title>{e(title)} | Dev sim</title><style>{css()}{STYLE}</style></head>"
        f"<body><header><strong>Dev sim</strong>{nav}</header><main>{body}</main></body></html>"
    )


def login_page(error: str = "") -> str:
    notice = f'<p class="notice error" role="alert">{e(error)}</p>' if error else ""
    body = (
        '<section class="login"><h1>Sign in</h1>'
        "<p>Use your miner token or the owner token.</p>"
        f"{notice}"
        '<form method="post" action="/login"><label for="token">Key</label>'
        '<input id="token" name="token" type="password" autocomplete="current-password" required>'
        '<button type="submit">Sign in</button></form></section>'
    )
    return layout("Sign in", body)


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


def project_filter(projects: Sequence[str], selected: str | None) -> str:
    choices = [("All projects", "/", selected is None)]
    choices += [(p, f"/?project={p}", p == selected) for p in projects]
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


def alerts(messages: Sequence[str]) -> str:
    return "".join(f'<p class="notice error" role="alert">{e(m)}</p>' for m in messages)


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


def index_page(
    info: dict[str, Any],
    current: dict[str, dict[str, Any] | None],
    rounds: list[dict[str, Any]],
    merges: dict[int, int],
    viewer: Viewer,
    messages: Sequence[str],
    selected: str | None = None,
) -> str:
    """Each project has its own rounds: its latest round first, then the history, of every project
    or of the `selected` one."""
    alert = alerts(messages)
    latest = {p: row for p, row in current.items() if selected in (None, p)}
    now_block = (
        "<section>"
        + facts([
            ("Git", f"<code>{e(info['git_url'])}</code>"),
            ("Push to", "<code>refs/heads/miners/&lt;miner&gt;/&lt;project&gt;</code>, while that project's round is open"),
        ])
        + "</section>"
        + table(
            ["Project", "Latest round", "Status", "Base", "Closes"],
            [_current_row(project, row) for project, row in latest.items()],
        )
    )  # fmt: skip
    every = selected is None
    headers = ["Round", *(["Project"] if every else []), "Status", "Base", "Opened", "Closes"]
    rows = [_round_row(row, merges, every) for row in rounds]
    title = f"Rounds of {selected}" if selected else "Rounds"
    body = (
        f"<h1>{e(title)}</h1>{project_filter(info['projects'], selected)}{alert}{now_block}"
        "<h2>History</h2>" + table([*headers, "Merges"], rows, frozenset({len(headers)}))
    )
    return layout(title, body, viewer, info["projects"])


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
    body = (
        f"<h1>{heading}</h1><section>"
        + facts([("Project", project_link(row["project"])), ("Status", badge(row["status"])), ("Base", short(row["base_commit"])), ("Opened", when(row["opens_at"])), ("Closed", when(row["closes_at"])), ("Finished", when(row["finished_at"]))])
        + "</section><h2>Submissions</h2>"
        + table(["Rank", "Submission", "Miner", "Project", "Status", "Code", "Features and bugs", "Value", "Score", "Winner check", "Changed lines", "Pushed"], lines, frozenset({6, 7, 8, 10}))
        + "<h2>Winners</h2>"
        + (f"<section><ul>{''.join(winners)}</ul></section>" if winners else '<p class="muted">No merge this round.</p>')
    )  # fmt: skip
    return layout(title, body, viewer, info["projects"])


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
    axe = "".join(
        f"<li><code>{e(rule)}</code> on <code>{e(target)}</code></li>"
        for rule, target in details.get("new_axe", [])
    )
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
        ("Accessibility", f"{number(parts.get('accessibility'))} ({len(details.get('new_axe', []))} new violations)" + (f"<ul>{axe}</ul>" if axe else "")),
        ("Tests", f"{number(parts.get('tests'))}" + (f"<ul>{proof}</ul>" if proof else "")),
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
        f'<div class="notice error" role="alert"><strong>{e(error["code"])}</strong><pre>{e(error["message"][:6000])}</pre></div>'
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


SEVERITY_TONE = {"high": "bad", "medium": "warn", "low": "info"}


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
    return (
        "<h2>Winner check</h2><section>"
        + facts([
            ("Result", badge(winner["status"])),
            ("Worst issue", e(winner.get("severity") or "none")),
            ("Penalty", number(float(winner.get("penalty") or 0.0))),
            ("Staging", short(winner.get("staging"))),
            ("Checks", e(winner.get("checks", 0))),
        ])
        + message
        + "</section>"
        + (table(["Severity", "Kind", "Detail"], issues) if issues else "")
        + (f"<details><summary>{len(failed)} failing tests</summary>" + table(["Test", "Browser", "File", "Error"], failed) + "</details>" if failed else "")
    )  # fmt: skip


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
            + (f" ({e(', '.join(f'{k}: {v}' for k, v in c.args))})" if c.args else "")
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


def owner_page(
    info: dict[str, Any],
    miners: list[dict[str, Any]],
    promotions: list[dict[str, Any]],
    releases: dict[str, Any],
    issued: tuple[str, str] | None,
    messages: Sequence[str],
    problem: str = "",
) -> str:
    issued_block = (
        f'<div class="notice" role="status">Token for <strong>{e(issued[0])}</strong>, shown once: <code>{e(issued[1])}</code></div>'
        if issued
        else ""
    )
    alert = alerts([*messages, problem] if problem else messages)
    miner_rows = [
        [e(m["name"]), when(m["created_at"]), badge("revoked") if m["revoked_at"] else badge("active"),
         "" if m["revoked_at"] else f'<form class="inline" method="post" action="/owner/miners/{e(m["name"])}/revoke"><button class="danger" type="submit">Revoke</button></form>']
        for m in miners
    ]  # fmt: skip
    promotion_rows = [
        [
            e(p["id"]),
            badge(p["status"]),
            short(p["staging_commit"]),
            when(p["queued_at"]),
            when(p["finished_at"]),
            e((p["message"] or "")[:300]),
        ]
        for p in promotions
    ]
    release_rows = [
        [e(env), e(item.get("commit", "")[:9]), e(item.get("builds", ""))]
        for env, item in releases.items()
    ]
    body = (
        f"<h1>Owner</h1>{alert}{issued_block}"
        "<section><h2>Actions</h2>"
        '<form class="inline" method="post" action="/owner/promote"><button type="submit">Promote staging to production</button></form>'
        '<form class="inline" method="post" action="/owner/republish"><button class="secondary" type="submit">Republish releases</button></form>'
        '<form class="inline" method="post" action="/owner/close"><button class="secondary" type="submit">Close the open rounds</button></form>'
        '<form class="inline" method="post" action="/owner/update"><label for="retire">Tests to retire</label>'
        '<input id="retire" name="retire" placeholder="tools/&lt;tool&gt;/tests/e2e/...spec.ts">'
        '<button class="secondary" type="submit">Queue an owner update</button></form>'
        "</section><h2>Miners</h2>"
        '<form class="inline" method="post" action="/owner/miners"><label for="name">New miner</label>'
        '<input id="name" name="name" required pattern="[a-z0-9][a-z0-9_-]{0,39}"><button type="submit">Add</button></form>'
        + table(["Miner", "Added", "State", ""], miner_rows)
        + "<h2>Promotions</h2>"
        + table(["Id", "Status", "Staging", "Queued", "Finished", "Message"], promotion_rows)
        + "<h2>Releases on the platform</h2>"
        + table(["Environment", "Commit", "Sim builds"], release_rows)
    )
    return layout("Owner", body, OWNER, info["projects"])
