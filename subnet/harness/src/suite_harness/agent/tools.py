import json
import time
from pathlib import Path
from typing import Any

from playwright.sync_api import BrowserContext, FrameLocator, Locator, Page
from playwright.sync_api import Error as PlaywrightError

from suite_harness.agent.inspect_file import describe_path
from suite_harness.model.client import function_tool

SNAPSHOT_LIMIT = 12_000
ACTION_TIMEOUT_MS = 5_000

TARGET = {
    "type": "object",
    "description": "An element, found by accessible role and name.",
    "properties": {
        "frame": {"type": "string", "enum": ["tool", "shell"]},
        "role": {
            "type": "string",
            "description": "ARIA role, such as button, textbox, listitem, row, checkbox",
        },
        "name": {"type": "string", "description": "Accessible name. Empty matches any name."},
        "exact": {"type": "boolean"},
        "nth": {"type": "integer", "description": "0-based index when several elements match"},
    },
    "required": ["frame", "role", "name"],
    "additionalProperties": False,
}

MODIFIERS = {
    "type": "array",
    "items": {"type": "string", "enum": ["Alt", "Control", "ControlOrMeta", "Meta", "Shift"]},
    "description": "Keys held during the click, such as Shift to extend a selection",
}

TOOLS = [
    function_tool("snapshot", "Accessibility snapshot of the shell and the tool frame.", {}, []),
    function_tool("click", "Click an element, holding any modifier keys given.", {"target": TARGET, "modifiers": MODIFIERS}, ["target"]),
    function_tool("fill", "Replace the text in an input.", {"target": TARGET, "text": {"type": "string"}}, ["target", "text"]),
    function_tool("press", "Press a key, such as Enter, Tab, ArrowDown or Control+A.", {"key": {"type": "string"}}, ["key"]),
    function_tool("check", "Check or uncheck a checkbox or radio.", {"target": TARGET, "checked": {"type": "boolean"}}, ["target", "checked"]),
    function_tool("select_option", "Choose an option in a select element.", {"target": TARGET, "option": {"type": "string"}}, ["target", "option"]),
    function_tool("drag", "Drag one element onto another, onto its centre or its left or right half.", {"source": TARGET, "target": TARGET, "side": {"type": "string", "enum": ["left", "right"]}}, ["source", "target"]),
    function_tool(
        "choose_files",
        "Click an element that opens a file picker and choose files from the provided list.",
        {"target": TARGET, "files": {"type": "array", "items": {"type": "string"}, "minItems": 1}},
        ["target", "files"],
    ),
    function_tool("wait", "Wait for slow work to finish.", {"seconds": {"type": "number", "maximum": 5}}, ["seconds"]),
    function_tool("downloads", "List the files downloaded so far.", {}, []),
    function_tool("inspect_download", "Pages, text, rotation, bookmarks and metadata of a downloaded file.", {"name": {"type": "string"}}, ["name"]),
    function_tool(
        "verdict",
        "Finish with the verdict for the criterion.",
        {"result": {"type": "string", "enum": ["pass", "fail"]}, "reason": {"type": "string"}},
        ["result", "reason"],
    ),
]  # fmt: skip


class Browser:
    """One clean browser context per agent run, with the tool open in the shell."""

    def __init__(self, context: BrowserContext, tool: str, fixtures: Path, downloads: Path) -> None:
        self.context = context
        self.tool = tool
        self.fixtures = fixtures
        self.downloads = downloads
        self.saved: list[Path] = []
        self.page: Page = context.new_page()
        self.page.set_default_timeout(ACTION_TIMEOUT_MS)
        self.page.on("download", self._save)

    def open(self) -> None:
        self.page.goto(f"/t/{self.tool}")
        self.frame().locator("body").wait_for()
        self._settle()

    def frame(self) -> FrameLocator:
        return self.page.frame_locator(f'iframe[data-tool="{self.tool}"]')

    def _save(self, download: Any) -> None:
        name = Path(download.suggested_filename).name or "download"
        path = self.downloads / f"{len(self.saved) + 1}-{name}"
        download.save_as(path)
        self.saved.append(path)

    def _settle(self) -> None:
        self.page.wait_for_timeout(300)

    def locate(self, target: dict[str, Any]) -> Locator:
        root = self.frame() if target.get("frame") == "tool" else self.page
        name = target.get("name") or None
        locator = root.get_by_role(target["role"], name=name, exact=bool(target.get("exact")))
        count = locator.count()
        if count == 0:
            raise LookupError(f"No {target['role']} named {name!r} in the {target.get('frame')}")
        if "nth" in target:
            return locator.nth(int(target["nth"]))
        if count > 1:
            raise LookupError(f"{count} elements match; pass nth to choose one")
        return locator

    def snapshot(self) -> str:
        shell = self.page.locator("body").aria_snapshot()
        try:
            tool = self.frame().locator("body").aria_snapshot()
        except PlaywrightError as error:
            tool = f"(tool frame unavailable: {error.message})"
        text = f"Shell:\n{shell}\n\nTool frame:\n{tool}"
        return text[:SNAPSHOT_LIMIT]

    def run(self, name: str, args: dict[str, Any]) -> str:
        try:
            result = self._dispatch(name, args)
        except (LookupError, ValueError, PlaywrightError) as error:
            message = error.message if isinstance(error, PlaywrightError) else str(error)
            return f"Error: {message.splitlines()[0] if message else type(error).__name__}"
        return result

    def _dispatch(self, name: str, args: dict[str, Any]) -> str:
        if name == "snapshot":
            return self.snapshot()
        if name == "downloads":
            return json.dumps([{"name": p.name, "bytes": p.stat().st_size} for p in self.saved])
        if name == "inspect_download":
            match = [p for p in self.saved if p.name == args.get("name")]
            if not match:
                raise ValueError(f"No download named {args.get('name')!r}; call downloads first")
            return json.dumps(describe_path(match[0]))
        if name == "wait":
            time.sleep(min(float(args.get("seconds", 1)), 5))
        else:
            self._act(name, args)
        self._settle()
        return self.snapshot()

    def _act(self, name: str, args: dict[str, Any]) -> None:
        if name == "click":
            self.locate(args["target"]).click(modifiers=list(args.get("modifiers", [])))
        elif name == "fill":
            self.locate(args["target"]).fill(str(args["text"]))
        elif name == "press":
            self.page.keyboard.press(str(args["key"]))
        elif name == "check":
            self.locate(args["target"]).set_checked(bool(args["checked"]))
        elif name == "select_option":
            self.locate(args["target"]).select_option(label=str(args["option"]))
        elif name == "drag":
            self._drag(args["source"], args["target"], args.get("side"))
        elif name == "choose_files":
            self._choose(args["target"], [str(f) for f in args["files"]])
        else:
            raise ValueError(f"Unknown tool {name}")

    def _drag(self, source: dict[str, Any], target: dict[str, Any], side: str | None) -> None:
        """Drags onto the target's centre, or a point well inside its left or right half."""
        onto = self.locate(target)
        box = onto.bounding_box()
        if side is None or box is None:
            self.locate(source).drag_to(onto)
            return
        x = box["width"] * (0.15 if side == "left" else 0.85)
        self.locate(source).drag_to(onto, target_position={"x": x, "y": box["height"] / 2})

    def _choose(self, target: dict[str, Any], files: list[str]) -> None:
        paths = [self.fixtures / Path(f).name for f in files]
        missing = [p.name for p in paths if not p.is_file()]
        if missing:
            raise ValueError(f"Not in the provided files: {', '.join(missing)}")
        with self.page.expect_file_chooser(timeout=ACTION_TIMEOUT_MS) as chooser:
            self.locate(target).click()
        chooser.value.set_files([str(p) for p in paths])
