"""The development sim's HTTP surface: JSON routes, git smart HTTP and the results pages.

Nothing is readable without a key.
"""

import json
import re
from collections.abc import AsyncIterator, Callable, Mapping, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Any
from urllib.parse import parse_qs, urlsplit

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.exception_handlers import http_exception_handler, request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import (
    HTMLResponse,
    JSONResponse,
    PlainTextResponse,
    RedirectResponse,
    Response,
)
from starlette.datastructures import MutableHeaders
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from openware_devsim import VERSION, credential_pages, draft_pages, gitrepo, pages
from openware_devsim.auth import Auth, Identity, issue_miner_token, require
from openware_devsim.body import read_body
from openware_devsim.credentials import EMAIL, GOOGLE, Credentials
from openware_devsim.direct import direct_ref
from openware_devsim.drafts import Draft, Drafts, read_events
from openware_devsim.githook import rounds_text
from openware_devsim.gitserve import git_limits, request_config, serve_git
from openware_devsim.security import load_model, model_file, save_model
from openware_devsim.settings import Settings
from openware_devsim.snapshot import retirable
from openware_devsim.store import SESSION_SECONDS, Store, now
from openware_devsim.worker import Operations, Worker
from openware_harness.local.base import load_base
from openware_harness.model import store as model_store
from openware_harness.model.config import ModelConfig
from openware_releaser.client import ReleaseApiError
from openware_shared.errors import HarnessError

STEP = re.compile(r"^[a-z0-9-]{1,40}$")
LOGIN_BYTES = 4096
"""The most the sign-in form may send. It is read before any key is checked."""
FORM_BYTES = 8 * 1024 * 1024
"""The most an owner's form or JSON body may send. A draft's file is posted whole, and a form
sends some characters as three bytes, so this is many times the largest spec."""
FORM_FIELDS = 100
SECURITY_HEADERS = {
    "Content-Security-Policy": (
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; "
        "frame-ancestors 'none'; base-uri 'none'"
    ),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",
}
"""Sent with every answer. The pages carry their styles and load nothing else, so nothing else is
allowed. The referrer policy keeps the Origin header on the pages' own form posts, which the
check of where a post comes from reads."""


@dataclass
class AppContext:
    settings: Settings
    store: Store
    auth: Auth
    ops: Operations
    worker: Worker | None = None
    drafts: Drafts | None = None
    credentials: Credentials | None = None
    """The platform's sign-in credentials. Left out, they are the files the settings name."""

    def info(self) -> dict[str, Any]:
        return {
            "version": VERSION,
            "projects": list(self.ops.projects()),
            "rounds": "per project",
            "round_minutes": self.ops.round_minutes(),
            "git_url": self.settings.git_url,
        }

    def base_commit(self, project: str) -> str:
        """The base of the project's latest round, or the staging head before its first."""
        current = self.store.current_round(project)
        return str(current["base_commit"]) if current else self.ops.staging_head()

    def has_results(self, commit: str, project: str) -> bool:
        base = load_base(self.settings.cache, commit)
        return base is not None and project in base.results.projects

    def acceptance(self, commit: str, project: str) -> dict[str, str]:
        base = load_base(self.settings.cache, commit)
        run = base.results.projects.get(project) if base else None
        return run.acceptance(project) if run else {}

    def open_rounds(self) -> dict[str, str]:
        """When each project's open round closes."""
        found = {}
        for project in self.ops.projects():
            current = self.store.current_round(project)
            if current and current["status"] == "open":
                found[project] = str(current["closes_at"])
        return found

    def problems(self) -> dict[str, str]:
        return dict(self.worker.machine.problems) if self.worker else {}

    def project_state(self, commit: str, project: str) -> dict[str, Any]:
        spec = self.ops.config(commit).specs[project]
        met = self.acceptance(commit, project)
        criteria = [c.id for f in spec.by_priority() for c in f.criteria]
        bugs = [b.id for b in spec.bugs]
        return {
            "met_criteria": [c for c in criteria if met.get(c) == "passed"],
            "open_criteria": [c for c in criteria if met.get(c) != "passed"],
            "fixed_bugs": [b for b in bugs if met.get(b) == "passed"],
            "open_bugs": [b for b in bugs if met.get(b) != "passed"],
        }

    def report(self, submission: dict[str, Any]) -> dict[str, Any]:
        path = submission.get("report_path")
        if not path or not Path(path).is_file():
            return {}
        data: dict[str, Any] = json.loads(Path(path).read_text())
        return data

    def submission(self, submission_id: int) -> dict[str, Any]:
        row = self.store.submission(submission_id)
        if row is None:
            raise HTTPException(404, "Unknown submission")
        return row

    def direct(self, direct_id: int) -> dict[str, Any]:
        row = self.store.direct(direct_id)
        if row is None:
            raise HTTPException(404, "Unknown direct merge")
        return row

    def pushes(self, miner: str) -> list[dict[str, Any]]:
        """The miner's pushes in the open round. They become submissions when it closes."""
        return [
            {
                "project": ref.project,
                "commit": ref.commit,
                "pushed_at": self.store.push_time(ref.miner, ref.project, ref.commit),
            }
            for ref in gitrepo.miner_refs(self.settings.repo)
            if ref.miner == miner
        ]

    def record_pushes(self, miner: str) -> None:
        """Notes when the miner's round refs got their commits, and queues its direct pushes."""
        for ref in gitrepo.miner_refs(self.settings.repo):
            if ref.miner == miner:
                self.store.record_push(ref.miner, ref.project, ref.commit, now())
        if self.ops.queue_direct(miner) and self.worker is not None:
            self.worker.wake.set()

    def direct_state(self, miner: str, project: str) -> dict[str, Any]:
        """Where a direct miner pushes for the project, the id of its newest push, whether a
        push of its is still to merge, and what became of the last one that is not."""
        rows = self.store.direct_merges(20, miner, project)
        last = next((r for r in rows if r["status"] in ("merged", "refused")), None)
        return {
            "ref": direct_ref(miner, project),
            "count": int(rows[0]["id"]) if rows else 0,
            "pending": any(r["status"] in ("queued", "running") for r in rows),
            "last": _direct_public(last) if last else None,
        }


def _spec_json(ctx: AppContext, project: str) -> dict[str, Any]:
    commit = ctx.base_commit(project)
    config = ctx.ops.config(commit)
    if project not in config.specs:
        raise HTTPException(404, "Unknown project")
    spec, met = config.specs[project], ctx.acceptance(commit, project)
    base, severity = config.scoring.value.feature_base, config.scoring.value.bug_severity

    passed = {item for item, outcome in met.items() if outcome == "passed"}

    def state(item: str) -> str:
        return "met" if item in passed else "open"

    return {
        "project": project,
        "base_commit": commit,
        "features": [
            {
                "id": f.id, "priority": f.priority, "depends_on": list(f.depends_on),
                "directory": f.directory, "summary": f.summary, "value": round(f.value(base), 2),
                "state": "complete" if all(state(c.id) == "met" for c in f.criteria) else "open",
                "waiting_on": spec.waiting_on(f, passed),
                "controls": [{"role": c.role, "name": c.name, "note": c.note} for c in f.controls],
                "criteria": [{"id": c.id, "given": c.given, "when": c.when, "then": c.then,
                              "state": state(c.id)} for c in f.criteria],
            }
            for f in spec.by_priority()
        ],
        "bugs": [
            {"id": b.id, "feature": b.feature, "severity": b.severity, "summary": b.summary,
             "given": b.given, "when": b.when, "then": b.then, "state": state(b.id),
             "value": severity[b.severity]}
            for b in spec.bugs
        ],
    }  # fmt: skip


def _public(submission: dict[str, Any]) -> dict[str, Any]:
    """A submission as the API shows it: `round` is its round's number in the project (or a shared
    round's own number, with `round_project` null) and `round_id` the round's id."""
    hidden = ("report_path", "work_path", "round", "round_number")
    shown = {k: v for k, v in submission.items() if k not in hidden}
    return shown | {"round": submission["round_number"], "round_id": submission["round"]}


def _direct_public(row: dict[str, Any]) -> dict[str, Any]:
    """A direct push as the API shows it."""
    return {("commit" if key == "commit_sha" else key): value for key, value in row.items()}


def _numbered_round(ctx: AppContext, project: str, number: int) -> dict[str, Any]:
    """A project's round by its number; `shared` for the project names a round every project
    shared."""
    row = ctx.store.numbered_round(None if project == pages.SHARED else project, number)
    if row is None:
        raise HTTPException(404, "Unknown round")
    return row


def _round_json(ctx: AppContext, row: dict[str, Any]) -> dict[str, Any]:
    submissions = [_public(s) for s in ctx.store.submissions(row["id"])]
    return {**row, "submissions": submissions, "merges": ctx.store.merges(row["id"])}


def _project_round(ctx: AppContext, who: Identity, project: str) -> dict[str, Any]:
    """The project's latest round, with what its base meets and where to push for it."""
    current = ctx.store.current_round(project)
    commit = current["base_commit"] if current else ctx.ops.staging_head()
    found: dict[str, Any] = dict(current) if current else {"number": None, "status": "none"}
    found |= {"project": project, "base_commit": commit}
    found |= ctx.project_state(commit, project)
    found["base_results"] = (
        f"/api/bases/{commit}/results" if current and ctx.has_results(commit, project) else None
    )
    found["ref"] = f"refs/heads/miners/{who.name}/{project}" if who.kind == "miner" else None
    found["waiting"] = ctx.problems().get(project)
    direct = who.kind == "miner" and ctx.store.is_direct(who.name)
    found["direct"] = ctx.direct_state(who.name, project) if direct else None
    return found


def _current_json(ctx: AppContext, who: Identity) -> dict[str, Any]:
    """Each project's round. Projects have rounds of their own, each on its own clock."""
    return {
        "now": now(),
        "git_url": ctx.settings.git_url,
        "staging": ctx.ops.staging_head(),
        "direct": who.kind == "miner" and ctx.store.is_direct(who.name),
        "projects": {project: _project_round(ctx, who, project) for project in ctx.ops.projects()},
    }


def _logs(ctx: AppContext, submission: dict[str, Any]) -> dict[str, str]:
    path = submission.get("report_path")
    folder = Path(path).parent / "logs" if path else None
    found = {}
    if folder is not None and folder.is_dir():
        found = {log.stem: log.read_text(errors="replace") for log in sorted(folder.glob("*.log"))}
    winner = submission.get("winner_report")
    if winner and Path(winner).parent.is_dir():
        for log in sorted(Path(winner).parent.glob("*.log")):
            found[log.stem] = log.read_text(errors="replace")
    return found


def _winner(submission: dict[str, Any]) -> dict[str, Any] | None:
    """The owner's winner check of the submission, when it had one."""
    path = submission.get("winner_report")
    if not path or not Path(path).is_file():
        return None
    data: dict[str, Any] = json.loads(Path(path).read_text(encoding="utf-8"))
    return data


def _build_text(tool: dict[str, Any]) -> str:
    """A released tool's build and commit, and the systems a desktop tool can be downloaded for."""
    systems = ", ".join(download["os"] for download in tool.get("downloads", []))
    return f"{tool['id']} {tool['build'][:8]} ({tool['commit'][:9]}{'; ' + systems if systems else ''})"


def _site(ctx: AppContext) -> str:
    """The site that shows the sim's builds: the platform's production shell, by its host."""
    listed = ctx.settings.environments_file
    if listed.is_file():
        for entry in json.loads(listed.read_text(encoding="utf-8")):
            if entry.get("name") == "production":
                return str(entry["shell_origin"]).split("://", 1)[-1]
    return "production"


def _releases(ctx: AppContext) -> dict[str, Any]:
    """What the site shows of the sim's builds."""
    api = ctx.ops.publisher.api
    if api is None:
        return {"publishing": {"commit": "", "builds": "off"}}
    try:
        state = api.state()
    except ReleaseApiError as error:
        return {"release service": {"commit": "", "builds": str(error)}}
    release = state["environments"]["production"]["current"] or {}
    tools = [t for t in release.get("tools", []) if t.get("project") in ctx.ops.projects()]
    return {
        _site(ctx): {
            "commit": release.get("commit", ""),
            "builds": ", ".join(_build_text(tool) for tool in tools) or "none",
        }
    }


def _context(request: Request) -> AppContext:
    context: AppContext = request.app.state.context
    return context


def _viewer(request: Request) -> Identity:
    return require(_context(request).auth.from_request(request))


def _owner(request: Request) -> Identity:
    return require(_context(request).auth.from_request(request), "owner")


def _miner(request: Request) -> Identity:
    return require(_context(request).auth.from_request(request), "miner")


Viewer = Annotated[Identity, Depends(_viewer)]
Owner = Annotated[Identity, Depends(_owner)]
Miner = Annotated[Identity, Depends(_miner)]


def _api_routes(app: FastAPI, ctx: AppContext) -> None:
    @app.get("/api/info")
    def info(_: Viewer) -> dict[str, Any]:
        return ctx.info()

    @app.get("/api/rounds/current")
    def current_round(who: Viewer) -> dict[str, Any]:
        return _current_json(ctx, who)

    @app.get("/api/rounds")
    def rounds(_: Viewer) -> list[dict[str, Any]]:
        return ctx.store.rounds()

    @app.get("/api/rounds/{project}/{number}")
    def round_detail(project: str, number: int, _: Viewer) -> dict[str, Any]:
        return _round_json(ctx, _numbered_round(ctx, project, number))

    @app.get("/api/bases/{commit}/results")
    def base_results(commit: str, _: Viewer) -> dict[str, Any]:
        base = (
            load_base(ctx.settings.cache, commit) if re.fullmatch(r"[0-9a-f]{40}", commit) else None
        )
        if base is None:
            raise HTTPException(404, "This base is not prepared")
        return base.results.to_dict()

    @app.get("/api/spec/{project}")
    def spec(project: str, _: Viewer) -> dict[str, Any]:
        return _spec_json(ctx, project)

    @app.get("/api/submissions/{submission_id}")
    def submission(submission_id: int, _: Viewer) -> dict[str, Any]:
        row = ctx.submission(submission_id)
        return {"submission": _public(row), "report": ctx.report(row), "winner": _winner(row)}

    @app.get("/api/submissions/{submission_id}/diff", response_class=PlainTextResponse)
    def diff(submission_id: int, _: Viewer) -> str:
        path = ctx.submission(submission_id).get("report_path")
        patch = Path(path).parent / "diff.patch" if path else None
        return patch.read_text() if patch and patch.is_file() else ""

    @app.get("/api/submissions/{submission_id}/logs/{step}", response_class=PlainTextResponse)
    def log(submission_id: int, step: str, _: Viewer) -> str:
        logs = _logs(ctx, ctx.submission(submission_id))
        if not STEP.match(step) or step not in logs:
            raise HTTPException(404, "No log for this step")
        return logs[step]

    @app.get("/api/direct")
    def direct_merges(_: Viewer, project: str | None = None) -> list[dict[str, Any]]:
        """Direct pushes and what became of them, newest first."""
        return [
            _direct_public(row) for row in ctx.store.direct_merges(project=_known(ctx, project))
        ]

    @app.get("/api/direct/{direct_id}")
    def direct_merge(direct_id: int, _: Viewer) -> dict[str, Any]:
        return _direct_public(ctx.direct(direct_id))

    @app.get("/api/me")
    def me(who: Miner) -> dict[str, Any]:
        return {"name": who.name, "direct": ctx.store.is_direct(who.name),
                "pushes": ctx.pushes(who.name), "submissions": [
            _public(s) for s in ctx.store.miner_submissions(who.name)
        ]}  # fmt: skip

    _owner_api(app, ctx)


def _miner_api(app: FastAPI, ctx: AppContext) -> None:
    @app.post("/api/owner/miners")
    async def add_miner(request: Request, _: Owner) -> dict[str, Any]:
        try:
            body = json.loads(await read_body(request, FORM_BYTES))
            name, direct = str(body.get("name", "")), body.get("direct", False) is True
        except (ValueError, AttributeError) as error:
            raise HTTPException(
                422, 'The body is {"name": <miner name>, "direct": <true or false>}'
            ) from error
        try:
            token = issue_miner_token(ctx.store, name)
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
        ctx.store.set_direct(name, direct)
        return {"name": name, "token": token, "direct": direct}

    @app.post("/api/owner/miners/{name}/direct")
    async def set_direct(name: str, request: Request, _: Owner) -> dict[str, Any]:
        """Lets the miner's direct pushes merge without a round, or stops that."""
        try:
            on = json.loads(await read_body(request, FORM_BYTES)).get("on")
        except (ValueError, AttributeError) as error:
            raise HTTPException(422, 'The body is {"on": <true or false>}') from error
        if not isinstance(on, bool):
            raise HTTPException(422, 'The body is {"on": <true or false>}')
        if not ctx.store.set_direct(name, on):
            raise HTTPException(404, "No active miner has this name")
        return {"name": name, "direct": on}

    @app.delete("/api/owner/miners/{name}")
    def revoke(name: str, _: Owner) -> dict[str, bool]:
        return {"revoked": ctx.store.revoke_miner(name)}


def _owner_api(app: FastAPI, ctx: AppContext) -> None:
    _miner_api(app, ctx)

    def queue(kind: str, argument: int = 0) -> None:
        if ctx.worker is None:
            raise HTTPException(503, "The worker is not running")
        ctx.worker.submit(kind, argument)

    @app.post("/api/owner/rounds/close")
    def close(_: Owner, project: str | None = None) -> dict[str, Any]:
        """Closes every project's open round now, or only `?project=<project>`'s."""
        if project is not None and project not in ctx.ops.projects():
            raise HTTPException(404, "Unknown project")
        closed = ctx.worker.close_now(project) if ctx.worker else []
        return {"closing": bool(closed), "projects": closed}

    @app.post("/api/owner/update")
    async def update(request: Request, _: Owner) -> dict[str, Any]:
        body = (await read_body(request, FORM_BYTES)).strip()
        try:
            data = json.loads(body) if body else {}
            retire = [str(path) for path in data.get("retire", [])]
            reset = [str(project) for project in data.get("reset", [])]
        except (ValueError, AttributeError, TypeError) as error:
            raise HTTPException(
                422, 'The body is {"retire": [<test paths>], "reset": [<projects>]}'
            ) from error
        queue_update(ctx, retire, reset)
        return {
            "status": "queued; staging takes it once the worker is free and its checks pass",
            "retire": sorted(ctx.ops.retire),
            "reset": sorted(ctx.ops.reset),
        }

    @app.post("/api/owner/full-tests")
    def start_full_test(_: Owner) -> dict[str, int]:
        test_id = ctx.store.add_full_test()
        queue("full-test", test_id)
        return {"id": test_id}

    @app.get("/api/owner/full-tests/{test_id}")
    def full_test(test_id: int, _: Owner) -> dict[str, Any]:
        row = ctx.store.full_test(test_id)
        if row is None:
            raise HTTPException(404, "Unknown full test")
        path = row.get("report_path")
        report = json.loads(Path(path).read_text()) if path and Path(path).is_file() else None
        return {**{k: v for k, v in row.items() if k != "report_path"}, "report": report}

    @app.post("/api/owner/republish")
    def republish(_: Owner) -> dict[str, str]:
        queue("republish")
        return {"status": "queued"}


def queue_update(ctx: AppContext, retire: list[str], reset: Sequence[str] = ()) -> None:
    """Queues an owner update that also deletes the browser tests in `retire` and puts the tool
    directories of the projects in `reset` back to the owner's copy."""
    config = ctx.ops.config()
    refused = [path for path in retire if not retirable(path, config.tool_dirs)]
    if refused:
        raise HTTPException(
            422,
            "Only browser tests (.spec.ts) under a sim project's tests/e2e/ can be retired: "
            + ", ".join(refused),
        )
    unknown = [name for name in reset if name not in config.devsim.projects]
    if unknown:
        raise HTTPException(422, "Not a sim project: " + ", ".join(unknown))
    if ctx.worker is None:
        raise HTTPException(503, "The worker is not running")
    ctx.ops.queue_update(retire, [config.projects[name].tool_dir for name in reset])
    ctx.worker.submit("update")


def _git_routes(app: FastAPI, ctx: AppContext) -> None:
    limits = git_limits(ctx.settings.repo)

    @app.api_route("/git/{path:path}", methods=["GET", "POST"])
    async def git(path: str, request: Request) -> Response:
        who = ctx.auth.from_request(request)
        if who is None:
            return PlainTextResponse(
                "A devsim token is required", 401, {"WWW-Authenticate": 'Basic realm="devsim"'}
            )
        if not path.startswith("repo.git/") or ".." in path:
            raise HTTPException(404, "Unknown repository")
        pushing = (
            path.endswith("git-receive-pack")
            or request.query_params.get("service") == "git-receive-pack"
        )
        if pushing and who.kind != "miner":
            raise HTTPException(403, "Only miner tokens can push")
        miner = who.name if who.kind == "miner" else ""
        direct = bool(miner) and ctx.store.is_direct(miner)
        extra = {
            "REMOTE_USER": who.name,
            "OPENWARE_DEVSIM_HTTP": "1",
            "OPENWARE_DEVSIM_MINER": miner,
            "OPENWARE_DEVSIM_DIRECT": "1" if direct else "0",
            "OPENWARE_DEVSIM_ROUNDS": rounds_text(ctx.open_rounds()),
            "OPENWARE_DEVSIM_PROJECTS": ",".join(ctx.ops.projects()),
            **request_config(miner, direct),
        }
        after = (
            (lambda: ctx.record_pushes(who.name)) if pushing and request.method == "POST" else None
        )
        return await serve_git(request, ctx.settings.data, path, extra, limits, after)


def notices(ctx: AppContext) -> list[str]:
    found = []
    if ctx.worker and ctx.worker.last_error:
        found.append(f"The worker reported: {ctx.worker.last_error}")
    if ctx.worker and ctx.worker.clock_error:
        found.append(f"The round clock reported: {ctx.worker.clock_error}")
    found += list(ctx.problems().values())
    if ctx.worker:
        found += list(ctx.worker.machine.merge_problems.values())
    found += ctx.ops.package_problems()
    found += [problem for problem in (ctx.ops.release_problem, ctx.ops.update_problem) if problem]
    return found


def viewer(identity: Identity) -> pages.Viewer:
    return pages.Viewer(identity.kind, identity.name)


def _known(ctx: AppContext, project: str | None) -> str | None:
    if project is not None and project not in ctx.ops.projects():
        raise HTTPException(404, "Unknown project")
    return project


def _page_routes(app: FastAPI, ctx: AppContext) -> None:
    def who(request: Request, kind: str = "any") -> Identity | None:
        identity = ctx.auth.from_request(request)
        if identity is None or (kind == "owner" and identity.kind != "owner"):
            return None
        return identity

    def to_login() -> RedirectResponse:
        return RedirectResponse("/login", 303)

    @app.get("/login", response_class=HTMLResponse)
    def login_form() -> str:
        return pages.login_page()

    @app.post("/login")
    async def login(request: Request) -> Response:
        form = _form(await read_body(request, LOGIN_BYTES))
        identity = ctx.auth.by_token(form.get("token", "").strip())
        if identity is None:
            return HTMLResponse(pages.login_page("That token is not valid."), 401)
        response = RedirectResponse("/", 303)
        response.set_cookie(
            ctx.auth.cookie, ctx.auth.start_session(identity), httponly=True, samesite="strict",
            secure=ctx.settings.secure_cookies, max_age=SESSION_SECONDS,
        )  # fmt: skip
        return response

    @app.post("/logout")
    def logout(request: Request) -> Response:
        session = request.cookies.get(ctx.auth.cookie)
        if session:
            ctx.store.delete_session(session)
        response = RedirectResponse("/login", 303)
        # With the cookie's own attributes: a browser drops a __Host- cookie only for a
        # deletion that is itself secure and for the whole host.
        response.delete_cookie(
            ctx.auth.cookie, path="/", httponly=True, samesite="strict",
            secure=ctx.settings.secure_cookies,
        )  # fmt: skip
        return response

    @app.get("/", response_class=HTMLResponse)
    def index(request: Request, project: str | None = None) -> Response:
        identity = who(request)
        if identity is None:
            return to_login()
        rounds = ctx.store.rounds(project=_known(ctx, project))
        merges = {r["id"]: len(ctx.store.merges(r["id"])) for r in rounds}
        current = {p: ctx.store.current_round(p) for p in ctx.ops.projects()}
        direct = ctx.store.direct_merges(pages.DIRECT_SHOWN, project=project)
        return HTMLResponse(
            pages.index_page(
                ctx.info(), current, rounds, merges, viewer(identity), notices(ctx), project,
                direct,
            )
        )  # fmt: skip

    @app.get("/rounds/{project}/{number}", response_class=HTMLResponse)
    def round_page(project: str, number: int, request: Request) -> Response:
        identity = who(request)
        if identity is None:
            return to_login()
        data = _round_json(ctx, _numbered_round(ctx, project, number))
        submissions = ctx.store.submissions(data["id"])
        newly = {}
        for row in submissions:
            score = ctx.report(row).get("score") or {}
            newly[row["id"]] = len(score.get("features", [])) + len(score.get("bugs", []))
        return HTMLResponse(
            pages.round_page(ctx.info(), data, submissions, data["merges"], newly, viewer(identity))
        )

    _result_pages(app, ctx, who, to_login)
    _owner_pages(app, ctx, who, to_login)


def _result_pages(
    app: FastAPI,
    ctx: AppContext,
    who: Callable[..., Identity | None],
    to_login: Callable[[], RedirectResponse],
) -> None:
    """A submission's page, a project's spec and a direct push's page."""

    @app.get("/submissions/{submission_id}", response_class=HTMLResponse)
    def submission_page(submission_id: int, request: Request) -> Response:
        identity = who(request)
        if identity is None:
            return to_login()
        row = ctx.submission(submission_id)
        path = row.get("report_path")
        patch = Path(path).parent / "diff.patch" if path else None
        diff = patch.read_text() if patch and patch.is_file() else ""
        spec = ctx.ops.config(ctx.base_commit(row["project"])).specs.get(row["project"])
        page = pages.submission_page(
            ctx.info(), row, ctx.report(row), diff, _logs(ctx, row), spec, viewer(identity),
            _winner(row),
        )  # fmt: skip
        return HTMLResponse(page)

    @app.get("/spec/{project}", response_class=HTMLResponse)
    def spec_page(project: str, request: Request) -> Response:
        identity = who(request)
        if identity is None:
            return to_login()
        commit = ctx.base_commit(project)
        config = ctx.ops.config(commit)
        spec = config.specs.get(project)
        if spec is None:
            raise HTTPException(404, "Unknown project")
        state = pages.SpecState(
            ctx.acceptance(commit, project), commit, config.scoring.value.feature_base
        )
        return HTMLResponse(pages.spec_page(ctx.info(), spec, state, viewer(identity)))

    @app.get("/direct/{direct_id}", response_class=HTMLResponse)
    def direct_page(direct_id: int, request: Request) -> Response:
        identity = who(request)
        if identity is None:
            return to_login()
        return HTMLResponse(pages.direct_page(ctx.info(), ctx.direct(direct_id), viewer(identity)))


def _form(body: bytes) -> dict[str, str]:
    """A posted form's fields, each with its first value."""
    try:
        fields = parse_qs(
            body.decode(errors="replace"), keep_blank_values=True, max_num_fields=FORM_FIELDS
        )
    except ValueError as error:
        raise HTTPException(400, "The form has too many fields") from error
    return {name: values[0] for name, values in fields.items()}


def _create_draft(ctx: AppContext, drafts: Drafts, form: dict[str, str]) -> Response:
    """Makes the draft a posted form asks for, or shows the drafts page with what it lacks."""
    project = form.get("project", "")
    if project not in ctx.ops.projects() or not form.get("title") or not form.get("request"):
        page = draft_pages.drafts_page(
            ctx.info(), drafts.all(), None, "Choose a project and write a title and a request"
        )
        return HTMLResponse(page, 409)
    try:
        draft = drafts.create(project, form.get("kind", "feature"), form["title"], form["request"])
    except ValueError as error:
        return HTMLResponse(
            draft_pages.drafts_page(ctx.info(), drafts.all(), None, str(error)), 409
        )
    return RedirectResponse(f"/owner/drafts/{draft.id}", 303)


def _draft_routes(
    app: FastAPI,
    ctx: AppContext,
    who: Callable[..., Identity | None],
    to_login: Callable[[], RedirectResponse],
) -> None:
    """The owner's spec drafts. Registered before the owner's other actions, whose catch-all
    path would take /owner/drafts."""

    def drafts() -> Drafts:
        if ctx.drafts is None:
            raise HTTPException(404, "Drafts are off")
        return ctx.drafts

    def draft_of(draft_id: str) -> Draft:
        found = drafts().get(draft_id)
        if found is None:
            raise HTTPException(404, "Unknown draft")
        return found

    def show(draft: Draft, problem: str = "") -> HTMLResponse:
        events = read_events(drafts().session_log(draft))
        page = draft_pages.draft_page(ctx.info(), draft, events, drafts().files(draft), problem)
        return HTMLResponse(page, 409 if problem else 200)

    @app.get("/owner/drafts", response_class=HTMLResponse)
    def list_drafts(request: Request, project: str | None = None) -> Response:
        if not who(request, "owner"):
            return to_login()
        _known(ctx, project)
        page = draft_pages.drafts_page(ctx.info(), drafts().all(project), project)
        return HTMLResponse(page)

    @app.post("/owner/drafts")
    async def create_draft(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        form = _form(await read_body(request, FORM_BYTES))
        return await run_in_threadpool(_create_draft, ctx, drafts(), form)

    @app.get("/owner/drafts/{draft_id}", response_class=HTMLResponse)
    def view_draft(draft_id: str, request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        return show(draft_of(draft_id))

    @app.post("/owner/drafts/{draft_id}/{action}")
    async def draft_action(draft_id: str, action: str, request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        form = _form(await read_body(request, FORM_BYTES))
        # Off the event loop: saving a file runs the draft's checks, which take minutes, and
        # every page, API call and push is served by that one loop.
        return await run_in_threadpool(act, draft_id, action, form)

    def act(draft_id: str, action: str, form: dict[str, str]) -> Response:
        if action == "file":
            return change(draft_of(draft_id), action, form)
        # One at a time, each on the draft as it is then: requests run beside one another. A
        # save is left out, since its checks take minutes, and looks after itself.
        with drafts().lock:
            return change(draft_of(draft_id), action, form)

    def change(draft: Draft, action: str, form: dict[str, str]) -> Response:
        try:
            if action == "request":
                drafts().edit(
                    draft, form.get("title", draft.title), form.get("request", draft.request)
                )
            elif action == "build":
                drafts().build(draft)
            elif action == "check":
                drafts().check(draft)
            elif action == "revise":
                drafts().build(draft, form.get("notes", ""))
            elif action == "file":
                drafts().save_file(draft, form.get("path", ""), form.get("text", ""))
            elif action == "delete":
                drafts().delete(draft)
                return RedirectResponse(f"/owner/drafts?project={draft.project}", 303)
            elif action == "push":
                problems = drafts().push(draft)
                if problems:
                    return show(draft, "Not pushed: " + "; ".join(problems)[:4000])
                queue_update(ctx, [])
            else:
                raise HTTPException(404, "Unknown action")
        except ValueError as error:
            return show(draft, str(error))
        return RedirectResponse(f"/owner/drafts/{draft.id}", 303)


def _credential_routes(
    app: FastAPI,
    ctx: AppContext,
    who: Callable[..., Identity | None],
    to_login: Callable[[], RedirectResponse],
) -> None:
    """The platform's sign-in credentials. Registered before the owner's other actions, whose
    catch-all path would take /owner/credentials. Every handler asks the shells what they offer,
    over the network, so the ones that read a body do the rest off the event loop."""
    credentials = ctx.credentials or Credentials(
        ctx.settings.accounts_env_file, ctx.settings.environments_file
    )

    def render(problem: str = "", done: str = "") -> HTMLResponse:
        saved, live = credentials.saved(), credentials.live()
        page = credential_pages.credentials_page(
            ctx.info(),
            saved,
            live,
            credentials.redirect_uris(),
            credentials.applying(saved, live),
            problem,
            done,
        )
        return HTMLResponse(page, 409 if problem else 200)

    def change(action: Callable[[], object], done: str = "") -> Response:
        try:
            action()
        except ValueError as error:
            return render(problem=str(error))
        return render(done=done) if done else RedirectResponse("/owner/credentials", 303)

    @app.get("/owner/credentials", response_class=HTMLResponse)
    def credentials_page(request: Request) -> Response:
        return render() if who(request, "owner") else to_login()

    @app.post("/owner/credentials/google")
    async def save_google(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        form = _form(await read_body(request, FORM_BYTES))
        values = form.get("client_id", ""), form.get("client_secret", "")
        return await run_in_threadpool(change, lambda: credentials.save_google(*values))

    @app.post("/owner/credentials/email")
    async def save_email(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        form = _form(await read_body(request, FORM_BYTES))
        values = form.get("account_id", ""), form.get("api_token", ""), form.get("sender", "")
        return await run_in_threadpool(change, lambda: credentials.save_email(*values))

    @app.post("/owner/credentials/google/off")
    def google_off(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        return change(lambda: credentials.turn_off(GOOGLE))

    @app.post("/owner/credentials/email/off")
    def email_off(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        return change(lambda: credentials.turn_off(EMAIL))

    @app.post("/owner/credentials/test-email")
    async def test_email(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        to = _form(await read_body(request, FORM_BYTES)).get("to", "").strip()
        accepted = f"Cloudflare accepted the test email to {to}. It arrives within a minute."
        return await run_in_threadpool(change, lambda: credentials.send_test(to), accepted)


def _owner_jobs(ctx: AppContext) -> pages.OwnerJobs:
    """What the owner queued that the worker has not ended, and when it last ended each kind."""
    worker = ctx.worker
    if worker is None:
        return pages.OwnerJobs()
    return pages.OwnerJobs(
        updating=worker.pending("update"),
        retire=sorted(ctx.ops.retire),
        reset=sorted(ctx.ops.reset),
        republishing=worker.pending("republish"),
        updated_at=worker.ended.get("update", ""),
        republished_at=worker.ended.get("republish", ""),
    )


def _model_routes(
    app: FastAPI,
    ctx: AppContext,
    who: Callable[..., Identity | None],
    to_login: Callable[[], RedirectResponse],
    render: Callable[..., HTMLResponse],
) -> None:
    """The AI model of the security reviews, set on the owner page. Registered before the owner's
    other actions, whose catch-all path would take /owner/model."""

    def change(form: dict[str, str]) -> Response:
        try:
            save_model(ctx.settings, form)
        except ValueError as error:
            posted = {name: form.get(name, "") for name in ("api", "url", "model", "settings")}
            return render(problem=str(error), posted=posted)
        return RedirectResponse("/owner", 303)

    @app.post("/owner/model")
    async def set_model(request: Request) -> Response:
        """Saves the model once it answers one short request, which the owner waits for, so off
        the event loop."""
        if not who(request, "owner"):
            return to_login()
        form = _form(await read_body(request, FORM_BYTES))
        return await run_in_threadpool(change, form)

    @app.post("/owner/model/remove")
    def remove_model(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        model_store.remove(model_file(ctx.settings))
        return RedirectResponse("/owner", 303)


def _owner_pages(
    app: FastAPI,
    ctx: AppContext,
    who: Callable[..., Identity | None],
    to_login: Callable[[], RedirectResponse],
) -> None:
    _draft_routes(app, ctx, who, to_login)
    _credential_routes(app, ctx, who, to_login)

    def render(
        issued: tuple[str, str] | None = None,
        problem: str = "",
        posted: dict[str, str] | None = None,
    ) -> HTMLResponse:
        messages = notices(ctx)
        try:
            model = model_store.public(load_model(ctx.settings))
        except HarnessError as error:
            model = model_store.public(ModelConfig())
            messages.append(error.message)
        page = pages.owner_page(
            ctx.info(), ctx.store.miners(), ctx.store.full_tests(), _releases(ctx), issued, messages, problem,
            _owner_jobs(ctx), model, posted,
        )  # fmt: skip
        return HTMLResponse(page, 409 if problem else 200)

    @app.get("/owner", response_class=HTMLResponse)
    def owner_page(request: Request) -> Response:
        return render() if who(request, "owner") else to_login()

    _model_routes(app, ctx, who, to_login, render)

    # The owner page asks the release service for its state, which can take as long as that
    # service takes to answer, so the handlers that read a body render it off the event loop.

    @app.post("/owner/miners")
    async def add(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        form = _form(await read_body(request, FORM_BYTES))
        name = form.get("name", "").strip()
        try:
            issued = (name, issue_miner_token(ctx.store, name))
        except ValueError as error:
            return await run_in_threadpool(render, problem=str(error))
        ctx.store.set_direct(name, form.get("direct") == "1")
        return await run_in_threadpool(render, issued)

    @app.post("/owner/update")
    async def update(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        form = _form(await read_body(request, FORM_BYTES))
        try:
            queue_update(ctx, form.get("retire", "").split())
        except HTTPException as error:
            return await run_in_threadpool(render, problem=str(error.detail))
        return RedirectResponse("/owner", 303)

    @app.post("/owner/miners/{name}/direct")
    def set_direct(name: str, request: Request, on: int = 0) -> Response:
        if not who(request, "owner"):
            return to_login()
        if not ctx.store.set_direct(name, bool(on)):
            raise HTTPException(404, "No active miner has this name")
        return RedirectResponse("/owner", 303)

    @app.post("/owner/miners/{name}/revoke")
    def revoke(name: str, request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        ctx.store.revoke_miner(name)
        return RedirectResponse("/owner", 303)

    @app.post("/owner/{action}")
    def action(action: str, request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        if ctx.worker is None or action not in ("full-test", "republish", "close"):
            raise HTTPException(404, "Unknown action")
        if action == "full-test":
            ctx.worker.submit("full-test", ctx.store.add_full_test())
        elif action == "close":
            ctx.worker.close_now()
        else:
            ctx.worker.submit(action)
        return RedirectResponse("/owner" if action != "close" else "/", 303)


NO_PAGE = "There is no page at this address"


def _is_page(request: Request) -> bool:
    """Whether the request is for a page, not for the JSON routes or git, whose clients read
    their errors as JSON or plain text."""
    return not request.url.path.startswith(("/api/", "/git/"))


def _error_page(
    ctx: AppContext,
    request: Request,
    status: int,
    message: str,
    headers: Mapping[str, str] | None = None,
) -> Response:
    """A page route's error as a page with the site's header. A visitor who is not signed in is
    sent to the sign-in page instead of being told which addresses exist; a form such a visitor
    posted, as the sign-in form itself, is answered with the error and no navigation."""
    identity = ctx.auth.from_request(request)
    if identity is None:
        if request.method in ("GET", "HEAD") and request.url.path != "/login":
            return RedirectResponse("/login", 303)
        return HTMLResponse(pages.error_page(status, message), status, headers)
    try:
        projects: Sequence[str] = ctx.ops.projects()
    except Exception:
        # The project links are read from the repository, which may be why the page failed.
        projects = ()
    page = pages.error_page(status, message, viewer(identity), projects)
    return HTMLResponse(page, status, headers)


class Guard:
    """Refuses a request that changes something on the strength of the session cookie when a
    browser sent it from another site's page, and sends the security headers with every answer.

    The cookie is SameSite=Strict, which browsers apply per site, and every host under the same
    registrable domain is the same site. Where the request comes from is read from
    Sec-Fetch-Site, which browsers set themselves, or else from Origin. A request with neither
    is not a browser's page, and one with an Authorization header does not use the cookie.
    """

    def __init__(self, app: ASGIApp, hosts: frozenset[str]) -> None:
        self.app = app
        self.hosts = hosts
        """The hosts the pages are served on besides the one a request names."""

    def _from_elsewhere(self, request: Request) -> bool:
        if request.method in ("GET", "HEAD", "OPTIONS") or request.url.path == "/login":
            return False
        if "authorization" in request.headers:
            return False
        site = request.headers.get("sec-fetch-site")
        if site is not None:
            return site not in ("same-origin", "none")
        origin = request.headers.get("origin")
        if origin is None:
            return False
        return urlsplit(origin).netloc not in self.hosts | {request.headers.get("host", "")}

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for name, value in SECURITY_HEADERS.items():
                    headers.setdefault(name, value)
                if headers.get("content-type", "").startswith("text/html"):
                    headers.setdefault("Cache-Control", "no-store")
            await send(message)

        if self._from_elsewhere(Request(scope)):
            refusal = JSONResponse({"error": "This request came from another site"}, 403)
            await refusal(scope, receive, with_headers)
            return
        await self.app(scope, receive, with_headers)


def create_app(ctx: AppContext) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        if ctx.worker is not None:
            ctx.worker.start()
        if ctx.drafts is not None:
            ctx.drafts.start()
        yield
        if ctx.worker is not None:
            ctx.worker.stop()

    app = FastAPI(
        title="Dev sim", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan
    )
    app.state.context = ctx
    app.add_middleware(Guard, hosts=frozenset({urlsplit(ctx.settings.base_url).netloc}))

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, error: StarletteHTTPException) -> Response:
        routed = isinstance(error, HTTPException)
        if _is_page(request):
            # The router's own refusals, such as an address no route has, say nothing a reader
            # of the page can use.
            message = str(error.detail) if routed or error.status_code != 404 else NO_PAGE
            return await run_in_threadpool(
                _error_page, ctx, request, error.status_code, message, error.headers
            )
        if routed:
            return JSONResponse({"error": error.detail}, error.status_code, error.headers)
        return await http_exception_handler(request, error)

    @app.exception_handler(RequestValidationError)
    async def invalid_request(request: Request, error: RequestValidationError) -> Response:
        if _is_page(request):
            return await run_in_threadpool(_error_page, ctx, request, 404, NO_PAGE)
        return await request_validation_exception_handler(request, error)

    _api_routes(app, ctx)
    _git_routes(app, ctx)
    _page_routes(app, ctx)
    return app
