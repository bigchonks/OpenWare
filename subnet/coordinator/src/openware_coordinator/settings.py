import os
from dataclasses import dataclass
from pathlib import Path

from openware_harness.sandbox.lanes import parallel_from_env


def _path(name: str) -> Path | None:
    value = os.environ.get(name)
    return Path(value) if value else None


@dataclass(frozen=True, slots=True)
class Settings:
    """Read from OPENWARE_* environment variables; see docs/subnet.md#coordinator."""

    database_url: str
    chain_url: str
    netuid: int
    repo: Path
    """Bare git repository holding main. Merges are pushed here."""
    work: Path
    cache: Path
    blob_dir: Path | None = None
    s3_endpoint: str = ""
    s3_bucket: str = "openware-blobs"
    s3_access_key: str = ""
    s3_secret_key: str = ""
    s3_secure: bool = True
    public_remote: str = ""
    """Git URL of the public repository that main is mirrored to; empty to keep main private."""
    s3_region: str | None = None
    """Cloudflare R2 needs "auto"; other stores find their region themselves."""
    admin_token: str = ""
    min_validator_stake: float = 1000.0
    rounds_override: Path | None = None
    evidence_script: Path | None = None
    model_fake: Path | None = None
    run_benchmarks: bool = True
    bench_inputs: Path | None = None
    parallel: int | None = None
    """Submissions screened, and projects merged, at once. Default: as many as the machine's
    cores and memory allow."""
    release_api: str = ""
    """The release service, for the staging review before production; empty turns it off."""
    release_token: str = ""

    @classmethod
    def from_env(cls) -> "Settings":
        env = os.environ
        cache = Path(env.get("OPENWARE_HARNESS_CACHE", Path.home() / ".cache/openware-harness"))
        return cls(
            database_url=env["OPENWARE_DATABASE_URL"],
            chain_url=env["OPENWARE_CHAIN_URL"],
            netuid=int(env["OPENWARE_NETUID"]),
            repo=Path(env["OPENWARE_REPO"]),
            work=Path(env.get("OPENWARE_COORDINATOR_WORK", cache / "coordinator")),
            cache=cache,
            blob_dir=_path("OPENWARE_BLOB_DIR"),
            s3_endpoint=env.get("OPENWARE_S3_ENDPOINT", ""),
            s3_bucket=env.get("OPENWARE_S3_BUCKET", "openware-blobs"),
            s3_access_key=env.get("OPENWARE_S3_ACCESS_KEY", ""),
            s3_secret_key=env.get("OPENWARE_S3_SECRET_KEY", ""),
            s3_secure=env.get("OPENWARE_S3_SECURE", "true") == "true",
            s3_region=env.get("OPENWARE_S3_REGION") or None,
            public_remote=env.get("OPENWARE_PUBLIC_REMOTE", ""),
            admin_token=env.get("OPENWARE_ADMIN_TOKEN", ""),
            min_validator_stake=float(env.get("OPENWARE_MIN_VALIDATOR_STAKE", "1000")),
            rounds_override=_path("OPENWARE_ROUNDS"),
            evidence_script=_path("OPENWARE_EVIDENCE_SCRIPT"),
            model_fake=_path("OPENWARE_MODEL_FAKE"),
            run_benchmarks=env.get("OPENWARE_BENCHMARKS", "true") == "true",
            bench_inputs=_path("OPENWARE_BENCH_INPUTS"),
            parallel=parallel_from_env(),
            release_api=env.get("OPENWARE_RELEASE_API", ""),
            release_token=env.get("OPENWARE_RELEASE_TOKEN", ""),
        )
