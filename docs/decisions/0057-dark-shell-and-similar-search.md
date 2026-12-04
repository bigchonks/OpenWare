# D57: A dark shell and Openware app with a new look, and a search that knows familiar software

Status: accepted.

## Context

The shell offered System, Light and Dark themes from a select on every page and a section in Settings. The owner asked for one dark look, a more distinctive and modern style that is easy to navigate on any screen, and a search that finds apps by the software people already know: typing `audacity` should list the audio apps.

The search matched each word against an app's name, description and project. It found nothing for the name of another program, for a word the app's own text does not use, or for a typing mistake.

## Decision

- **One theme.** The shell is dark only. The Theme select, the Appearance section in Settings and the first-paint script are removed. `apps/shell/src/styles/tokens.css` carries the dark tokens, and every open app receives the dark theme through `ui.theme`. The SDK keeps both palettes, because native tools follow the system's setting and the subnet site is light by default.
- **Palette.** The dark palette moves from neutral grey with a blue accent to blue-black surfaces with an iris accent. The light palette takes the same accent hue. The values live in `packages/tool-sdk/src/theme.ts` as before, and the contrast tests are unchanged.
- **Look.** The shell adds a signature gradient built from tokens (accent, info, success), used for a hairline around search fields, short rules and one heading line. Cards and an app's details header glow in the app's tile colour. Every colour in the shell's stylesheets still comes from a token.
- **Navigation.** The header links to Apps, Files and Settings. Under 720px the links are a tab bar fixed to the bottom edge, with a Home tab, in place of the menu button. Quick search, a dialog opened from the header, from an app's bar or with Ctrl+K, lists apps and pages.
- **The Openware app.** The desktop program ([D56](0056-openware-app.md)) follows: dark only, with no theme in its Preferences; apps as cards in a grid, lit in their tile colours; the sections at the side with icons; and the same search. Its search is a port, `apps/desktop/src/model/search.rs`, that reads the website's topics file, `apps/shell/src/search-topics.json`, and both pass the cases in `apps/shell/src/search-cases.json`.
- **Search.** `apps/shell/src/search.ts` replaces the word match. A word of a search fits an app when the app's text contains it, when it is one or two edits from a word of that text, or when it names a topic the app is about. `apps/shell/src/search-topics.json` lists, for each topic, the words that name it and the well-known programs for it. An app's topics are read from its own name, description and project, so the release manifest does not change.

## Consequences

Tools are shown in one theme in the browser, so the harness opens each tool once, not once per theme. A tool's CSS still takes every colour from a token.

Similar-app results depend on the topic list and on the words in an app's name and description. An app with an empty description is found only through its name and project. A program missing from the list finds nothing until it is added.

The palette change reaches browser tools at once, through the bridge. Native tools take it at their next build.

The search exists twice, in TypeScript and in Rust. The shared topics and cases keep the two in step; a change to how words are matched has to be made in both.
