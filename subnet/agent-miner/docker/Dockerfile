# The agent miner in a container, so the agent, the builds and Playwright's browsers stay off the
# host. Used by compose.yaml in this folder.
FROM node:26-bookworm-slim@sha256:bc0a2afd3b74ce12222fc8bab99271e66257f021078f5f4a5d687a77d280c1d9

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl git procps \
    && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.13.7@sha256:96f40d3904aad8d0bd010539001d36c8e2188b981e1334471a90c4a1d93bb490 /uv /usr/local/bin/uv
COPY entrypoint.sh /usr/local/bin/miner-entrypoint
COPY agent-miner.sh /usr/local/bin/agent-miner
RUN sed -i 's/\r$//' /usr/local/bin/miner-entrypoint /usr/local/bin/agent-miner \
    && chmod 755 /usr/local/bin/miner-entrypoint /usr/local/bin/agent-miner

# Claude Code goes into the home folder, which compose keeps in a volume, so it updates itself and
# its sign-in survives a rebuild.
USER node
RUN curl -fsSL https://claude.ai/install.sh | bash
USER root

# The node user's own folder is not on the image's PATH, which root uses too: the two start
# scripts add /home/node/.local/bin for the node user alone.
ENV TURBO_TELEMETRY_DISABLED=1 \
    DO_NOT_TRACK=1
ENTRYPOINT ["miner-entrypoint"]
CMD ["run"]
