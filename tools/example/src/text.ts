import { createText } from "@openware/tool-sdk/text";
import en from "../locales/en.json" with { type: "json" };

/** The tool's text for a key of locales/en.json, in the language the shell is shown in. */
export const t = createText(en);
