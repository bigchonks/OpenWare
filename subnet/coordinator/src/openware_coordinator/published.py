"""Published answers kept as the bytes they are sent as. A ledger record and the reports of a
finalized round never change, so each is read from the database and written as JSON once, however
often it is asked for."""

import json
import threading
from collections import OrderedDict
from collections.abc import AsyncIterator, Callable
from typing import Any

from sqlalchemy.orm import Session, sessionmaker

from openware_coordinator.ledger_store import latest, records

READ_AT_ONCE = 5_000
RECORDS_PER_CHUNK = 200
ANSWERS_KEPT = 32


def encoded(data: Any) -> bytes:
    return json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode()


class LedgerText:
    def __init__(self, sessions: sessionmaker[Session]) -> None:
        self.sessions = sessions
        self._lock = threading.Lock()
        self._records: list[bytes] = []
        self._last_hash = ""

    def page(self, after: int, limit: int) -> list[bytes]:
        """The records after sequence number `after`, at most `limit`, each as JSON."""
        with self._lock:
            self._catch_up()
            start = max(0, after + 1)
            return self._records[start : start + limit]

    def _catch_up(self) -> None:
        with self.sessions() as session:
            newest = latest(session)
            if newest is None or newest.seq < len(self._records) - 1:
                # Another database, such as a restored backup.
                self._records, self._last_hash = [], ""
            if newest is None or (
                newest.seq == len(self._records) - 1 and newest.hash == self._last_hash
            ):
                return
            if newest.seq == len(self._records) - 1:
                self._records, self._last_hash = [], ""
            while len(self._records) <= newest.seq:
                found = records(session, len(self._records) - 1, READ_AT_ONCE)
                if not found:
                    return
                self._records += [encoded(record.to_json()) for record in found]
                self._last_hash = found[-1].hash


async def json_list(items: list[bytes]) -> AsyncIterator[bytes]:
    """A JSON list of `items`, in chunks, so that a slow reader holds no copy of it all."""
    yield b"["
    for at in range(0, len(items), RECORDS_PER_CHUNK):
        chunk = b",".join(items[at : at + RECORDS_PER_CHUNK])
        yield (b"," if at else b"") + chunk
    yield b"]"


class KeptAnswers:
    """The last few answers of one kind, each made once also when many ask for it together."""

    def __init__(self, count: int = ANSWERS_KEPT) -> None:
        self.count = count
        self._lock = threading.Lock()
        self._answers: OrderedDict[int, bytes] = OrderedDict()

    def get(self, key: int, make: Callable[[], Any]) -> bytes:
        with self._lock:
            found = self._answers.get(key)
            if found is None:
                found = encoded(make())
                self._answers[key] = found
                if len(self._answers) > self.count:
                    self._answers.popitem(last=False)
            self._answers.move_to_end(key)
            return found
