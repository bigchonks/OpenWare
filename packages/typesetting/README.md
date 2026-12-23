# @openware/typesetting

Fonts, spelling and hyphenation for apps that work on documents. Everything here works in the browser and in `headless.ts`, without a connection once the app is installed. A project uses it when `product/projects.yaml` lists it in `allowed_packages`.

## Fonts

```ts
import { FONT_FAMILIES, isFontFamily, loadFont } from "@openware/typesetting";

const bytes = await loadFont("Lato", { bold: true });
```

`loadFont` gives a TrueType file with all of the font's characters. It is loaded each time, so keep what you need.

| To | Use |
|---|---|
| Measure and shape text | `fontkit.create(bytes).layout(text)` from `@pdf-lib/fontkit` |
| Embed it in a PDF | `pdf.registerFontkit(fontkit)`, then `pdf.embedFont(bytes, { subset: true })` |
| Draw with it on a page | `document.fonts.add(await new FontFace("Lato", bytes, { weight: "700" }).load())` |

The families: Inter, Lato, Merriweather, Montserrat, Noto Sans, Noto Serif, Open Sans, Playfair Display, Roboto, Roboto Mono, Source Sans 3, Source Serif 4, Carlito, Caladea, Liberation Sans, Liberation Serif, Liberation Mono and STIX Two Math. Each has regular, italic, bold and bold italic, apart from STIX Two Math, which has one style.

Carlito, Caladea and the Liberation fonts have the widths of Calibri, Cambria, Arial, Times New Roman and Courier New, so a document made with those keeps its line breaks.

## Spelling

```ts
import { openDictionary } from "@openware/typesetting/spelling";

const dictionary = await openDictionary("en-GB");
dictionary.isCorrect("colour"); // true
dictionary.suggest("recieve"); // ["receive", ...]
dictionary.add("Openware"); // correct until the dictionary is closed
dictionary.close();
```

Checking a word is quick. Suggestions take about 50 ms for a word unlike any other, and Hunspell stops looking after a time, so ask for them when a person asks, not for every misspelt word.

## Hyphenation

```ts
import { openHyphenator } from "@openware/typesetting/hyphenation";

const hyphenate = await openHyphenator("en-GB");
hyphenate("development"); // ["de", "vel", "op", "ment"]
```

Both take `LANGUAGES`: `en-GB`, `en-US`, `fr-FR`, `de-DE`, `es-ES`, `it-IT`, `pt-BR` and `nl-NL`.

Why it is one package: [D71](../../docs/decisions/0071-fonts-and-dictionaries-for-documents.md).
