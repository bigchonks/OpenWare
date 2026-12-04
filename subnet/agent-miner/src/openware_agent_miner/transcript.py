"""Readable lines of what the agent does, for the agent log and the miner's page: Claude Code's
stream-json events, and the API agent's messages and tool calls. Other output passes unchanged."""

import json
from datetime import UTC, datetime
from typing import Any

CLIP = 200
KEY_ARGUMENTS = ("command", "argv", "file_path", "path", "pattern", "url", "description", "query")


def clip(text: str, limit: int = CLIP) -> str:
    line = " ".join(text.split())
    return line if len(line) <= limit else f"{line[: limit - 3]}..."


def started_line(moment: datetime) -> str:
    """The line that opens each agent run in the log."""
    return f"--- Agent run started at {moment.astimezone(UTC):%H:%M:%S} UTC ---"


def call_line(name: str, arguments: dict[str, Any]) -> str:
    """`> Bash: pnpm test`: the tool and the argument that says most about the call."""
    for key in KEY_ARGUMENTS:
        value = arguments.get(key)
        if isinstance(value, list):
            value = " ".join(str(part) for part in value)
        if isinstance(value, str) and value.strip():
            return f"> {name}: {clip(value)}"
    return f"> {name}"


def _content(event: dict[str, Any]) -> list[Any]:
    message = event.get("message")
    content = message.get("content") if isinstance(message, dict) else None
    return content if isinstance(content, list) else []


def _result_text(block: dict[str, Any]) -> str:
    content = block.get("content")
    if isinstance(content, list):
        content = " ".join(str(part.get("text", "")) for part in content if isinstance(part, dict))
    return str(content or "")


def _event_lines(event: dict[str, Any]) -> list[str]:
    kind = event.get("type")
    if kind == "system" and event.get("subtype") == "init":
        return [f"Claude Code started with {event.get('model') or 'its default model'}"]
    if kind == "assistant":
        lines = []
        for block in _content(event):
            if not isinstance(block, dict):
                continue
            if block.get("type") == "text" and str(block.get("text", "")).strip():
                lines.append(str(block["text"]).strip())
            elif block.get("type") == "tool_use":
                arguments = block.get("input")
                lines.append(
                    call_line(
                        str(block.get("name")), arguments if isinstance(arguments, dict) else {}
                    )
                )
        return lines
    if kind == "user":
        return [
            f"  error: {clip(_result_text(block))}"
            for block in _content(event)
            if isinstance(block, dict)
            and block.get("type") == "tool_result"
            and block.get("is_error")
        ]
    if kind == "result":
        if event.get("subtype") == "success":
            return [f"Finished: {clip(str(event.get('result') or ''), 600)}"]
        return [f"Stopped: {event.get('subtype') or 'unknown reason'}"]
    return []


def readable(line: str) -> list[str]:
    """The lines to show for one line of agent output."""
    stripped = line.strip()
    if not stripped.startswith("{"):
        return [line.rstrip("\r\n")] if stripped else []
    try:
        event = json.loads(stripped)
    except ValueError:
        return [line.rstrip("\r\n")]
    return _event_lines(event) if isinstance(event, dict) else [stripped]
