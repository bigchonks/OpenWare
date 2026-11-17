import os
from dataclasses import dataclass
from pathlib import Path


def _path(name: str) -> Path | None:
    value = os.environ.get(name)
    return Path(value) if value else None


@dataclass(frozen=True, slots=True)
class Settings:
    """Read from SUITE_* environment variables; see docs/subnet.md#coordinator."""

    database_url: str
    chain_url: str
    netuid: int
    repo: Path
    """Bare git repository holding main. Merges are pushed here."""
    work: Path
    cache: Path
    blob_dir: Path | None = None
    s3_endpoint: str = ""
    s3_bucket: str = "suite-blobs"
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

    @classmethod
    def from_env(cls) -> "Settings":
        env = os.environ
        cache = Path(env.get("SUITE_HARNESS_CACHE", Path.home() / ".cache/suite-harness"))
        return cls(
            database_url=env["SUITE_DATABASE_URL"],
            chain_url=env["SUITE_CHAIN_URL"],
            netuid=int(env["SUITE_NETUID"]),
            repo=Path(env["SUITE_REPO"]),
            work=Path(env.get("SUITE_COORDINATOR_WORK", cache / "coordinator")),
            cache=cache,
            blob_dir=_path("SUITE_BLOB_DIR"),
            s3_endpoint=env.get("SUITE_S3_ENDPOINT", ""),
            s3_bucket=env.get("SUITE_S3_BUCKET", "suite-blobs"),
            s3_access_key=env.get("SUITE_S3_ACCESS_KEY", ""),
            s3_secret_key=env.get("SUITE_S3_SECRET_KEY", ""),
            s3_secure=env.get("SUITE_S3_SECURE", "true") == "true",
            s3_region=env.get("SUITE_S3_REGION") or None,
            public_remote=env.get("SUITE_PUBLIC_REMOTE", ""),
            admin_token=env.get("SUITE_ADMIN_TOKEN", ""),
            min_validator_stake=float(env.get("SUITE_MIN_VALIDATOR_STAKE", "1000")),
            rounds_override=_path("SUITE_ROUNDS"),
            evidence_script=_path("SUITE_EVIDENCE_SCRIPT"),
            model_fake=_path("SUITE_MODEL_FAKE"),
            run_benchmarks=env.get("SUITE_BENCHMARKS", "true") == "true",
            bench_inputs=_path("SUITE_BENCH_INPUTS"),
        )
