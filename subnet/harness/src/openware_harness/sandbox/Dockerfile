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

# Native tools: a desktop session for their tests (a virtual display, a window manager, the
# accessibility bus, PulseAudio with ALSA routed to it, xdotool and a screen grabber, and strace,
# which watches the tool's connections and programs in the winner check), and the libraries their
# crates build against, clang and wasi-libc for their C code in a browser.
# tests/harness/native-session.sh starts the session.
RUN apt-get update \
    && apt-get install -y --no-install-recommends xvfb x11-utils openbox dbus-x11 at-spi2-core xdotool \
        imagemagick pulseaudio pulseaudio-utils libasound2-plugins libgl1-mesa-dri libegl1 strace \
        pkg-config cmake libasound2-dev libgtk-3-dev libwayland-dev libxkbcommon-dev libopus-dev \
        liblilv-dev clang lld llvm wasi-libc \
    && rm -rf /var/lib/apt/lists/*

# Native tools' crates, vendored from their lockfiles, so native builds run offline.
# scripts/native-vendor.sh links this folder as target/native-vendor when OPENWARE_NATIVE_VENDOR is set.
COPY scripts/ /opt/build/scripts/
COPY native/ /opt/build/native/
RUN set -e; manifests=""; \
    for manifest in /opt/build/native/tools/*/Cargo.toml /opt/build/native/packages/native-sdk/Cargo.toml; do \
        [ -f "$manifest" ] || continue; \
        mkdir -p "$(dirname "$manifest")/src" && echo 'fn main() {}' > "$(dirname "$manifest")/src/main.rs"; \
        touch "$(dirname "$manifest")/src/lib.rs"; \
        if [ -z "$manifests" ]; then manifests="--manifest-path $manifest"; else manifests="$manifests --sync $manifest"; fi; \
    done; \
    if [ -n "$manifests" ]; then \
        CARGO_HOME=/tmp/vendor-home cargo vendor --quiet --locked $manifests /opt/native-vendor > /dev/null; \
        bash /opt/build/scripts/native-vendor-patch.sh /opt/native-vendor; \
        rm -rf /tmp/vendor-home; chmod -R a+rX /opt/native-vendor; \
    fi
ENV OPENWARE_NATIVE_VENDOR=/opt/native-vendor

RUN npm install -g "pnpm@$PNPM_VERSION" && npm cache clean --force
COPY pnpm-lock.yaml pnpm-workspace.yaml /opt/build/
RUN cd /opt/build && pnpm fetch --frozen-lockfile --store-dir "$PNPM_STORE" && chmod -R a+rwX "$PNPM_STORE"

# Chromium serves benchmarks; the winner check runs in all three browsers.
RUN npx -y "playwright@$PLAYWRIGHT_VERSION" install --with-deps chromium firefox webkit && npm cache clean --force

# PostgreSQL for the accounts API that tests/harness/serve.sh serves, in the version the local stack
# and the accounts unit tests run. It comes from the PostgreSQL project's repository for bookworm,
# signed by the key that Debian's postgresql-common ships. The cluster is created here
# and each container copies it to /tmp, so any uid can run it on the read-only root.
RUN mkdir -p /etc/postgresql-common/createcluster.d \
    && echo "create_main_cluster = false" > /etc/postgresql-common/createcluster.d/harness.conf \
    && apt-get update \
    && apt-get install -y --no-install-recommends postgresql-common \
    && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" \
        > /etc/apt/sources.list.d/pgdg.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends postgresql-17 \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o postgres -g postgres /opt/postgres \
    && ln -s /usr/lib/postgresql/17/bin /opt/postgres/bin \
    && runuser -u postgres -- /opt/postgres/bin/initdb --pgdata /opt/postgres/template \
        --username postgres --auth trust --encoding UTF8 --locale C.UTF-8 --no-sync --wal-segsize 1 \
    && printf "%s\n" "listen_addresses = ''" "unix_socket_directories = '/tmp/postgres'" \
        "fsync = off" "synchronous_commit = off" "full_page_writes = off" \
        >> /opt/postgres/template/postgresql.conf \
    && chmod -R a+rX /opt/postgres

COPY --from=uv /uv /usr/local/bin/uv
COPY python/ /opt/build/python/
RUN cd /opt/build/python && uv sync --frozen --no-install-workspace --no-dev --python 3.12 \
    && chmod -R a+rX /opt/python /opt/venv

RUN rm -rf /opt/build
USER node
WORKDIR /w
