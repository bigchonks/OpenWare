# D33: Signed image updates

Status: accepted

## Context

Validators run owner code. When scoring changes, they must move to the new code together, or they disagree on scores and weights. Updating must be automatic, and must not let a compromised registry or coordinator run code on validators' servers. Watchtower restarts containers on new images but checks no signatures.

## Decision

- The owner pins each image by digest and signs `{image, weights_version, created_at}` with the subnet owner hotkey. Validators read that hotkey from the chain, so no other key is distributed.
- The coordinator publishes the newest signed release at `GET /v1/image` and refuses releases not signed by the owner hotkey or not newer than the last one.
- Each validator runs `openware-updater` beside the validator. It checks the signature against the chain's owner hotkey, refuses releases older than the one it applied, pulls by digest and recreates the validator with Docker Compose, keeping the validator's override file.
- Bumping the chain's `weights_version` makes outdated validators unable to set weights.

## Consequences

The coordinator can withhold a release but cannot forge one. The owner's own services run the same digest. Updating the updater itself is a manual `docker compose up`.
