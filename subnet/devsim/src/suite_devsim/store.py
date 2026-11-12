"""The development sim's state in SQLite (WAL mode), shared by the API and the worker thread."""

import sqlite3
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS miners (
    name TEXT PRIMARY KEY, token_sha256 TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, token_sha256 TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rounds (
    number INTEGER PRIMARY KEY, base_commit TEXT NOT NULL, opens_at TEXT NOT NULL,
    closes_at TEXT NOT NULL, status TEXT NOT NULL, finished_at TEXT, project TEXT
);
CREATE TABLE IF NOT EXISTS pushes (
    miner TEXT NOT NULL, project TEXT NOT NULL, commit_sha TEXT NOT NULL, at TEXT NOT NULL,
    PRIMARY KEY (miner, project, commit_sha)
);
CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, round INTEGER NOT NULL, miner TEXT NOT NULL,
    project TEXT NOT NULL, commit_sha TEXT NOT NULL, tree TEXT NOT NULL, pushed_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued', code TEXT, value REAL NOT NULL DEFAULT 0,
    score REAL NOT NULL DEFAULT 0, changed_lines INTEGER NOT NULL DEFAULT 0, rank INTEGER,
    merged INTEGER NOT NULL DEFAULT 0, report_path TEXT, work_path TEXT, rebased_onto TEXT,
    attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS merges (
    round INTEGER NOT NULL, project TEXT NOT NULL, submission_id INTEGER NOT NULL,
    staging_before TEXT NOT NULL, staging_after TEXT NOT NULL, at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS promotions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, staging_commit TEXT, status TEXT NOT NULL,
    message TEXT, queued_at TEXT NOT NULL, started_at TEXT, finished_at TEXT, report_path TEXT
);
CREATE TABLE IF NOT EXISTS published (
    environment TEXT NOT NULL, commit_sha TEXT NOT NULL, tool TEXT NOT NULL, build TEXT NOT NULL,
    release_id TEXT, at TEXT NOT NULL
);
"""

SUBMISSION_FIELDS = {
    "status", "code", "value", "score", "changed_lines", "rank", "merged", "report_path",
    "work_path", "rebased_onto", "attempts",
}  # fmt: skip


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


class Store:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self._db.row_factory = sqlite3.Row
        self._db.execute("PRAGMA journal_mode=WAL")
        self._db.execute("PRAGMA busy_timeout=5000")
        self._db.executescript(SCHEMA)
        columns = {row["name"] for row in self._db.execute("PRAGMA table_info(rounds)")}
        if "project" not in columns:
            # Rounds were shared by every project before each project had its own; those keep
            # project NULL.
            self._db.execute("ALTER TABLE rounds ADD COLUMN project TEXT")
        self._db.execute("CREATE INDEX IF NOT EXISTS rounds_project ON rounds (project, number)")

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            self._db.execute("BEGIN IMMEDIATE")
            try:
                yield self._db
            except BaseException:
                self._db.execute("ROLLBACK")
                raise
            self._db.execute("COMMIT")

    def _all(self, sql: str, *args: Any) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(row) for row in self._db.execute(sql, args).fetchall()]

    def _one(self, sql: str, *args: Any) -> dict[str, Any] | None:
        rows = self._all(sql, *args)
        return rows[0] if rows else None

    def _run(self, sql: str, *args: Any) -> int:
        with self._lock:
            cursor = self._db.execute(sql, args)
            return int(cursor.lastrowid or 0)

    # Miners and sessions

    def add_miner(self, name: str, token_sha256: str) -> None:
        self._run(
            "INSERT INTO miners (name, token_sha256, created_at) VALUES (?, ?, ?)",
            name,
            token_sha256,
            now(),
        )

    def replace_miner_token(self, name: str, token_sha256: str) -> None:
        self._run(
            "UPDATE miners SET token_sha256 = ?, revoked_at = NULL WHERE name = ?",
            token_sha256,
            name,
        )

    def revoke_miner(self, name: str) -> bool:
        with self._lock:
            cursor = self._db.execute(
                "UPDATE miners SET revoked_at = ? WHERE name = ? AND revoked_at IS NULL",
                (now(), name),
            )
            self._db.execute(
                "DELETE FROM sessions WHERE token_sha256 IN (SELECT token_sha256 FROM miners WHERE name = ?)",
                (name,),
            )
            return cursor.rowcount > 0

    def miner(self, name: str) -> dict[str, Any] | None:
        return self._one("SELECT * FROM miners WHERE name = ?", name)

    def miners(self) -> list[dict[str, Any]]:
        return self._all("SELECT name, created_at, revoked_at FROM miners ORDER BY name")

    def miner_by_token(self, token_sha256: str) -> str | None:
        row = self._one(
            "SELECT name FROM miners WHERE token_sha256 = ? AND revoked_at IS NULL", token_sha256
        )
        return str(row["name"]) if row else None

    def add_session(self, session_id: str, token_sha256: str) -> None:
        self._run(
            "INSERT INTO sessions (id, token_sha256, created_at) VALUES (?, ?, ?)",
            session_id,
            token_sha256,
            now(),
        )

    def session_token(self, session_id: str) -> str | None:
        row = self._one("SELECT token_sha256 FROM sessions WHERE id = ?", session_id)
        return str(row["token_sha256"]) if row else None

    def delete_session(self, session_id: str) -> None:
        self._run("DELETE FROM sessions WHERE id = ?", session_id)

    # Rounds

    def current_round(self, project: str) -> dict[str, Any] | None:
        """The project's latest round."""
        return self._one(
            "SELECT * FROM rounds WHERE project = ? ORDER BY number DESC LIMIT 1", project
        )

    def last_base(self, project: str) -> str | None:
        """The base of the project's latest round, or of the latest round every project shared."""
        row = self._one(
            "SELECT base_commit FROM rounds WHERE project = ? OR project IS NULL ORDER BY number DESC LIMIT 1",
            project,
        )  # fmt: skip
        return str(row["base_commit"]) if row else None

    def unfinished_rounds(self) -> list[dict[str, Any]]:
        """Every round still open or being evaluated, oldest first."""
        return self._all("SELECT * FROM rounds WHERE status != 'done' ORDER BY number")

    def round(self, number: int) -> dict[str, Any] | None:
        return self._one("SELECT * FROM rounds WHERE number = ?", number)

    def rounds(self, limit: int = 50, project: str | None = None) -> list[dict[str, Any]]:
        if project is None:
            return self._all("SELECT * FROM rounds ORDER BY number DESC LIMIT ?", limit)
        return self._all(
            "SELECT * FROM rounds WHERE project = ? ORDER BY number DESC LIMIT ?", project, limit
        )

    def open_round(self, project: str, base_commit: str, opens_at: str, closes_at: str) -> int:
        """A new round for the project; round numbers count up across every project."""
        with self.transaction() as db:
            row = db.execute("SELECT COALESCE(MAX(number), 0) + 1 FROM rounds").fetchone()
            number = int(row[0])
            db.execute(
                "INSERT INTO rounds (number, project, base_commit, opens_at, closes_at, status) VALUES (?, ?, ?, ?, ?, 'open')",
                (number, project, base_commit, opens_at, closes_at),
            )  # fmt: skip
        return number

    def set_round(self, number: int, status: str, closes_at: str | None = None) -> None:
        finished = now() if status == "done" else None
        self._run(
            "UPDATE rounds SET status = ?, closes_at = COALESCE(?, closes_at), finished_at = COALESCE(?, finished_at) WHERE number = ?",
            status, closes_at, finished, number,
        )  # fmt: skip

    # Pushes and submissions

    def record_push(self, miner: str, project: str, commit: str, at: str) -> None:
        self._run(
            "INSERT OR IGNORE INTO pushes (miner, project, commit_sha, at) VALUES (?, ?, ?, ?)",
            miner, project, commit, at,
        )  # fmt: skip

    def push_time(self, miner: str, project: str, commit: str) -> str | None:
        row = self._one(
            "SELECT at FROM pushes WHERE miner = ? AND project = ? AND commit_sha = ?",
            miner,
            project,
            commit,
        )
        return str(row["at"]) if row else None

    def add_submission(
        self, number: int, miner: str, project: str, commit: str, tree: str, pushed_at: str
    ) -> int:
        return self._run(
            "INSERT INTO submissions (round, miner, project, commit_sha, tree, pushed_at) VALUES (?, ?, ?, ?, ?, ?)",
            number, miner, project, commit, tree, pushed_at,
        )  # fmt: skip

    def submission(self, submission_id: int) -> dict[str, Any] | None:
        return self._one("SELECT * FROM submissions WHERE id = ?", submission_id)

    def submissions(self, number: int) -> list[dict[str, Any]]:
        return self._all(
            "SELECT * FROM submissions WHERE round = ? ORDER BY rank IS NULL, rank, id", number
        )

    def miner_submissions(self, miner: str, limit: int = 50) -> list[dict[str, Any]]:
        return self._all(
            "SELECT * FROM submissions WHERE miner = ? ORDER BY id DESC LIMIT ?", miner, limit
        )

    def next_queued(self, number: int) -> dict[str, Any] | None:
        return self._one(
            "SELECT * FROM submissions WHERE round = ? AND status = 'queued' ORDER BY id LIMIT 1",
            number,
        )

    def evaluated_twin(self, number: int, tree: str, project: str) -> dict[str, Any] | None:
        """An earlier submission of the round with the same tree whose evaluation finished."""
        return self._one(
            "SELECT * FROM submissions WHERE round = ? AND tree = ? AND project = ? AND status IN ('scored', 'failed') ORDER BY id LIMIT 1",
            number, tree, project,
        )  # fmt: skip

    def update_submission(self, submission_id: int, **fields: Any) -> None:
        unknown = set(fields) - SUBMISSION_FIELDS
        if unknown:
            raise ValueError(f"Unknown submission fields: {sorted(unknown)}")
        columns = ", ".join(f"{name} = ?" for name in fields)
        self._run(f"UPDATE submissions SET {columns} WHERE id = ?", *fields.values(), submission_id)  # noqa: S608

    def requeue_running(self) -> None:
        self._run("UPDATE submissions SET status = 'queued' WHERE status = 'running'")

    # Merges, promotions and releases

    def add_merge(
        self, number: int, project: str, submission_id: int, before: str, after: str
    ) -> None:
        self._run(
            "INSERT INTO merges (round, project, submission_id, staging_before, staging_after, at) VALUES (?, ?, ?, ?, ?, ?)",
            number, project, submission_id, before, after, now(),
        )  # fmt: skip
        self.update_submission(submission_id, merged=1)

    def merges(self, number: int) -> list[dict[str, Any]]:
        return self._all("SELECT * FROM merges WHERE round = ? ORDER BY at", number)

    def add_promotion(self) -> int:
        return self._run("INSERT INTO promotions (status, queued_at) VALUES ('queued', ?)", now())

    def update_promotion(self, promotion_id: int, **fields: Any) -> None:
        allowed = {
            "staging_commit",
            "status",
            "message",
            "started_at",
            "finished_at",
            "report_path",
        }
        if set(fields) - allowed:
            raise ValueError(f"Unknown promotion fields: {sorted(set(fields) - allowed)}")
        columns = ", ".join(f"{name} = ?" for name in fields)
        self._run(f"UPDATE promotions SET {columns} WHERE id = ?", *fields.values(), promotion_id)  # noqa: S608

    def promotion(self, promotion_id: int) -> dict[str, Any] | None:
        return self._one("SELECT * FROM promotions WHERE id = ?", promotion_id)

    def promotions(self, limit: int = 20) -> list[dict[str, Any]]:
        return self._all("SELECT * FROM promotions ORDER BY id DESC LIMIT ?", limit)

    def interrupted_promotions(self) -> list[int]:
        """Marks promotions a restart cut short as failed and returns the queued ones to run again."""
        self._run(
            "UPDATE promotions SET status = 'failed', message = 'The server restarted during the promotion', finished_at = ? WHERE status = 'running'",
            now(),
        )  # fmt: skip
        return [
            int(row["id"])
            for row in self._all("SELECT id FROM promotions WHERE status = 'queued' ORDER BY id")
        ]

    def record_published(
        self, environment: str, commit: str, builds: dict[str, str], release_id: str | None
    ) -> None:
        with self.transaction() as db:
            for tool, build in sorted(builds.items()):
                db.execute(
                    "INSERT INTO published (environment, commit_sha, tool, build, release_id, at) VALUES (?, ?, ?, ?, ?, ?)",
                    (environment, commit, tool, build, release_id, now()),
                )

    def published(self, environment: str, limit: int = 10) -> list[dict[str, Any]]:
        return self._all(
            "SELECT * FROM published WHERE environment = ? ORDER BY rowid DESC LIMIT ?",
            environment,
            limit,
        )
