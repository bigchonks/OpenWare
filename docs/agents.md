# Tools for AI agents and scripts

A person's own AI app, such as Claude Code, works in the documents they have open ([D90](decisions/0090-ai-apps-in-open-documents.md)). Every tool is also usable without its window: a script or an AI agent lists its commands, runs them on files and saves the result ([D54](decisions/0054-tools-for-agents.md)).

## In the documents that are open

The person connects their AI app once, as `/connect` on the site says:

```sh
claude mcp add --scope user --transport http openware https://openware.app/mcp
claude mcp login openware
```

The browser asks them whether the app may work in their documents. From then on it does, in every browser and desktop window where they are signed in, for every app of Openware. Any AI app that takes a remote MCP server connects the same way.

**The tools** are those of Openware's assistant: `list_documents`, `open_document`, `open_app`, `commands`, `describe`, `run`, `state`, `open_files` and `save`, with `send_file` for a file on the AI app's computer. `send_file` answers with an address and a `curl` line that sends the file there, and `save` with `to: "link"` with an address to fetch the result from. A file is at most 25 MB and is kept for ten minutes.

**How a call runs:**

1. The AI app sends it to `POST /mcp` with its token. The accounts service (`services/accounts/src/agents`) speaks the Model Context Protocol, of both kinds: with `initialize`, and since 2026-07-28 without.
2. The account's hub, the Durable Object `AgentHub`, asks the person's open pages what they have open. It picks the one with the document, or the one used last.
3. That page carries the call out (`apps/shell/src/services/agents`), one after another, with the code Openware's assistant uses. The person sees each change, and Undo takes it back.

A page listens over a WebSocket. A desktop window, whose program passes none on, asks with `POST /api/agents/poll`. Without a connected AI app the hub ends both, so nobody else's pages wait for anything.

**What the person decides:**

- **Who comes in.** The token is good for `/mcp` alone. The hub keeps its hash, and forgets an app that was not used for 90 days. The Account page and `/connect` list the apps, with a button to disconnect each.
- **When they work.** The bar says which app is working, with **Stop**, which pauses them all until the person lets them go on.
- **What leaves.** Before an AI app prints, sends or closes a document, the page asks. What Undo takes back is not asked about.

`tests/accounts/connect-ai.spec.ts` does all of this in a browser.

## Without a window

This builds on what validation already requires ([validation.md](validation.md)): every action of a tool is a command of its spec, and every tool has a headless session that opens files, runs commands, gives its state and saves.

## What a tool offers

A native tool's program takes a mode as its first argument. Without one it opens its window, with the files it is given. A browser tool has the same modes in one file, `agent.mjs`, which Node runs: `node agent.mjs commands`.

| Started as | What it does |
|---|---|
| `<tool> commands [WORD...]` | Lists the commands this build implements, one to a line: the id, then what it does. With words, only the commands with every word in their id or summary |
| `<tool> describe COMMAND...` | A command's summary, its arguments with their type, default, range and options where the spec gives them, and its result |
| `<tool> run [--open FILE]... [--save FILE] [--option NAME=VALUE]... COMMAND [NAME=VALUE]... [COMMAND ...]` | Opens the files, runs the commands in order, prints each result as JSON and saves. A `NAME=VALUE` belongs to the command before it; the value is read as JSON when it is JSON and as text otherwise |
| `<tool> batch [FILE]` | Runs a JSON list of steps from the file or standard input and prints a line of JSON for each: `{"ok": true, "result": ...}` or `{"ok": false, "problem": "..."}`. It stops at the first problem |
| `<tool> mcp [--headless] [--dir FOLDER]...` | Serves the Model Context Protocol on standard input and output: in the open window when the person lets agents in, and in a session of its own otherwise or with `--headless` |
| `<tool> version` | The tool's version |

A step of a batch is one of `{"open": [FILE...]}`, `{"run": COMMAND, "args": {...}}`, `{"state": true}` or `{"state": [KEY...]}` for one part of the state, and `{"save": FILE, "options": {...}}`.

A problem, such as a command that cannot run now, is the sentence a person would be shown. The command line prints it to standard error and exits with 1.

```sh
audio-editor commands fade
audio-editor describe effect.amplify
audio-editor run --open song.wav --save louder.flac --option format=flac select.all effect.amplify amplification=3
```

## The MCP server

The server offers six tools, the same for every tool of Openware, so a tool with hundreds of commands does not fill an agent's context with them:

| Tool | What it does |
|---|---|
| `commands` | Lists the commands, with words to search for |
| `describe` | Describes commands in full |
| `open` | Opens files |
| `run` | Runs one command with its arguments |
| `state` | Returns the tool's state as JSON, or the part a path of keys and indices leads to |
| `save` | Saves or exports to a file, with the tool's save options, which its description lists |

One server is one session with one document, kept until the server ends. An answer longer than 20,000 characters is refused with a hint to ask for a part.

Answers say what would have worked, so an agent needs fewer calls:

- A list of commands longer than 8,000 characters has the ids alone, by area: `text. type, bold` stands for `text.type` and `text.bold`.
- A search that finds nothing, and a command that does not exist, answer with the closest commands. `describe` still describes the others it was asked for.
- A command that meets a problem answers with the problem and the command's description. An argument the command does not list is named.
- A path that leads past the state answers with the keys that are there.

In the open window (below) the server has a seventh tool, `screenshot`, which returns a picture of the window as the person sees it.

To add a tool to Claude Code: `claude mcp add audio-editor -- /path/to/audio-editor mcp`, or for a browser tool `claude mcp add press -- node /path/to/agent.mjs mcp`.

### Files

The command line reads and writes any file its caller names, as a person at a terminal expects. The MCP server, whose caller chooses paths by itself, reads and writes only inside the folder it was started in and each `--dir FOLDER`. A path outside them is refused before the tool sees it.

### The open window

A native tool's preferences have a switch, Let AI agents use this window, which is off until the person switches it on. While it is on and the tool is open, `<tool> mcp` works in that window: a command the agent runs shows there at once and can be undone there, `state` is what the person sees, and `screenshot` pictures it. `run --window` and `batch --window` do the same from the command line. With the switch off, or no window open, an agent gets a session of its own, as `mcp --headless` always does.

- **Only this machine.** The window listens on the local address alone, on a port it writes to a file in the person's own folder.
- **Only with the token.** A token of 256 random bits sits beside it in a file only its owner can read. Each side proves it holds the token before anything is asked, the window first, so a program that only took the port learns nothing.
- **A record.** Every request an agent makes is written to `agent.log` in the same folder, with the time, the command and its arguments.
- **The same folders.** The MCP server keeps its files inside the folder it was started in and each `--dir`, in a window as in a session of its own.

A program that can read the person's files can read the token, and then does whatever the person can do in the tool. The switch is the person's consent to that.

A browser tool's open window is reached through the person's account ([above](#in-the-documents-that-are-open)).

## Openware's assistant

On the website, the assistant works in the tab the person has open, with the same commands ([platform.md](platform.md#the-assistant)). The shell asks the tool over the bridge for what the MCP server's tools give: `commands`, `describe`, `run`, `state`, `open` and `save`, and `about` for what the tool is for, how it saves and what its commands are. The answers are the same texts, except that a part of the state that is too long comes back as an outline of its keys with their sizes.

A browser tool does nothing for it: the tool SDK answers with the session given to `trackSession`. A native tool's page answers through the same `agent::Live` its installed window has.

## Where it comes from

Nobody writes a tool's command line or MCP server by hand.

- **The description of the commands** is `product/agents/<project>.json`: each command of the spec with its summary, arguments and result, and the options of saving from the tool SDK's state module. The owner writes it with `uv run openware-devsim agents`, and a test fails while a file is out of date. `product/agents/common.yaml` has each app's tips and everyday commands, which go into it.
- **The command line and the server** are owner code, written twice with the same modes, tools and words: `openware_native::agent` in [`packages/native-sdk`](../packages/native-sdk/README.md#command-line-and-mcp-server) for a native tool, and `packages/tool-build/src/agent` for a browser tool. Their tests expect the same answers of both.
- **A native tool** embeds its description and hands the module its answer to one request of the headless line protocol, the same answer its headless binary gives. For the open window it pumps `agent::Live` in every frame and gives the person the switch. Every native spec has the agents feature, whose criteria say so, as it has the updates feature; the winner check tries the open window itself.
- **A browser tool** does nothing: its build writes `agent.mjs` beside the tool, from its `src/headless.ts`, its description and the owner's code, with everything it needs inside (`packages/tool-build/src/agent-build.ts`). The file is published with the build and is left out of the size budget, as no browser loads it. From a checkout, `node packages/tool-build/src/agent/tool.ts <tool> <mode>` runs the same thing without a build.

A build also holds the description as `agent.json`, which the page reads when the assistant asks for it. A build's `agent.mjs` is served from the tool's address under the build's path. Openware's pages do not link to it yet.
