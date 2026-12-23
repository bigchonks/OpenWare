# D71: Fonts, spelling and hyphenation come from one platform package

Status: accepted. Builds on [D48](0048-openware-stylesheet.md) and [D69](0069-native-tools-in-the-browser.md).

## Context

Slides and Press lay out text and write PDFs with 18 named open fonts, in the browser and in the headless session the validation tests drive. Press also checks spelling and hyphenates in eight languages. No app could meet this: `structure.yaml` has no place for a font or a dictionary in an app's folder, app code may not read files in Node, and the npm packages work in one of the two places only.

## Decision

- **A platform package, `@openware/typesetting`,** which a project gets through `allowed_packages`. `loadFont` gives a font as a TrueType file, `openDictionary` checks spelling and `openHyphenator` splits words ([README](../../packages/typesetting/README.md)). Each works the same in a browser, in Node and in `agent.mjs`.
- **The files come from pinned npm packages,** apart from the Liberation fonts, whose official release (2.1.5) is in `packages/typesetting/fonts/`: npm has no established package of them.
- **Hunspell compiled to WebAssembly checks spelling.** The usual JavaScript checker, nspell, took 12.7 seconds and 313 MB to open French and did not finish Italian within a minute. Hunspell opens every language in under a second.
- **A page loads a file when it is first used.** An app that uses fonts alone does not ship the dictionaries.
- **A build is uploaded file by file.** An app's build with these files, its `agent.mjs` and its desktop downloads passes the 64 MB the release service took in one request. Each file now streams into storage with its hash, and the build exists once its list is complete ([platform.md](../platform.md#release-api)). A build has no size limit any more.

## Consequences

- Every app draws and embeds the same fonts, so a document looks the same in Slides and in Press.
- `agent.mjs` holds the files itself, compressed: about 25 MB for an app that uses all of them. No browser loads it.
- The dictionaries have licences of their own (GPL 3 for Italian and German, MPL 2, LGPL 3 or BSD for the others), all compatible with the AGPL. The fonts are under the SIL Open Font License.
- A new font or language is added in the package, for every app at once.
