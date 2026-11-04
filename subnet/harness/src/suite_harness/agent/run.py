"""Runs the browser agent inside the sandbox: `python -m suite_harness.agent.run <input.json> <out dir>`."""

import json
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from playwright.sync_api import Browser as PlaywrightBrowser
from playwright.sync_api import sync_playwright

from suite_harness.agent.prompt import SYSTEM, criterion_message
from suite_harness.agent.tools import TOOLS, Browser
from suite_harness.model.client import ChatClient
from suite_shared.errors import HarnessError
from suite_shared.spec import Criterion

RESULT_LIMIT = 6_000


@dataclass(frozen=True, slots=True)
class RunSettings:
    tool: str
    base_url: str
    fixtures: Path
    seconds: int
    steps: int


def _tool_message(call_id: str, content: str) -> dict[str, Any]:
    return {"role": "tool", "tool_call_id": call_id, "content": content[:RESULT_LIMIT]}


def agent_run(
    model: ChatClient, browser: Browser, criterion: Criterion, settings: RunSettings
) -> dict[str, Any]:
    started = time.monotonic()
    fixtures = sorted(p.name for p in settings.fixtures.iterdir() if p.is_file())
    browser.open()
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": SYSTEM},
        {
            "role": "user",
            "content": criterion_message(criterion, settings.tool, fixtures)
            + "\n\n"
            + browser.snapshot(),
        },
    ]
    trace: list[dict[str, Any]] = []
    while len(trace) < settings.steps and time.monotonic() - started < settings.seconds:
        model.timeout = max(5.0, settings.seconds - (time.monotonic() - started))
        reply = model.complete(messages, TOOLS)
        messages.append(reply.message | {"role": "assistant"})
        if not reply.tool_calls:
            messages.append(
                {"role": "user", "content": "Use the tools. Finish by calling verdict."}
            )
            continue
        for call in reply.tool_calls:
            if call.name == "verdict":
                trace.append({"tool": "verdict", "arguments": call.arguments})
                verdict = "pass" if call.arguments.get("result") == "pass" else "fail"
                return _result(verdict, str(call.arguments.get("reason", "")), started, trace)
            result = browser.run(call.name, call.arguments)
            trace.append({"tool": call.name, "arguments": call.arguments, "result": result[:2000]})
            messages.append(_tool_message(call.id, result))
    limit = "step" if len(trace) >= settings.steps else "time"
    return _result("fail", f"No verdict within the {limit} limit", started, trace)


def _result(
    verdict: str, reason: str, started: float, trace: list[dict[str, Any]]
) -> dict[str, Any]:
    return {
        "verdict": verdict,
        "reason": reason,
        "seconds": round(time.monotonic() - started, 2),
        "steps": len(trace),
        "trace": trace,
    }


def _one(
    browser: PlaywrightBrowser,
    model: ChatClient,
    criterion: Criterion,
    settings: RunSettings,
    out: Path,
) -> dict[str, Any]:
    downloads = out / "downloads"
    downloads.mkdir(parents=True, exist_ok=True)
    context = browser.new_context(base_url=settings.base_url, accept_downloads=True)
    session = Browser(context, settings.tool, settings.fixtures, downloads)
    started = time.monotonic()
    try:
        result = agent_run(model, session, criterion, settings)
    except HarnessError as error:
        result = _result("error", f"{error.code}: {error.message}", started, [])
        result["code"] = error.code.value
    except Exception as error:
        result = _result("fail", f"The tool could not be driven: {error}", started, [])
    try:
        session.page.screenshot(path=str(out / "final.png"), full_page=True)
        result["screenshot"] = "final.png"
    except Exception:  # noqa: S110
        pass
    context.close()
    (out / "trace.json").write_text(json.dumps(result["trace"], indent=1))
    result["trace"] = "trace.json"
    return result


def main(input_path: Path, out: Path) -> None:
    job = json.loads(input_path.read_text())
    settings = RunSettings(
        job["tool"], job["base_url"], Path(job["fixtures"]), job["seconds"], job["steps"]
    )
    model = ChatClient(job["model_url"])
    results: dict[str, list[dict[str, Any]]] = {}
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        for item in job["criteria"]:
            criterion = Criterion(item["id"], item["given"], item["when"], item["then"])
            results[criterion.id] = [
                _one(browser, model, criterion, settings, out / criterion.id / f"run-{run + 1}")
                for run in range(job["runs"])
            ]
        browser.close()
    (out / "results.json").write_text(json.dumps(results, indent=1))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
