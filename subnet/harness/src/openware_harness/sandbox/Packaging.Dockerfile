# The packaging image: what desktop downloads are compiled with. Packaging compiles tools' code, so
# it runs as the sandbox does: no network, no secret, and only the repository it packages mounted.
# Built from the repository's Rust toolchain file and the lockfiles of the native tools and the
# desktop window, whose crates it vendors, so every build of a commit compiles offline alike.
# Debian trixie, for MinGW-w64 12: C code compiled with stack protection, as Opus is, links against
# the functions it calls, which bookworm's MinGW lacks.
FROM node:26-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389

ENV RUSTUP_HOME=/opt/rustup \
    CARGO_HOME=/opt/cargo \
    PATH=/opt/cargo/bin:$PATH

# Native tools' libraries, as in the sandbox image, WebKitGTK for the desktop window on Linux, and
# MinGW for both on Windows. clang and wasi-libc compile their C code for the browser.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl git build-essential \
        pkg-config cmake libasound2-dev libgtk-3-dev libwayland-dev libxkbcommon-dev libopus-dev \
        liblilv-dev libwebkit2gtk-4.1-dev gcc-mingw-w64-x86-64 g++-mingw-w64-x86-64 \
        clang lld llvm wasi-libc \
    && rm -rf /var/lib/apt/lists/*

COPY rust-toolchain.toml /opt/build/rust-toolchain.toml
RUN curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none \
    && cd /opt/build && rustup toolchain install \
    && rustup default "$(sed -n 's/^channel = "\(.*\)"/\1/p' rust-toolchain.toml)" \
    && rustup target add x86_64-pc-windows-gnu \
    && rm -rf /opt/cargo/registry /opt/cargo/git \
    && chmod -R a+rX /opt/rustup /opt/cargo

# What writes the script around a program compiled for the browser, in the version its crates name.
COPY native/packages/native-sdk/Cargo.lock /opt/build/Cargo.lock
RUN version="$(sed -n '/^name = "wasm-bindgen"$/{n;s/^version = "\(.*\)"/\1/p}' /opt/build/Cargo.lock)" \
    && cargo install wasm-bindgen-cli --version "$version" --locked \
    && rm -rf /opt/cargo/registry /opt/cargo/git \
    && chmod -R a+rX /opt/cargo

# A crate tree for cargo vendor: each manifest with empty sources beside it.
COPY scripts/ /opt/build/scripts/
COPY native/ /opt/build/native/
COPY window/ /opt/build/window/
RUN set -e; \
    for manifest in $(find /opt/build/native /opt/build/window -name Cargo.toml); do \
        mkdir -p "$(dirname "$manifest")/src"; \
        echo 'fn main() {}' > "$(dirname "$manifest")/src/main.rs"; \
        touch "$(dirname "$manifest")/src/lib.rs"; \
    done; \
    manifests=""; \
    for manifest in /opt/build/native/tools/*/Cargo.toml /opt/build/native/packages/native-sdk/Cargo.toml; do \
        [ -f "$manifest" ] || continue; \
        if [ -z "$manifests" ]; then manifests="--manifest-path $manifest"; else manifests="$manifests --sync $manifest"; fi; \
    done; \
    if [ -n "$manifests" ]; then \
        CARGO_HOME=/tmp/vendor-home cargo vendor --quiet --locked $manifests /opt/native-vendor > /dev/null; \
        bash /opt/build/scripts/native-vendor-patch.sh /opt/native-vendor; \
    fi; \
    if [ -f /opt/build/window/apps/window/Cargo.toml ]; then \
        CARGO_HOME=/tmp/vendor-home cargo vendor --quiet --locked \
            --manifest-path /opt/build/window/apps/window/Cargo.toml /opt/window-vendor > /dev/null; \
    fi; \
    rm -rf /tmp/vendor-home /opt/build; \
    chmod -R a+rX /opt/native-vendor /opt/window-vendor 2>/dev/null || true

ENV OPENWARE_NATIVE_VENDOR=/opt/native-vendor \
    OPENWARE_WINDOW_VENDOR=/opt/window-vendor
USER node
WORKDIR /w
