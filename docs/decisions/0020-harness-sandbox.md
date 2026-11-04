# D20: Harness sandbox

Status: accepted

## Context

Validators run code from anonymous miners. Results must not depend on the validator's machine, submitted code must not reach the network, and a submission must not be able to fake its own test results.

## Decision

- One Docker image per set of lockfiles, built from pinned base images and the repository's own lockfiles. The image build is the only step with network access.
- Main is installed and built once per commit. Containers mount its dependencies read-only and copy the source into a size-limited in-memory file system.
- Each stage runs in a fresh container. Main's browser tests, the linked-test checks and the browser agent never share a process with submitted test code.
- Containers have no network, a read-only root, no Linux capabilities, a non-root user, and limits on memory, CPU, processes and time.
- The browser agent reaches the model only through a proxy on an internal network. The proxy holds the key, forces the pinned model and enforces a request budget.

## Consequences

Disk, memory and time limits are exact. The first image build is slow; later evaluations reuse it. Unit tests still run beside submitted code, so they are a weak signal; regressions and features are judged by browser tests and the agent in separate containers.
