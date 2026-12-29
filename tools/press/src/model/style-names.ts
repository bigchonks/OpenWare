import { t } from "../text.ts";
import { availableStyles } from "./apply-style.ts";
import { builtInName } from "./built-in-name.ts";
import type { OpenDocument } from "./open-document.ts";
import { type StyleEntry, shownName } from "./styles.ts";

/** The most characters that the names of a style take together, as in Word. */
const MOST_LETTERS = 253;

/** What new styles are called, before their number. */
const NEW_NAME = "Style";

/** The names of the document's styles but `own` and the one it is linked with, in small letters. */
function takenNames(document: OpenDocument, own: StyleEntry | undefined): ReadonlySet<string> {
	const others = [...availableStyles(document), ...document.looks.styles.entries].filter(
		({ id, name }) => name !== own?.name && (own?.link === undefined || id !== own.link),
	);
	const names = others.flatMap(({ name, aliases }) => [name, ...aliases]);
	return new Set(names.map((name) => name.toLowerCase()));
}

function isBuiltIn(name: string): boolean {
	return (
		builtInName(name) !== undefined || builtInName(shownName(name.toLowerCase())) !== undefined
	);
}

/** The names in a text, which commas part: that of a style, then the others that it goes by. */
function namesIn(text: string): string[] {
	const plain = text.replace(/[\p{Cc}\p{Cs}\s]+/gu, " ");
	const names = plain.split(",").map((name) => name.trim());
	return [...new Set(names.filter((name) => name !== ""))];
}

/** The names that a text gives a style, `own` being the one that is renamed. Throws a problem for none, for one in use, and for too long a text. */
export function checkedNames(
	document: OpenDocument,
	text: string,
	own?: StyleEntry,
): readonly [name: string, ...others: string[]] {
	if (text.length > MOST_LETTERS)
		throw new Error(t("problem.style-letters", { most: MOST_LETTERS }));
	const [first, ...others] = namesIn(text);
	if (first === undefined) throw new Error(t("problem.style-unnamed"));
	const taken = takenNames(document, own);
	const isTaken = (name: string) =>
		name !== own?.name && (taken.has(name.toLowerCase()) || isBuiltIn(name));
	const used = [first, ...others].find(isTaken);
	if (used !== undefined) throw new Error(t("problem.style-taken", { name: used }));
	return [first, ...others];
}

/** The name with the smallest number after it, or with none where it may stand alone, that no style has. */
export function freeStyleName(document: OpenDocument, name = NEW_NAME): string {
	const taken = takenNames(document, undefined);
	const isFree = (each: string) => !taken.has(each.toLowerCase());
	if (name !== NEW_NAME && isFree(name)) return name;
	let number = 1;
	while (!isFree(`${name}${number}`)) number += 1;
	return `${name}${number}`;
}
