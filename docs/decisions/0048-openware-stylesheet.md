# D48: An Openware stylesheet that tools inherit and override

Status: accepted.

## Context

[D39](0039-tool-styling-guidelines.md) gave tools the theme tokens and five checked rules, and left the rest to written patterns that miners copied into each tool. Only the tokens were enforced, so tools matched in colour, type and spacing but not in how their toolbars, menus, panels and buttons were built. Each tool carried its own copy of the same CSS, and a pattern the guide added later, such as icon buttons, reached no tool that had already copied the old snippets. D39 ruled out a base stylesheet as too limiting and as owner code that must stay stable.

## Decision

- **One Openware stylesheet.** `packages/tool-sdk/styles/openware.css` styles the page and the parts every browser tool shares: the frame, toolbar, icon buttons and tooltips, menus, selected items, side panel, buttons, inputs, dialogs, tables, empty states, progress bars and notices. Its values come only from the theme tokens, and it passes the same style rules as tool CSS.
- **Inherited at build time.** `@openware/tool-build` imports it at the start of every tool's entry, so no tool can leave it out. A change to it rebuilds and retests every tool in the same commit.
- **Overridden freely.** Its rules sit in the `openware` cascade layer. A tool's own rules sit outside any layer, so they always win, whatever their selector. A tool changes only what it needs to.
- **Stable names.** Its class names are only ever added, never renamed or removed, like the token names.
- Native tools keep using the tokens alone.

This replaces D39's choice not to ship a base stylesheet. D39's tokens and checked rules stay.

## Consequences

Tools look alike by default and carry much less CSS, and a fix to a shared part reaches every tool at once. Consistency is a default, not a guarantee, because a tool may override anything. The styling guide now names the classes for each pattern instead of giving CSS to copy, and `tools/example` and the starter that `pnpm structure new tool` writes keep only their own rules. The shell keeps its own stylesheet for now: it uses different class names, such as `.button--primary`, and moving it onto Openware stylesheet is a separate change. Existing tool CSS keeps working, since it wins over Openware's, and rules that only repeat Openware's can be removed by maintenance changes.
