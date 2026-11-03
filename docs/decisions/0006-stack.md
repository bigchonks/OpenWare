# D6: Stack

Status: accepted

## Context

The stack must be fast, secure and checkable by machines.

## Decision

Strict TypeScript with Solid for UI, Rust compiled to WebAssembly for heavy browser work with unsafe banned, Rust for server services, Vite builds.

## Consequences

Small runtime, near-native speed for heavy work, memory safety in Rust.
