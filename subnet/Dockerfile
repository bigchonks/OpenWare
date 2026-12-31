# Coordinator, indexer, validator, releaser and updater image. Build from the subnet/ directory.
FROM python:3.12-slim@sha256:5e2bdb1b0d542d5039cffb8181c65930093949194a65c365dfb1b0fe13a4fa5b
COPY --from=ghcr.io/astral-sh/uv:0.13.7@sha256:96f40d3904aad8d0bd010539001d36c8e2188b981e1334471a90c4a1d93bb490 /uv /usr/local/bin/uv
# The harness starts its sandbox containers through the host's Docker socket.
COPY --from=docker:29.1.3-cli@sha256:4fa0ee1f3a7e4354c4ea34558b6d4ee32859baf4973d4c8ccc8e7fe3dd730c04 /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker:29.1.3-cli@sha256:4fa0ee1f3a7e4354c4ea34558b6d4ee32859baf4973d4c8ccc8e7fe3dd730c04 /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx
# The updater recreates the validator container with Docker Compose.
COPY --from=docker:29.1.3-cli@sha256:4fa0ee1f3a7e4354c4ea34558b6d4ee32859baf4973d4c8ccc8e7fe3dd730c04 /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
RUN apt-get update && apt-get install -y --no-install-recommends git openssh-client tini && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY pyproject.toml uv.lock LICENSE ./
COPY shared shared
COPY harness harness
COPY miner miner
COPY chain chain
COPY indexer indexer
COPY coordinator coordinator
COPY validator validator
COPY simulator simulator
COPY releaser releaser
COPY updater updater
COPY devsim devsim
COPY agent-miner agent-miner
RUN uv sync --frozen --no-dev
ENV PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    OPENWARE_HARNESS_CACHE=/cache
# Reaps the orphans of git and the sandbox: Python as PID 1 would keep them until the host runs out.
ENTRYPOINT ["tini", "--"]
