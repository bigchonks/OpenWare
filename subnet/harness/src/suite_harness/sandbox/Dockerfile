# The harness sandbox image. Built from the repository's lockfiles, so every validator with the same
# main commit builds the same environment. Only this build reaches the network.
FROM ghcr.io/astral-sh/uv:0.13.7@sha256:96f40d3904aad8d0bd010539001d36c8e2188b981e1334471a90c4a1d93bb490 AS uv

FROM node:26-bookworm-slim@sha256:bc0a2afd3b74ce12222fc8bab99271e66257f021078f5f4a5d687a77d280c1d9

ARG PNPM_VERSION
ARG WASM_BINDGEN_VERSION
ARG PLAYWRIGHT_VERSION

ENV RUSTUP_HOME=/opt/rustup \
    CARGO_HOME=/opt/cargo \
    PATH=/opt/cargo/bin:/opt/venv/bin:$PATH \
    PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright \
    PNPM_STORE=/opt/pnpm-store \
    UV_PYTHON_INSTALL_DIR=/opt/python \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    TURBO_TELEMETRY_DISABLED=1 \
    NEXT_TELEMETRY_DISABLED=1 \
    CI=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl git build-essential hyperfine \
    && rm -rf /var/lib/apt/lists/*

COPY rust-toolchain.toml /opt/build/rust-toolchain.toml
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none \
    && cd /opt/build && rustup toolchain install && rustup default "$(sed -n 's/^channel = "\(.*\)"/\1/p' rust-toolchain.toml)" \
    && cargo install wasm-bindgen-cli --version "$WASM_BINDGEN_VERSION" --locked \
    && rm -rf /opt/cargo/registry /opt/cargo/git \
    && chmod -R a+rX /opt/rustup /opt/cargo

RUN npm install -g "pnpm@$PNPM_VERSION" && npm cache clean --force
COPY pnpm-lock.yaml pnpm-workspace.yaml /opt/build/
RUN cd /opt/build && pnpm fetch --frozen-lockfile --store-dir "$PNPM_STORE" && chmod -R a+rwX "$PNPM_STORE"

RUN npx -y "playwright@$PLAYWRIGHT_VERSION" install --with-deps chromium && npm cache clean --force

COPY --from=uv /uv /usr/local/bin/uv
COPY python/ /opt/build/python/
RUN cd /opt/build/python && uv sync --frozen --no-install-workspace --no-dev --python 3.12 \
    && chmod -R a+rX /opt/python /opt/venv

RUN rm -rf /opt/build
USER node
WORKDIR /w
