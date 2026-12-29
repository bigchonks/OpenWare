# D52: Versions, what's new and in-app updates

Status: accepted. Covers the automatic updates and signing that [D51](0051-desktop-downloads.md) left open. [D82](0082-automatic-updates.md) makes the updates of installed apps automatic.

## Context

A desktop tool, once downloaded, never changed: its users had to come back to the site to learn that a newer build existed. No tool showed a version, and an app's page named a build hash and a commit, not what had changed. Every native tool needs the same three things: a version it shows, a way to update from inside, and a list of what each version brought.

## Decision

- **Versions.** Every tool has a version, `major.minor.patch`. `major.minor` comes from the tool's manifest (`Cargo.toml` or `package.json`, owner files). `patch` is the number of commits on the branch's first-parent line that changed the files the tool is built from: its folder, and for a native tool the theme, the `openware-native` crate, the toolchain, the packaging scripts and `product/devsim.yaml`. A version belongs to a commit, needs no storage and only grows along a branch. `openware_releaser.version.tool_version` computes it.
- **Release entries.** A tool's entry may carry `version` and `changes`, the latest versions with what each added and fixed, and each download may carry `signature` ([`schemas/release.schema.json`](../../schemas/release.schema.json)). Promotion and rollback carry them as they are.
- **What's new comes from the spec.** When the sim publishes, each merge of the project is one version: its date, the summaries of the features the merged submission completed and of the bugs it fixed, in the current spec's words. The latest 10 versions are listed. Nobody writes release notes.
- **One crate for native tools.** `packages/native-sdk` is the `openware-native` crate, owner code that every native tool depends on, as browser tools depend on the tool SDK. It gives the version compiled into the build, checks an update site, downloads an update, verifies it, replaces the running binary and restarts. Tools build only the interface: Help > About and Software Update. They never write a version number, a network request or code that replaces the binary.
- **The update feed.** Each shell origin answers `GET /releases/apps/<tool>.json` from its current release: the version, the changes, and each download's address, size, SHA-256 and signature. A native tool reads only this document.
- **Two channels.** Promotion copies the same binary from staging to production, so a binary cannot know where it was downloaded. Packaging compiles in both shell origins: Stable reads production and is the default, Preview reads staging. The user chooses in Software Update. A tool updates only to a version greater than its own, so a production rollback changes no installed copy.
- **Signed updates.** Packaging signs each download with an Ed25519 key that stays on the build server: the signature covers the tool, the version, the system and the file's SHA-256. The public key is compiled into the tool. Before it replaces itself, a tool checks the signature against the feed's entry and the SHA-256 against the downloaded file. Whoever controls the bucket or the site cannot install code in copies already installed, and cannot pass an old build as a new version.
- **Updates are the user's choice.** A tool checks when the user asks, shows what is new, and installs only on Update and Restart.
- **In every native spec.** A native project's spec has the updates feature: the version in About, the check, the channel, the installation and its refusals, each with a validation test. The tests give the headless session update sites of their own through the crate's test settings, which only debug builds read.

## Consequences

Publishing needs two more things on the build server: the platform's environments file, for the two origins, and the signing key (`openware-devsim update-key` makes it). Without the file a tool has no site to update from; without the key its downloads are unsigned, and a tool then offers the download page instead of installing. The key must be backed up: tools accept only updates signed with the key they were built with, so after losing it every user has to download the tool again. Changing the origins or the key packages the tools again.

A version says what the tool was built from, not that the build differs: a commit that changes only a test file in a tool's folder gives a new version with nothing listed as new. Native tools now make network requests, to the two shell origins and to the download addresses the feed gives, and to nothing else. The crate adds an HTTP client with TLS to each native binary.

Not covered: updating without the user asking, key rotation, installers, operating system code signing and macOS.
