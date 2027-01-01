"""A coordinator, two validators and scripted miners on SQLite, with the chain replaced by a fake.

The chain fake records commitments and reveals straight into the indexer tables, so everything above
the chain runs as in production: uploads, intake, screening, the API, validator evaluation, consensus,
merges and weights. With OPENWARE_TEST_DATABASE_URL, each test runs in a
new database on that server, such as a throwaway Postgres.
"""

import os
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, event, make_url, select, text

from e2e.scenario import build_repo, change, write_evidence
from openware_chain.chain import Neuron
from openware_chain.coordinator_client import CoordinatorClient
from openware_chain.keys import Keys, dev_keys
from openware_coordinator.api import create_app
from openware_coordinator.blobs import DirectoryBlobs
from openware_coordinator.db import migrate, session_factory
from openware_coordinator.models import Round
from openware_coordinator.service import Coordinator
from openware_coordinator.settings import Settings
from openware_coordinator.uploads import accept_upload
from openware_coordinator.worker import RoundWorker
from openware_harness.pipeline import Submission as HarnessSubmission
from openware_harness.pipeline import evaluate
from openware_indexer.models import CommitmentRow, Cursor, RegistrationRow, RevealRow
from openware_miner.submit import seal_bundle
from openware_shared.claims import claim_of
from openware_shared.context import EvaluationContext
from openware_shared.sealing import Bundle, encode_commitment
from openware_validator.loop import Validator, ValidatorSettings


@event.listens_for(Engine, "before_cursor_execute")
def _refuse_nul(_c: Any, _cursor: Any, _sql: str, parameters: Any, *_: Any) -> None:
    """SQLite stores a NUL in text; Postgres, which production uses, refuses the statement."""
    rows = parameters if isinstance(parameters, list) else [parameters]
    for row in rows:
        for value in row.values() if isinstance(row, dict) else row:
            if isinstance(value, str) and "\x00" in value:
                raise ValueError("Postgres text cannot hold NUL")


def _new_database(tmp: Path) -> str:
    server = os.environ.get("OPENWARE_TEST_DATABASE_URL")
    if not server:
        return f"sqlite:///{tmp / 'coordinator.db'}"
    name = f"loop_{uuid.uuid4().hex}"
    engine = create_engine(server, isolation_level="AUTOCOMMIT")
    with engine.connect() as connection:
        connection.execute(text(f"CREATE DATABASE {name}"))
    engine.dispose()
    return make_url(server).set(database=name).render_as_string(hide_password=False)


@dataclass
class FakeChain:
    neurons_list: list[Neuron]
    owner: str
    reveals: dict[tuple[str, int], list[bytes]] = field(default_factory=dict)
    weights: dict[str, dict[int, float]] = field(default_factory=dict)
    block_number: int = 100

    def neurons(self) -> list[Neuron]:
        return self.neurons_list

    def owner_hotkey(self) -> str:
        return self.owner

    def revealed(self, hotkey: str, block: int | None = None) -> list[tuple[bytes, int]]:
        return [
            (data, at)
            for (who, at), fields in sorted(self.reveals.items())
            if who == hotkey and (block is None or at <= block)
            for data in fields
        ]

    def set_weights(self, keys: Keys, weights: dict[int, float], version_key: int) -> str:
        self.weights[keys.hotkey_ss58] = dict(weights)
        return "0-0"


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 11, 4, 12, 0, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += timedelta(seconds=seconds)


class Loop:
    def __init__(self, tmp: Path, miners: list[str]) -> None:
        self.tmp = tmp
        self.bare, self.base = build_repo(tmp / "repo")
        evidence = write_evidence(tmp / "evidence.json")
        url = _new_database(tmp)
        migrate(url)
        self.validator_keys = [dev_keys("//V1"), dev_keys("//V2")]
        self.miner_keys = {name: dev_keys(f"//{name}") for name in miners}
        owner = dev_keys("//Owner")
        neurons = [Neuron(0, owner.hotkey_ss58, owner.coldkey_ss58, 10.0, True)]
        neurons += [
            Neuron(i + 1, k.hotkey_ss58, k.coldkey_ss58, 2000.0, True)
            for i, k in enumerate(self.validator_keys)
        ]
        neurons += [
            Neuron(i + 3, k.hotkey_ss58, k.coldkey_ss58, 5.0, True)
            for i, k in enumerate(self.miner_keys.values())
        ]
        self.chain = FakeChain(neurons, owner.hotkey_ss58)
        settings = Settings(
            database_url=url,
            chain_url="",
            netuid=1,
            repo=self.bare,
            work=tmp / "coordinator-work",
            cache=tmp / "cache",
            blob_dir=tmp / "blobs",
            evidence_script=evidence,
            admin_token="secret",
        )
        self.coordinator = Coordinator(
            settings=settings,
            sessions=session_factory(url),
            keys=dev_keys("//Coordinator"),
            chain=self.chain,
            blobs=DirectoryBlobs(tmp / "blobs"),
        )
        self.clock = Clock()
        self.worker = RoundWorker(self.coordinator, self.clock)
        self.http = TestClient(create_app(self.coordinator))
        self.validators = []
        for keys in self.validator_keys:
            client = CoordinatorClient("http://testserver", keys)
            client.http = self.http
            name = keys.hotkey_ss58[:8]
            self.validators.append(
                Validator(
                    keys,
                    self.chain,
                    client,
                    ValidatorSettings(
                        state=tmp / f"validator-{name}",
                        cache=tmp / f"cache-{name}",
                        repo_url=str(self.bare),
                        evidence_script=evidence,
                    ),
                )
            )
        with self.coordinator.sessions.begin() as session:
            for neuron in neurons:
                session.add(
                    RegistrationRow(
                        block=1,
                        event_index=neuron.uid,
                        uid=neuron.uid,
                        hotkey=neuron.hotkey,
                        coldkey=neuron.coldkey,
                    )
                )

    def current_round(self) -> Round:
        with self.coordinator.sessions() as session:
            row = session.scalars(select(Round).where(Round.status == "open")).one()
            session.expunge(row)
            return row

    def main(self) -> str:
        return self.coordinator.main()

    def submit(self, miner: str, bundles: list[Bundle]) -> None:
        """Uploads every bundle and records one commitment, as `miner submit` does on a real chain."""
        keys = self.miner_keys[miner]
        row = self.current_round()
        sealed = [seal_bundle(b) for b in bundles]
        settings = self.coordinator.rounds().uploads
        projects = set(self.coordinator.projects())
        with self.coordinator.sessions.begin() as session:
            for item in sealed:
                accept_upload(
                    session, self.coordinator.blobs, keys.hotkey_ss58, item.bundle.project,
                    item.entry.bundle_sha256.hex(), row.number, item.blob, self.clock.now, settings, projects,
                )  # fmt: skip
            self.chain.block_number += 1
            session.add(
                CommitmentRow(
                    block=self.chain.block_number,
                    event_index=0,
                    hotkey=keys.hotkey_ss58,
                    reveal_round=row.close_drand_round,
                    timestamp=self.clock.now,
                )
            )
        self.pending = getattr(self, "pending", [])
        self.pending.append(
            (keys.hotkey_ss58, encode_commitment(row.number, [s.entry for s in sealed]))
        )

    def bundle(
        self,
        miner: str,
        project: str,
        directory: str,
        meets: list[str],
        seed: str | None = None,
        name: str | None = None,
        base: str | None = None,
        winner_issue: str | None = None,
        claim: float | None = None,
    ) -> Bundle:
        """A change by `miner` whose scripted markers say it meets the criteria and bugs in
        `meets`. It claims the score its own check gives, or `claim`."""
        patch, manifest = change(
            project, directory, meets, seed or miner, base or self.main(),
            name=name, winner_issue=winner_issue,
        )  # fmt: skip
        score = self.checked(manifest, patch) if claim is None else claim
        return Bundle(project, manifest | {"score": score}, patch)

    def checked(self, manifest: dict[str, Any], patch: str) -> float:
        """The score `miner check` gives, 0 when the change fails it."""
        config = self.coordinator.harness("miner-check", self.main())
        context = EvaluationContext("miner-check", "local", self.clock.now)
        report = evaluate(config, HarnessSubmission(patch, manifest, context))
        return claim_of(report, self.coordinator.scoring().score.half_value)

    def reveal_round(self) -> int:
        """Moves the clock past the open round's close and records the reveal of its commitments."""
        row = self.current_round()
        self.clock.now = row.closes_at + timedelta(seconds=1)
        self.record_reveals()
        return row.number

    def record_reveals(self) -> None:
        """Records the reveal of every commitment made since the last reveal and moves the
        indexer's cursor to now, as the indexer does once the chain has revealed them."""
        self.chain.block_number += 5
        reveal_block = self.chain.block_number
        with self.coordinator.sessions.begin() as session:
            for hotkey, fields in getattr(self, "pending", []):
                self.chain.reveals[(hotkey, reveal_block)] = fields
                for i, data in enumerate(fields):
                    session.add(
                        RevealRow(
                            block=reveal_block,
                            hotkey=hotkey,
                            field_index=i,
                            data=data,
                            timestamp=self.clock.now,
                        )
                    )
        self.pending = []
        self.index_until(self.clock.now)

    def index_until(self, moment: datetime) -> None:
        """Sets the indexer's cursor to the chain's current block, produced at `moment`."""
        with self.coordinator.sessions.begin() as session:
            session.merge(Cursor(id=1, block=self.chain.block_number, timestamp=moment))

    def validate(self) -> None:
        for validator in self.validators:
            validator.step()

    def close_round(self) -> int:
        """Closes the open round, reveals its commitments and runs it through evaluation and merging."""
        number = self.reveal_round()
        self.worker.tick()
        self.validate()
        self.worker.tick()
        self.validate()
        return number
