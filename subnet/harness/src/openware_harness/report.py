import hashlib
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from openware_shared.errors import HarnessError
from openware_shared.schemas import problems

HARNESS_VERSION = "0.2.0"
REPORT_SCHEMA = "score-report.schema.json"


def sha256(data: str | bytes) -> str:
    encoded = data.encode(errors="surrogatepass") if isinstance(data, str) else data
    return hashlib.sha256(encoded).hexdigest()


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def error_block(error: HarnessError | None) -> dict[str, Any] | None:
    if error is None:
        return None
    block: dict[str, Any] = {"code": error.code.value, "message": error.message[:20_000]}
    if error.gate:
        block["gate"] = error.gate
    return block


def status_of(error: HarnessError | None) -> str:
    if error is None:
        return "scored"
    return "failed" if error.code.is_miner_fault else "error"


def check_report(report: dict[str, Any], schema_dir: Path) -> list[str]:
    return problems(schema_dir, REPORT_SCHEMA, report)
