import os
from dataclasses import dataclass
from pathlib import Path

DEFAULT_DATA = Path(os.environ.get("OPENWARE_DEVSIM_DATA", "/root/.openware-dev/sim"))
DEFAULT_SOURCE = Path("/root/saas-subnet")


@dataclass(frozen=True, slots=True)
class Settings:
    data: Path = DEFAULT_DATA
    source: Path = DEFAULT_SOURCE
    host: str = "127.0.0.1"
    port: int = 8180
    public_url: str | None = None
    serve_ports: tuple[int, int] = (8181, 8182)
    release_api: str | None = "http://127.0.0.1:8176"
    release_token_file: Path = Path("/root/.openware-dev/admin-token")
    environments_file: Path = Path("/root/.openware-dev/environments.json")
    """The platform's environments, as its stack reads them: where desktop apps look for updates."""
    accounts_env_file: Path = Path("/root/.openware-dev/accounts.env")
    """The accounts service's sign-in credentials, as the platform's stack reads them."""
    update_key_file: Path = Path("/root/.openware-dev/update-key.pem")
    """The Ed25519 private key that signs desktop downloads."""
    round_minutes: float | None = None
    reconcile_seconds: float = 60
    jobs: int = 3

    @property
    def repo(self) -> Path:
        return self.data / "repo.git"

    @property
    def db(self) -> Path:
        return self.data / "devsim.db"

    @property
    def cache(self) -> Path:
        return self.data / "cache"

    @property
    def reports(self) -> Path:
        return self.data / "reports"

    @property
    def promotions(self) -> Path:
        return self.data / "promotions"

    @property
    def owner_token_file(self) -> Path:
        return self.data / "owner-token"

    @property
    def pending_update_file(self) -> Path:
        """The owner update that is queued and not yet applied or refused, if there is one."""
        return self.data / "pending-update.json"

    @property
    def update_problem_file(self) -> Path:
        """Why the last owner update was not applied, until one is."""
        return self.data / "update-problem.txt"

    @property
    def base_url(self) -> str:
        return (self.public_url or f"http://{self.host}:{self.port}").rstrip("/")

    @property
    def git_url(self) -> str:
        return f"{self.base_url}/git/repo.git"

    @property
    def secure_cookies(self) -> bool:
        return (self.public_url or "").startswith("https://")


def ports(text: str) -> tuple[int, int]:
    first, second = (int(part) for part in text.split(","))
    return first, second
