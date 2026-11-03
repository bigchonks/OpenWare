# D17: Tool network access

Status: accepted

## Context

The WebAssembly wrapper fetches its .wasm file, which connect-src 'none' blocks.

## Decision

Tool origins use connect-src 'self', so a tool can fetch only its own static files. Every 'self' source also names the tool's origin, because WebKit does not match 'self' in an opaque-origin sandboxed frame.

## Consequences

WebAssembly keeps streaming compilation. The tool origin serves only static files, so it offers no readable exfiltration channel.
