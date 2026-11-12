"""The development sim's HTTP surface: JSON routes, git smart HTTP and the results pages.

Nothing is readable without a key.
"""

import json
import re
from collections.abc import AsyncIterator, Callable, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Any
from urllib.parse import parse_qs

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import (
    HTMLResponse,
    JSONResponse,
    PlainTextResponse,
    RedirectResponse,
    Response,
)

from suite_devsim import VERSION, gitrepo, pages
from suite_devsim.auth import SESSION_COOKIE, Auth, Identity, issue_miner_token, require
from suite_devsim.githook import rounds_text
from suite_devsim.gitserve import serve_git
from suite_devsim.settings import Settings
from suite_devsim.snapshot import retirable
from suite_devsim.store import Store, now
from suite_devsim.worker import Operations, Worker
from suite_harness.local.base import load_base
from suite_releaser.client import ReleaseApiError

STEP = re.compile(r"^[a-z0-9-]{1,40}$")


@dataclass
class AppContext:
    settings: Settings
    store: Store
    auth: Auth
    ops: Operations
    worker: Worker | None = None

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
        for ref in gitrepo.miner_refs(self.settings.repo):
            if ref.miner == miner:
                self.store.record_push(ref.miner, ref.project, ref.commit, now())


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


def _round_json(ctx: AppContext, number: int) -> dict[str, Any]:
    row = ctx.store.round(number)
    if row is None:
        raise HTTPException(404, "Unknown round")
    submissions = [
        {k: v for k, v in s.items() if k not in ("report_path", "work_path")}
        for s in ctx.store.submissions(number)
    ]
    return {**row, "submissions": submissions, "merges": ctx.store.merges(number)}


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
    return found


def _current_json(ctx: AppContext, who: Identity) -> dict[str, Any]:
    """Each project's round. Projects have rounds of their own, each on its own clock."""
    return {
        "now": now(),
        "git_url": ctx.settings.git_url,
        "projects": {project: _project_round(ctx, who, project) for project in ctx.ops.projects()},
    }


def _logs(ctx: AppContext, submission: dict[str, Any]) -> dict[str, str]:
    path = submission.get("report_path")
    folder = Path(path).parent / "logs" if path else None
    if folder is None or not folder.is_dir():
        return {}
    return {log.stem: log.read_text(errors="replace") for log in sorted(folder.glob("*.log"))}


def _releases(ctx: AppContext) -> dict[str, Any]:
    api = ctx.ops.publisher.api
    if api is None:
        return {"publishing": {"commit": "", "builds": "off"}}
    try:
        state = api.state()
    except ReleaseApiError as error:
        return {"release service": {"commit": "", "builds": str(error)}}
    found = {}
    for environment in ("staging", "production"):
        release = state["environments"][environment]["current"] or {}
        tools = [t for t in release.get("tools", []) if t.get("project") in ctx.ops.projects()]
        found[environment] = {
            "commit": release.get("commit", ""),
            "builds": ", ".join(f"{t['id']} {t['build'][:8]} ({t['commit'][:9]})" for t in tools)
            or "none",
        }
    return found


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

    @app.get("/api/rounds/{number}")
    def round_detail(number: int, _: Viewer) -> dict[str, Any]:
        return _round_json(ctx, number)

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
        return {
            "submission": {k: v for k, v in row.items() if k not in ("report_path", "work_path")},
            "report": ctx.report(row),
        }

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

    @app.get("/api/me")
    def me(who: Miner) -> dict[str, Any]:
        return {"name": who.name, "pushes": ctx.pushes(who.name), "submissions": [
            {k: v for k, v in s.items() if k not in ("report_path", "work_path")} for s in ctx.store.miner_submissions(who.name)
        ]}  # fmt: skip

    _owner_api(app, ctx)


def _owner_api(app: FastAPI, ctx: AppContext) -> None:
    def queue(kind: str, argument: int = 0) -> None:
        if ctx.worker is None:
            raise HTTPException(503, "The worker is not running")
        ctx.worker.submit(kind, argument)

    @app.post("/api/owner/miners")
    async def add_miner(request: Request, _: Owner) -> dict[str, str]:
        body = await request.json()
        try:
            token = issue_miner_token(ctx.store, str(body.get("name", "")))
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
        return {"name": body["name"], "token": token}

    @app.delete("/api/owner/miners/{name}")
    def revoke(name: str, _: Owner) -> dict[str, bool]:
        return {"revoked": ctx.store.revoke_miner(name)}

    @app.post("/api/owner/rounds/close")
    def close(_: Owner, project: str | None = None) -> dict[str, Any]:
        """Closes every project's open round now, or only `?project=<project>`'s."""
        if project is not None and project not in ctx.ops.projects():
            raise HTTPException(404, "Unknown project")
        closed = ctx.worker.close_now(project) if ctx.worker else []
        return {"closing": bool(closed), "projects": closed}

    @app.post("/api/owner/update")
    async def update(request: Request, _: Owner) -> dict[str, Any]:
        body = (await request.body()).strip()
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

    @app.post("/api/owner/promote")
    def promote(_: Owner) -> dict[str, int]:
        promotion = ctx.store.add_promotion()
        queue("promote", promotion)
        return {"id": promotion}

    @app.get("/api/owner/promotions/{promotion_id}")
    def promotion(promotion_id: int, _: Owner) -> dict[str, Any]:
        row = ctx.store.promotion(promotion_id)
        if row is None:
            raise HTTPException(404, "Unknown promotion")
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
    ctx.ops.retire.update(retire)
    ctx.ops.reset.update(config.projects[name].tool_dir for name in reset)
    ctx.worker.submit("update")


def _git_routes(app: FastAPI, ctx: AppContext) -> None:
    @app.api_route("/git/{path:path}", methods=["GET", "POST"])
    async def git(path: str, request: Request) -> Response:
        who = ctx.auth.from_request(request)
        if who is None:
            return PlainTextResponse(
                "A devsim key is required", 401, {"WWW-Authenticate": 'Basic realm="devsim"'}
            )
        if not path.startswith("repo.git/") or ".." in path:
            raise HTTPException(404, "Unknown repository")
        pushing = (
            path.endswith("git-receive-pack")
            or request.query_params.get("service") == "git-receive-pack"
        )
        if pushing and who.kind != "miner":
            raise HTTPException(403, "Only miner tokens can push")
        extra = {
            "REMOTE_USER": who.name,
            "SUITE_DEVSIM_HTTP": "1",
            "SUITE_DEVSIM_MINER": who.name if who.kind == "miner" else "",
            "SUITE_DEVSIM_ROUNDS": rounds_text(ctx.open_rounds()),
            "SUITE_DEVSIM_PROJECTS": ",".join(ctx.ops.projects()),
        }
        after = (
            (lambda: ctx.record_pushes(who.name)) if pushing and request.method == "POST" else None
        )
        return await serve_git(request, ctx.settings.data, path, extra, after)


def notices(ctx: AppContext) -> list[str]:
    found = []
    if ctx.worker and ctx.worker.last_error:
        found.append(f"The worker reported: {ctx.worker.last_error}")
    if ctx.worker and ctx.worker.clock_error:
        found.append(f"The round clock reported: {ctx.worker.clock_error}")
    found += list(ctx.problems().values())
    return found + ([ctx.ops.update_problem] if ctx.ops.update_problem else [])


def viewer(identity: Identity) -> pages.Viewer:
    return pages.Viewer(identity.kind, identity.name)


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
        form = parse_qs((await request.body()).decode(errors="replace"))
        identity = ctx.auth.by_token(form.get("token", [""])[0].strip())
        if identity is None:
            return HTMLResponse(pages.login_page("That key is not valid."), 401)
        response = RedirectResponse("/", 303)
        response.set_cookie(
            SESSION_COOKIE, ctx.auth.start_session(identity), httponly=True, samesite="strict",
            secure=ctx.settings.secure_cookies, max_age=30 * 24 * 3600,
        )  # fmt: skip
        return response

    @app.post("/logout")
    def logout(request: Request) -> Response:
        session = request.cookies.get(SESSION_COOKIE)
        if session:
            ctx.store.delete_session(session)
        response = RedirectResponse("/login", 303)
        response.delete_cookie(SESSION_COOKIE)
        return response

    @app.get("/", response_class=HTMLResponse)
    def index(request: Request) -> Response:
        identity = who(request)
        if identity is None:
            return to_login()
        rounds = ctx.store.rounds()
        merges = {r["number"]: len(ctx.store.merges(r["number"])) for r in rounds}
        current = {p: ctx.store.current_round(p) for p in ctx.ops.projects()}
        return HTMLResponse(
            pages.index_page(ctx.info(), current, rounds, merges, viewer(identity), notices(ctx))
        )

    @app.get("/rounds/{number}", response_class=HTMLResponse)
    def round_page(number: int, request: Request) -> Response:
        identity = who(request)
        if identity is None:
            return to_login()
        data = _round_json(ctx, number)
        submissions = ctx.store.submissions(number)
        newly = {}
        for row in submissions:
            score = ctx.report(row).get("score") or {}
            newly[row["id"]] = len(score.get("features", [])) + len(score.get("bugs", []))
        return HTMLResponse(
            pages.round_page(ctx.info(), data, submissions, data["merges"], newly, viewer(identity))
        )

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
            ctx.info(), row, ctx.report(row), diff, _logs(ctx, row), spec, viewer(identity)
        )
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

    _owner_pages(app, ctx, who, to_login)


def _owner_pages(
    app: FastAPI,
    ctx: AppContext,
    who: Callable[..., Identity | None],
    to_login: Callable[[], RedirectResponse],
) -> None:
    def render(issued: tuple[str, str] | None = None, problem: str = "") -> HTMLResponse:
        page = pages.owner_page(
            ctx.info(),
            ctx.store.miners(),
            ctx.store.promotions(),
            _releases(ctx),
            issued,
            notices(ctx),
            problem,
        )
        return HTMLResponse(page, 409 if problem else 200)

    @app.get("/owner", response_class=HTMLResponse)
    def owner_page(request: Request) -> Response:
        return render() if who(request, "owner") else to_login()

    @app.post("/owner/miners")
    async def add(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        name = (
            parse_qs((await request.body()).decode(errors="replace")).get("name", [""])[0].strip()
        )
        try:
            return render((name, issue_miner_token(ctx.store, name)))
        except ValueError as error:
            return render(problem=str(error))

    @app.post("/owner/update")
    async def update(request: Request) -> Response:
        if not who(request, "owner"):
            return to_login()
        form = parse_qs((await request.body()).decode(errors="replace"))
        try:
            queue_update(ctx, form.get("retire", [""])[0].split())
        except HTTPException as error:
            return render(problem=str(error.detail))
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
        if ctx.worker is None or action not in ("promote", "republish", "close"):
            raise HTTPException(404, "Unknown action")
        if action == "promote":
            ctx.worker.submit("promote", ctx.store.add_promotion())
        elif action == "close":
            ctx.worker.close_now()
        else:
            ctx.worker.submit(action)
        return RedirectResponse("/owner" if action != "close" else "/", 303)


def create_app(ctx: AppContext) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        if ctx.worker is not None:
            ctx.worker.start()
        yield
        if ctx.worker is not None:
            ctx.worker.stop()

    app = FastAPI(
        title="Dev sim", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan
    )
    app.state.context = ctx

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, error: HTTPException) -> JSONResponse:
        return JSONResponse({"error": error.detail}, error.status_code, error.headers)

    _api_routes(app, ctx)
    _git_routes(app, ctx)
    _page_routes(app, ctx)
    return app
