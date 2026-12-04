import os
import subprocess
from dataclasses import dataclass
from pathlib import Path


class DockerError(RuntimeError):
    pass


@dataclass(frozen=True, slots=True)
class ComposeService:
    """One service of the Docker Compose project in `directory`, whose image is set by the OPENWARE_IMAGE
    variable. Compose runs in that directory, so it reads the project's .env and keeps the
    operator's docker-compose.override.yml."""

    directory: Path
    service: str
    project: str | None = None

    def _run(self, *args: str, image: str | None = None) -> str:
        env = os.environ | ({"OPENWARE_IMAGE": image} if image else {})
        result = subprocess.run(
            args, cwd=self.directory, env=env, capture_output=True, text=True, check=False
        )
        if result.returncode != 0:
            raise DockerError(f"{' '.join(args[:3])} failed: {result.stderr.strip()[-1000:]}")
        return result.stdout.strip()

    def _compose(self, *args: str, image: str | None = None) -> str:
        project = ["--project-name", self.project] if self.project else []
        return self._run("docker", "compose", *project, *args, image=image)

    def pull(self, image: str) -> None:
        self._run("docker", "pull", "--quiet", image)

    def running_image(self) -> str | None:
        container = self._compose("ps", "--quiet", self.service)
        if not container:
            return None
        return self._run("docker", "inspect", "--format", "{{.Config.Image}}", container)

    def run(self, image: str) -> None:
        """Recreates the service on `image`, leaving the project's other services alone."""
        self._compose("up", "--detach", "--no-deps", self.service, image=image)
