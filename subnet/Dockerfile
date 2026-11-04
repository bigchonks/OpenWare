# Coordinator, indexer and validator image. Build from the subnet/ directory.
FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /usr/local/bin/uv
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
RUN uv sync --frozen --no-dev
ENV PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    SUITE_HARNESS_CACHE=/cache
