# D54: Every tool has a command line and an MCP server

Status: accepted. Builds on the headless session of [D50](0050-validation-runs-code.md).

## Context

Openware's tools should be as easy for an AI agent to use as for a person. Since D50 every action of a tool is a command of its spec, and every tool runs without its window in a headless session, but only the validation tests could reach it: nothing was shipped that a script or an agent could start.

## Decision

- **Two ways in, one session.** A tool offers a command line (`commands`, `describe`, `run`, `batch`) and a Model Context Protocol server (`mcp`), both over the headless session.
- **Owner code.** A native tool gets both from `openware_native::agent`: it gives the module the description of its commands and its answer to one request of the headless line protocol. A browser tool gets both from `packages/tool-build/src/agent`, with nothing to do itself. Miners write neither a command line nor a server. The two are the same thing in two languages, as a native program and a module for Node must be, and their tests expect the same answers.
- **One file each.** A native tool's modes are first arguments of its own program, as a native download is one file and updates itself in place ([D51](0051-desktop-downloads.md), [D52](0052-versions-and-in-app-updates.md)). A browser tool's build writes `agent.mjs`, which Node runs with nothing installed beside it.
- **The description is written from the spec.** `product/agents/<project>.json` holds each command with its arguments, and the save options from the tool SDK. `openware-devsim agents` writes it and a test keeps it current.
- **Six MCP tools for every tool.** `commands`, `describe`, `open`, `run`, `state` and `save`, not one tool per command: the audio editor has over 300 commands, which would fill an agent's context.
- **Files.** The command line uses any file it is given. The MCP server uses only the folder it was started in and each `--dir`.
- **A session of its own, or the open window.** By default an agent works on its own document. When the person switches it on in a native tool's preferences, `mcp` works in the window they have open, and can picture it: the window listens on the local address, each side proves it holds a token only the person's account can read, and every request is logged. The switch is off until the person turns it on.
- **In every native spec.** A native project's spec has the agents feature, with criteria for the list, a run and the server.

## Consequences

An agent can do with a native tool whatever a person can do through its commands. Arguments the spec gives only in words reach an agent as words: about four in ten have a type, a default or a range today.

Not covered: a link to a browser tool's `agent.mjs` on Openware's pages, a browser tool with WebAssembly crates in `agent.mjs`, the open window of a browser tool, and permissions narrower than the whole tool for an agent that holds the token.
