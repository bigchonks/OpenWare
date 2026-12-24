# D72: An assistant that works in the person's open apps, paid for by the platform

Status: accepted. [D73](0073-monthly-credits.md) replaces its daily limits with monthly credits. Builds on [D54](0054-tools-for-agents.md). Replaces the landing page of [D40](0040-landing-catalog-and-app-tiles.md) and the header of [D57](0057-dark-shell-and-similar-search.md).

## Context

The site opened on a landing page, and an app was a page away. People expect to say what they want and get it: an answer, or the document itself. Every browser app already runs its interface through one session whose commands, state and files D54 gives to agents, but only outside the browser.

## Options considered

- **On the server,** with each app's headless session. Work goes on after the tab closes, but every document is uploaded, the person does not see changes as they happen, and each request needs a machine to run on.
- **In the person's open window,** with the same commands their clicks run. The person sees and can undo each change, documents stay in the browser, and a request costs only what the model costs. The tab has to stay open.
- **Who pays:** the platform within a daily limit, each person with an API key of their own, or both.

## Decision

- **The assistant works in the open window.** The shell asks the app over the bridge, with calls that match the MCP server's tools: `about`, `commands`, `describe`, `run`, `state`, `open` and `save`. The tool SDK answers them from the session the interface uses, so a tool does nothing for it. A tool's build carries the description of its commands as `agent.json`. A native tool's page answers through the headless line protocol.
- **The shell carries out what the model asks.** The accounts Worker holds the instructions and the list of tools, sends the conversation to the model and streams the answer back. The browser runs each call and sends the result with the next request. The Worker stores no conversation; the tab keeps its own.
- **Some work waits for the person.** Printing and sending always do. Removing or replacing content does in a document the assistant did not make in the conversation.
- **The platform pays, within limits.** A person signs in to use it. Each answer's tokens are counted with the prices the owner enters, and taken from the person's monthly credits (D73).
- **The owner chooses the model** on the owner page of the subnet site, in the OpenAI-compatible or the Anthropic style, as for the security reviews ([D65](0065-audit-model-on-the-owner-page.md)). It is saved once it has answered and called a tool. The release service passes the settings to the accounts service, which keeps them in its bucket, outside the database.
- **The site is one application.** Home, at `/`, has the assistant, the apps, the newest documents and the desktop app. The sidebar is beside every page and app. Files is one list of documents and cloud files; the working files apps keep in the browser moved to Settings.

## Consequences

- An assistant can do what an app's commands can, and gets better with each feature a miner adds.
- What a person writes, and what the assistant reads in a document, goes to the model's provider. The site says so beside the field. Nothing is sent when the assistant is not used.
- The desktop versions of browser apps have the assistant too, with a connection. Installed native tools do not.
- Without a model set, the field says the assistant is not switched on yet, and everything else works.
- A release from before this decision has apps that answer no calls. They work, and the assistant says that the app has to be opened again.
