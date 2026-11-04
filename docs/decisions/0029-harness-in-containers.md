# D29: The harness inside service containers

Status: accepted

## Context

The coordinator and validators ship as one Docker image, so the watchtower can update them. The harness they run starts its own sandbox containers. Either the service containers reach a Docker daemon, or they run outside Docker.

## Decision

- The service image includes the Docker CLI. The coordinator and validator containers mount the host's Docker socket, and sandbox containers run as siblings on the host.
- The harness cache and work directories are mounted at the same path inside and outside, because the daemon resolves bind mounts on the host. The harness copies its own Python source under the cache before mounting it into the agent and proxy containers.
- The merge queue runs a `merge` mode: every gate and every benchmark on the winner rebased onto main, with the merged result's whole browser test suite. It skips claim checks, agent runs and the review, which validators have already done (PLAN section 8).

## Consequences

Sandbox containers share the host's image store and cache, so the sandbox image is built once per host. Socket access gives the service container control of the host's daemon; only owner code runs there, and submitted code stays in sandbox containers without that access. Running the daemon inside each container instead would need privileged containers and a second copy of the image per validator. A merge costs a build and the browser tests, not a full evaluation.
