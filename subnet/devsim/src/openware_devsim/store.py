"""The development sim's state in SQLite (WAL mode), shared by the API and the worker thread."""

import hashlib
import sqlite3
import threading
from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

SCHEMA = """
CREATE TABLE IF NOT EXISTS miners (
    name TEXT PRIMARY KEY, token_sha256 TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, revoked_at TEXT,
    direct INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, token_sha256 TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rounds (
    id INTEGER PRIMARY KEY, base_commit TEXT NOT NULL, opens_at TEXT NOT NULL,
    closes_at TEXT NOT NULL, status TEXT NOT NULL, finished_at TEXT, project TEXT, number INTEGER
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
    attempts INTEGER NOT NULL DEFAULT 0, winner_status TEXT, winner_severity TEXT,
    penalty REAL NOT NULL DEFAULT 0, winner_report TEXT
);
CREATE TABLE IF NOT EXISTS merges (
    round INTEGER NOT NULL, project TEXT NOT NULL, submission_id INTEGER NOT NULL,
    staging_before TEXT NOT NULL, staging_after TEXT NOT NULL, at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS direct_merges (
    id INTEGER PRIMARY KEY AUTOINCREMENT, miner TEXT NOT NULL, project TEXT NOT NULL,
    commit_sha TEXT NOT NULL, pushed_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
    reason TEXT, staging_before TEXT, staging_after TEXT, finished_at TEXT,
    attempts INTEGER NOT NULL DEFAULT 0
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

SUBMISSION_ROWS = """SELECT s.*, r.number AS round_number, r.project AS round_project
FROM submissions AS s JOIN rounds AS r ON r.id = s.round"""
"""Submissions with their round's number and project, which is NULL for a shared round; `round`
is the round's id."""

SUBMISSION_FIELDS = {
    "status", "code", "value", "score", "changed_lines", "rank", "merged", "report_path",
    "work_path", "rebased_onto", "attempts", "winner_status", "winner_severity", "penalty",
    "winner_report",
}  # fmt: skip
DIRECT_FIELDS = {"status", "reason", "staging_before", "staging_after", "finished_at", "attempts"}
WINNER_COLUMNS = (
    ("winner_status", "TEXT"),
    ("winner_severity", "TEXT"),
    ("penalty", "REAL NOT NULL DEFAULT 0"),
    ("winner_report", "TEXT"),
)
"""The owner's winner check of a round's best submissions, added in place to earlier databases."""
SESSION_SECONDS = 30 * 24 * 3600
"""How long a page session lasts, on the server and as its cookie's age."""


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def _session_key(session_id: str) -> str:
    """What a session is stored under, so that a copy of the database holds no usable id."""
    return hashlib.sha256(session_id.encode()).hexdigest()


@dataclass(frozen=True, slots=True)
class Entry:
    """What a miner had pushed for a project when its round closed."""

    miner: str
    project: str
    commit: str
    tree: str
    pushed_at: str


class Store:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self._db.row_factory = sqlite3.Row
        self._db.execute("PRAGMA journal_mode=WAL")
        self._db.execute("PRAGMA busy_timeout=5000")
        self._db.executescript(SCHEMA)
        self._migrate_rounds()
        self._migrate_submissions()
        self._migrate_miners()

    def _migrate_rounds(self) -> None:
        """Earlier versions numbered rounds across every project, and before that shared them.
        Each round keeps that number as its id, which submissions, merges and frozen refs use, and
        gets its project's own number: project rounds count from 1 in each project, and shared
        rounds, whose project is NULL, keep theirs."""
        columns = {row["name"] for row in self._db.execute("PRAGMA table_info(rounds)")}
        with self.transaction() as db:
            if "project" not in columns:
                db.execute("ALTER TABLE rounds ADD COLUMN project TEXT")
            if "id" not in columns:
                db.execute("ALTER TABLE rounds RENAME COLUMN number TO id")
                db.execute("ALTER TABLE rounds ADD COLUMN number INTEGER")
                db.execute("UPDATE rounds SET number = id WHERE project IS NULL")
                db.execute(
                    "UPDATE rounds SET number = (SELECT COUNT(*) FROM rounds AS earlier WHERE earlier.project = rounds.project AND earlier.id <= rounds.id) WHERE project IS NOT NULL"
                )
            db.execute("DROP INDEX IF EXISTS rounds_project")
            db.execute(
                "CREATE UNIQUE INDEX IF NOT EXISTS rounds_project_number ON rounds (project, number)"
            )

    def _migrate_submissions(self) -> None:
        columns = {row["name"] for row in self._db.execute("PRAGMA table_info(submissions)")}
        with self.transaction() as db:
            for name, kind in WINNER_COLUMNS:
                if name not in columns:
                    db.execute(f"ALTER TABLE submissions ADD COLUMN {name} {kind}")

    def _migrate_miners(self) -> None:
        columns = {row["name"] for row in self._db.execute("PRAGMA table_info(miners)")}
        if "direct" not in columns:
            with self.transaction() as db:
                db.execute("ALTER TABLE miners ADD COLUMN direct INTEGER NOT NULL DEFAULT 0")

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
                "UPDATE miners SET revoked_at = ?, direct = 0 WHERE name = ? AND revoked_at IS NULL",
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
        return self._all("SELECT name, created_at, revoked_at, direct FROM miners ORDER BY name")

    def miner_by_token(self, token_sha256: str) -> str | None:
        row = self._one(
            "SELECT name FROM miners WHERE token_sha256 = ? AND revoked_at IS NULL", token_sha256
        )
        return str(row["name"]) if row else None

    def set_direct(self, name: str, on: bool) -> bool:
        """Lets a miner's pushes to its direct refs merge without a round, or stops that. False
        when no active miner has the name."""
        with self._lock:
            cursor = self._db.execute(
                "UPDATE miners SET direct = ? WHERE name = ? AND revoked_at IS NULL",
                (int(on), name),
            )
            return cursor.rowcount > 0

    def is_direct(self, name: str) -> bool:
        row = self._one("SELECT direct FROM miners WHERE name = ? AND revoked_at IS NULL", name)
        return bool(row and row["direct"])

    @staticmethod
    def _oldest_session() -> str:
        """The time before which a session has run out, written as `now` writes times."""
        oldest = datetime.now(UTC) - timedelta(seconds=SESSION_SECONDS)
        return oldest.isoformat(timespec="seconds")

    def add_session(self, session_id: str, token_sha256: str) -> None:
        """Starts a session, and forgets the ones that have run out. Sessions stored under their
        own id, by a version before ids were hashed, match no cookie and run out the same way."""
        with self.transaction() as db:
            db.execute("DELETE FROM sessions WHERE created_at < ?", (self._oldest_session(),))
            db.execute(
                "INSERT INTO sessions (id, token_sha256, created_at) VALUES (?, ?, ?)",
                (_session_key(session_id), token_sha256, now()),
            )

    def session_token(self, session_id: str) -> str | None:
        row = self._one(
            "SELECT token_sha256 FROM sessions WHERE id = ? AND created_at >= ?",
            _session_key(session_id),
            self._oldest_session(),
        )
        return str(row["token_sha256"]) if row else None

    def delete_session(self, session_id: str) -> None:
        self._run("DELETE FROM sessions WHERE id = ?", _session_key(session_id))

    # Rounds. A round's id is unique across the sim; its number counts within its project.

    def current_round(self, project: str) -> dict[str, Any] | None:
        """The project's latest round."""
        return self._one("SELECT * FROM rounds WHERE project = ? ORDER BY id DESC LIMIT 1", project)

    def last_base(self, project: str) -> str | None:
        """The base of the project's latest round, or of the latest round every project shared."""
        row = self._one(
            "SELECT base_commit FROM rounds WHERE project = ? OR project IS NULL ORDER BY id DESC LIMIT 1",
            project,
        )  # fmt: skip
        return str(row["base_commit"]) if row else None

    def unfinished_rounds(self) -> list[dict[str, Any]]:
        """Every round still open or being evaluated, oldest first."""
        return self._all("SELECT * FROM rounds WHERE status != 'done' ORDER BY id")

    def round(self, round_id: int) -> dict[str, Any] | None:
        return self._one("SELECT * FROM rounds WHERE id = ?", round_id)

    def numbered_round(self, project: str | None, number: int) -> dict[str, Any] | None:
        """A project's round by its number; with project None, a round every project shared."""
        if project is None:
            return self._one("SELECT * FROM rounds WHERE project IS NULL AND number = ?", number)
        return self._one("SELECT * FROM rounds WHERE project = ? AND number = ?", project, number)

    def rounds(self, limit: int = 50, project: str | None = None) -> list[dict[str, Any]]:
        if project is None:
            return self._all("SELECT * FROM rounds ORDER BY id DESC LIMIT ?", limit)
        return self._all(
            "SELECT * FROM rounds WHERE project = ? ORDER BY id DESC LIMIT ?", project, limit
        )

    def open_round(self, project: str, base_commit: str, opens_at: str, closes_at: str) -> int:
        """A new round for the project, numbered after its last; returns the round's id."""
        with self.transaction() as db:
            round_id = int(db.execute("SELECT COALESCE(MAX(id), 0) + 1 FROM rounds").fetchone()[0])
            number = db.execute(
                "SELECT COALESCE(MAX(number), 0) + 1 FROM rounds WHERE project = ?", (project,)
            ).fetchone()[0]
            db.execute(
                "INSERT INTO rounds (id, number, project, base_commit, opens_at, closes_at, status) VALUES (?, ?, ?, ?, ?, ?, 'open')",
                (round_id, number, project, base_commit, opens_at, closes_at),
            )  # fmt: skip
        return round_id

    def set_round(self, round_id: int, status: str, closes_at: str | None = None) -> None:
        finished = now() if status == "done" else None
        self._run(
            "UPDATE rounds SET status = ?, closes_at = COALESCE(?, closes_at), finished_at = COALESCE(?, finished_at) WHERE id = ?",
            status, closes_at, finished, round_id,
        )  # fmt: skip

    def close_round(self, round_id: int, entries: Sequence[Entry]) -> int:
        """Closes a round in one step: records each of `entries` that is not yet a submission of
        the round, then moves the round on, to evaluating when it has submissions and to done when
        it has none. Returns how many it has. A close that was cut short is closed again with the
        same entries, and ends with the same submissions."""
        with self.transaction() as db:
            recorded = {
                (row["miner"], row["project"])
                for row in db.execute(
                    "SELECT miner, project FROM submissions WHERE round = ?", (round_id,)
                )
            }
            for entry in entries:
                if (entry.miner, entry.project) in recorded:
                    continue
                db.execute(
                    "INSERT INTO submissions (round, miner, project, commit_sha, tree, pushed_at) VALUES (?, ?, ?, ?, ?, ?)",
                    (round_id, entry.miner, entry.project, entry.commit, entry.tree, entry.pushed_at),
                )  # fmt: skip
                recorded.add((entry.miner, entry.project))
            db.execute(
                "UPDATE rounds SET status = ?, finished_at = COALESCE(?, finished_at) WHERE id = ?",
                ("evaluating" if recorded else "done", None if recorded else now(), round_id),
            )
        return len(recorded)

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
        self, round_id: int, miner: str, project: str, commit: str, tree: str, pushed_at: str
    ) -> int:
        return self._run(
            "INSERT INTO submissions (round, miner, project, commit_sha, tree, pushed_at) VALUES (?, ?, ?, ?, ?, ?)",
            round_id, miner, project, commit, tree, pushed_at,
        )  # fmt: skip

    def submission(self, submission_id: int) -> dict[str, Any] | None:
        return self._one(f"{SUBMISSION_ROWS} WHERE s.id = ?", submission_id)

    def submissions(self, round_id: int) -> list[dict[str, Any]]:
        return self._all(
            f"{SUBMISSION_ROWS} WHERE s.round = ? ORDER BY s.rank IS NULL, s.rank, s.id", round_id
        )

    def miner_submissions(self, miner: str, limit: int = 50) -> list[dict[str, Any]]:
        return self._all(
            f"{SUBMISSION_ROWS} WHERE s.miner = ? ORDER BY s.id DESC LIMIT ?", miner, limit
        )

    def next_queued(self, round_id: int) -> dict[str, Any] | None:
        return self._one(
            f"{SUBMISSION_ROWS} WHERE s.round = ? AND s.status = 'queued' ORDER BY s.id LIMIT 1",
            round_id,
        )

    def evaluated_twin(self, round_id: int, tree: str, project: str) -> dict[str, Any] | None:
        """An earlier submission of the round with the same tree whose evaluation finished."""
        return self._one(
            f"{SUBMISSION_ROWS} WHERE s.round = ? AND s.tree = ? AND s.project = ? AND s.status IN ('scored', 'failed') ORDER BY s.id LIMIT 1",
            round_id, tree, project,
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
        self, round_id: int, project: str, submission_id: int, before: str, after: str
    ) -> None:
        with self.transaction() as db:
            db.execute(
                "INSERT INTO merges (round, project, submission_id, staging_before, staging_after, at) VALUES (?, ?, ?, ?, ?, ?)",
                (round_id, project, submission_id, before, after, now()),
            )  # fmt: skip
            db.execute("UPDATE submissions SET merged = 1 WHERE id = ?", (submission_id,))

    def merges(self, round_id: int) -> list[dict[str, Any]]:
        return self._all("SELECT * FROM merges WHERE round = ? ORDER BY at", round_id)

    def project_merges(self, project: str) -> list[dict[str, Any]]:
        """The project's merges, newest first, each with its submission's report."""
        return self._all(
            "SELECT m.staging_after, m.at, s.report_path FROM merges AS m"
            " JOIN submissions AS s ON s.id = m.submission_id"
            " WHERE m.project = ? ORDER BY m.at DESC, m.rowid DESC",
            project,
        )

    # Direct merges

    def add_direct(self, miner: str, project: str, commit: str) -> int | None:
        """Queues a direct push, in place of any the miner still has queued for the project: the
        ref holds one commit, so the newest push is the one to merge. None when this commit is
        queued, running or merged already."""
        with self.transaction() as db:
            known = db.execute(
                "SELECT 1 FROM direct_merges WHERE miner = ? AND project = ? AND commit_sha = ?"
                " AND status IN ('queued', 'running', 'merged')",
                (miner, project, commit),
            ).fetchone()
            if known is not None:
                return None
            db.execute(
                "UPDATE direct_merges SET status = 'replaced', finished_at = ?,"
                " reason = 'A later push took its place' WHERE miner = ? AND project = ?"
                " AND status = 'queued'",
                (now(), miner, project),
            )
            cursor = db.execute(
                "INSERT INTO direct_merges (miner, project, commit_sha, pushed_at) VALUES (?, ?, ?, ?)",
                (miner, project, commit, now()),
            )
            return int(cursor.lastrowid or 0)

    def next_direct(self) -> dict[str, Any] | None:
        return self._one(
            "SELECT * FROM direct_merges WHERE status IN ('queued', 'running') ORDER BY id LIMIT 1"
        )

    def update_direct(self, direct_id: int, **fields: Any) -> None:
        unknown = set(fields) - DIRECT_FIELDS
        if unknown:
            raise ValueError(f"Unknown direct merge fields: {sorted(unknown)}")
        columns = ", ".join(f"{name} = ?" for name in fields)
        self._run(f"UPDATE direct_merges SET {columns} WHERE id = ?", *fields.values(), direct_id)  # noqa: S608

    def direct_merges(
        self, limit: int = 50, miner: str | None = None, project: str | None = None
    ) -> list[dict[str, Any]]:
        """Direct pushes and what became of them, newest first."""
        return self._all(
            "SELECT * FROM direct_merges WHERE (? IS NULL OR miner = ?) AND (? IS NULL OR project = ?)"
            " ORDER BY id DESC LIMIT ?",
            miner, miner, project, project, limit,
        )  # fmt: skip

    def direct(self, direct_id: int) -> dict[str, Any] | None:
        return self._one("SELECT * FROM direct_merges WHERE id = ?", direct_id)

    def landed(self, miner: str, project: str, limit: int = 50) -> list[dict[str, Any]]:
        """The miner's direct pushes to the project that merged, newest first."""
        return self._all(
            "SELECT commit_sha, staging_after FROM direct_merges WHERE miner = ? AND project = ?"
            " AND status = 'merged' ORDER BY id DESC LIMIT ?",
            miner, project, limit,
        )  # fmt: skip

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
