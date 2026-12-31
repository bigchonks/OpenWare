# D90: A person's AI app works in the documents they have open

Status: accepted. Builds on [D54](0054-tools-for-agents.md) and [D72](0072-an-assistant-that-works-in-the-apps.md).

## Context

The owner wanted every app to be easy to control from a console by an AI. D54 gave each app a command line and an MCP server, but for a document of its own. A browser app that a person had open could not be reached, an installed browser app had no such commands, and nothing on the site said what there was. Asked to make text bold in an open Press, Claude Code could not do it.

## Options considered

- **A program on the person's computer** that finds open windows. It works offline, needs an installation for people who use the website alone, and a page can only reach it by weakening what the browser protects.
- **A browser extension.** Another installation, for each browser.
- **One MCP server at openware.app, through the account.** Nothing to install, the same for the website and installed apps, and for apps to come. It needs a sign-in and a connection.

## Decision

One MCP server, `https://openware.app/mcp`, for every app.

- **The open page does the work**, with the tools and the code of Openware's assistant, so an app does nothing for it and the person sees and undoes each change.
- **Each account has a hub**, a Durable Object that knows the connected AI apps and the open pages, and passes calls between them. Its storage holds the connections, so the accounts database did not change.
- **Sign-in is OAuth**, as the Model Context Protocol asks: the person agrees on a page of the site. An app describes itself at an address of its own or registers, and nothing of it is kept before a person lets it in. Its token works for the hub alone, not for the account.
- **The person stays in charge**: a sign while an app works, one button that stops them all, and a question before anything is printed, sent or closed.

## Consequences

- An AI app does nothing while no page is open. `agent.mjs` and a desktop app's own commands stay the way to work without one.
- What the AI app reads goes to the company that runs it. The page that connects one and the privacy page say so.
- A person who is not signed in cannot connect one.
