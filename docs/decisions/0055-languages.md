# D55: Every tool is in every language of Openware

Status: accepted. Builds on the tool SDK, the native crate of [D52](0052-versions-and-in-app-updates.md) and the controls of [D53](0053-native-controls.md).

## Context

The tools were in English only, with every word written into their source. A product people use for everyday work has to be in their language, and a spec that names controls by their English text gave a translated interface nothing to be found by.

## Decision

- **One list.** `packages/tool-sdk/src/languages.json` holds Openware's languages, twenty to begin with. English is the source.
- **Catalogs, not code.** A tool keeps one JSON file for each language in `locales/`, with the same keys in each, `{places}` and plural forms. Miners write the catalogs, as they write the tool.
- **Owner code shows them.** A browser tool makes its `t` with `createText` from `@openware/tool-sdk/text`; the shell names the language over the bridge and the tool's build serves the catalog. A native tool compiles its catalogs in with `openware_native::catalogs!` and reads them through `openware_native::text`, which also keeps the person's choice and finds the system's fonts for each script. A tool writes no loading, no storage and no language list of its own.
- **Specs stay in English.** A control is still named by its English text, which is its text in `en.json`, and every check runs in English. Nothing about a criterion or a test changes with the language.
- **A pseudo-language proves the text is the catalog's.** `en-XA` is the English text accented and in brackets, made by the owner's code with no catalog. A control that keeps its plain name in it did not take its text from the catalog. The owner's interface check opens a tool in it and looks for the controls in view.
- **A bug in every spec.** Each project lists `bug-one-language`: its validation test reads the catalogs and the interface's source. Once fixed, the test has to keep passing, so text added later is added in every language.
- **The shell chooses for browser tools, the tool for itself when native.** The shell has a Language select; a native tool has `ui::language_dropdown` in its preferences and a language command.

## Consequences

A language is added by a line in the list and a catalog in each tool. The checks cannot tell a good translation from a poor one: they tell a translation from none.

Not covered: numbers, dates and units by language, a right-to-left layout in native tools, and the shell's own pages, which are in English.
