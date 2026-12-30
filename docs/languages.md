# Languages

Every tool is offered in every language of Openware, and a person switches between them without restarting anything. The decision is [D55](decisions/0055-languages.md).

## The languages

`packages/tool-sdk/src/languages.json` lists them: English, Spanish, French, German, Italian, Portuguese (Brazil), Dutch, Polish, Turkish, Indonesian, Vietnamese, Russian, Ukrainian, Arabic, Hindi, Thai, Chinese (Simplified and Traditional), Japanese and Korean. Each has its code, such as `pt-BR`, its own name, its script and, for Arabic, its direction. The shell, the tool SDK, the native crate and the checks all read this one file, so a language is added by adding a line to it and a catalog to each tool.

English is the source. The specs name every control in it, the headless session answers in it, and a text another language lacks is shown in it.

## A tool's catalogs

A tool keeps its text in `tools/<tool>/locales/`, one file for each language, named by the language's code:

```json
{
	"edit.undo": "Undo",
	"file.saved": "Saved {name}",
	"tracks.count": { "one": "{count} track", "other": "{count} tracks" }
}
```

- **Keys** are the same in every file. `en.json` has them all, and its texts are the ones the spec names controls by.
- **Places** in braces are filled when the text is shown. A translation keeps each place and may move it.
- **Plural forms** are an object by the categories of the language: `one` and `other` in English, `one`, `few` and `many` in Polish, and so on. Every language has `other`. The form is picked by the value named `count`.

The interface takes every word it shows from the catalog. Text written into the source stays in English whatever the person chose.

## A browser tool

`src/text.ts` makes the tool's `t` from its source catalog, and the rest of the tool imports it:

```ts
import { createText } from "@openware/tool-sdk/text";
import en from "../locales/en.json" with { type: "json" };

export const t = createText(en);
```

```tsx
<button type="button" title={t("edit.undo")}>{t("edit.undo")}</button>
<p>{t("tracks.count", { count: tracks().length })}</p>
```

A key that `en.json` does not have is a type error. Call `t` where the text is shown, in a component or an expression it renders, so the text follows a change of language; a text kept in a constant when the file loads does not.

Nothing else is needed. The shell has a Language select in the app bar and in Settings, which starts as the browser's language and is kept. `connect` shows the tool in the shell's language and follows it: the build holds the catalogs in `locales/`, and the tool fetches the one it needs. It also sets the page's `lang` and `dir`, so a stylesheet written with logical properties (`margin-inline-start`, not `margin-left`) mirrors for Arabic by itself.

## A native tool

The program and its headless binary give the crate their catalogs once, before anything is shown:

```rust
openware_native::text::install("audio-editor-native", openware_native::catalogs!());
```

`catalogs!` compiles in the files of the tool's `locales` folder, and a language with no file stops the build. Text then comes from `t`, or `t_with` for a text with places:

```rust
use openware_native::text::{t, t_with};

ui::button(ui, &t("edit.undo"));
ui::status(ui, &t("status.name"), &t_with("tracks.count", &[("count", &tracks.len())]));
```

The language is the one the person chose, which the crate keeps between sessions, or else their system's. `ui::language_dropdown(ui, &t("preferences.language"))` is the control that chooses it, and `text::set_language(code)` is what the tool's language command calls. The window follows at once, with the system's fonts for the language's script. The words of Openware's own controls, such as a dialog's Cancel, are the crate's and follow too.

`OPENWARE_LANGUAGE` names a language to start in where the person has chosen none. The tests set it to `en`, since a test machine may be in any language.

## What is checked

Each project's spec lists the work as a bug, `<prefix>.workspace.bug-one-language`, whose validation test (`tests/harness/languages.ts`) reads the tool's files and lists every problem it finds:

- **Catalogs.** Every language has a file with every key of `en.json` and no other, no text is empty, plural forms include `other`, and each text keeps the places of the source's.
- **Text in the source.** In a browser tool, text between tags and in the attributes a person reads (`aria-label`, `title`, `placeholder`, `alt`, `label`); in a native tool, a name or label given to a control as a string. Each is listed with its file and line.
- **Translations.** A catalog in the Latin script may leave at most half of the worded texts as they are in English, which leaves room for names, units and formats. A catalog in another script has a letter of that script in at least four in five.

Once the test passes it has to keep passing, as every validation test: a change that adds a text adds it to every catalog.

The owner's interface check opens a tool that has catalogs once more in the pseudo-language `en-XA`. No catalog is written for it: it is the English text with its letters accented and in brackets, `[Öþéñ]` for Open. Each control in view as the tool opens has to carry its name in that form, which only text taken from the catalog does. To see the same yourself, start a native tool with `OPENWARE_LANGUAGE=en-XA`, or set `openware.language` to `en-XA` in the shell's local storage.

## What is not covered

Numbers, dates and units are not formatted by language yet. A native tool lays its window out from left to right in every language, Arabic too. The shell's own pages are in English.
