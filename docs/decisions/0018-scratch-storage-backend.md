# D18: Scratch storage backend

Status: accepted

## Context

Sandboxed tool frames have opaque origins and no storage of their own. The Origin Private File System fails in private windows and in WebKit ephemeral sessions.

## Decision

The shell stores each tool's scratch files in its own IndexedDB, keyed by tool, with the quota checked inside one transaction.

## Consequences

Works in every browser, including private windows. Tools see only the bridge API, so the backend can change without breaking them.
