import { createText } from "@openware/tool-sdk/text";
import en from "../locales/en.json" with { type: "json" };

// The catalogs are keyed by the English text, so the names the model gives in English, such as a
// command's or an effect setting's, which the headless session answers with, are their own keys.

/** The tool's text for a key of locales/en.json, in the language the shell is shown in. */
export const t = createText(en);

type Key = keyof typeof en;

const isKey = (text: string): text is Key => Object.hasOwn(en, text);

/** The names the model makes from another name, such as Repeat Amplify from Amplify. */
const COMPOSED: Key[] = [
	"Repeat {name}",
	"Add {name}",
	"Long {name}",
	"Export as {name}",
	"{name} Toolbar",
	"Undo {name}",
	"Redo {name}",
	"{name} (seconds)",
	"Applied effect: {name}",
	"Select the audio for {name} to use (for example, Ctrl + A to Select All) then try again.",
];

/** The name `composed` is made from by `template`, if it is made that way from a known name. */
function inner(composed: string, template: Key): string | undefined {
	const [before = "", after = ""] = template.split("{name}");
	const long = composed.length > before.length + after.length;
	const fits = long && composed.startsWith(before) && composed.endsWith(after);
	const name = composed.slice(before.length, composed.length - after.length);
	return fits && known(name) ? name : undefined;
}

/** Whether the catalog has `name`, or a template it is made by from a name the catalog has. */
function known(name: string): boolean {
	return isKey(name) || COMPOSED.some((template) => inner(name, template) !== undefined);
}

/** A name the model gives in English, such as a command's in a menu, in the shown language. */
export function translate(name: string): string {
	if (isKey(name)) return t(name);
	for (const template of COMPOSED) {
		const part = inner(name, template);
		if (part !== undefined) return t(template, { name: translate(part) });
	}
	return name;
}
