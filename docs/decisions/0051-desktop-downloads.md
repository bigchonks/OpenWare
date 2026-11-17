# D51: Desktop tools are downloaded from the platform

Status: accepted. Covers the distribution that [D49](0049-native-tools.md) left open. [D52](0052-versions-and-in-app-updates.md) adds versions, signed downloads and in-app updates.

## Context

A native tool is built and tested on the development sim's server, and nobody else could run it: the platform released browser tools only. Desktop tools belong to the same suite as browser tools, so they are released the same way, through staging and production.

## Decision

- **Packaging.** `scripts/native-package.sh <tool>` builds the tool's release binary for each system the machine can build for and writes `tools/<tool>/dist`: `<tool>-windows-x86_64.exe`, `<tool>-linux-x86_64.tar.gz` and `downloads.json`, which lists each file with its system, size and SHA-256. The Windows build is cross-compiled with the `x86_64-pc-windows-gnu` Rust target and MinGW, and linked as a windowed app. A system that cannot be built is left out. The script removes the `dist` folder it finds before it builds, so a run that packages no system leaves none.
- **One build format.** The folder is a build like a browser tool's: it gets a build id, is uploaded to the release service and is served from the tool's origin. Nothing new is stored.
- **Release entries.** A tool's entry in a release may carry `downloads`, copied from `downloads.json` ([`schemas/release.schema.json`](../../schemas/release.schema.json)). The release service accepts a download only when it is a file of the uploaded build with that size and hash. Promotion and rollback carry the entry as it is.
- **Serving.** The tool origin answers a download (`.exe`, `.gz`, `.zip`) with `Content-Disposition: attachment`, also to a tab. Every other file opened in a tab still redirects to the shell.
- **The shell.** A tool with downloads is a desktop app. Its name leads to `/apps/<id>`, which offers the download for the visitor's system and lists every download with its size and SHA-256. `/t/<id>` redirects there.
- **The sim.** When no round needs the worker, the sim packages each native project of the staging head and publishes it, for the systems `downloads.systems` in `product/devsim.yaml` names. Downloads carry over from an earlier staging commit while the tool's folder, the theme, the toolchain, the packaging scripts and those settings are unchanged.
- **One manifest, two systems.** A crate that only one system has is listed for that system in the tool's `Cargo.toml`. LV2 plug-in hosting (`livi`) links the system's lilv library, so it is a Linux dependency, and code that uses it sits behind `cfg(target_os = "linux")`.

## Consequences

Desktop tools reach staging with each merge and production with each promotion, like browser tools. The Windows build is compiled, not tested: tests run in the Linux session only. A change that does not compile for Windows passes validation; packaging then publishes the Linux download alone and logs a warning. The Windows build is not signed, so Windows asks before it runs. Packaging a changed tool takes one release build for each system on the sim's server; the sim packages for Windows only.

Not covered: macOS builds, installers, operating system code signing, and packaging in the releaser's sandbox image, which builds browser tools only.
