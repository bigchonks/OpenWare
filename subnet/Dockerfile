# Coordinator, indexer, validator, releaser and updater image. Build from the subnet/ directory.
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /usr/local/bin/uv
# The harness starts its sandbox containers through the host's Docker socket.
COPY --from=docker:29.1.3-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker:29.1.3-cli /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx
# The updater recreates the validator container with Docker Compose.
COPY --from=docker:29.1.3-cli /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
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
    SUITE_HARNESS_CACHE=/cache
