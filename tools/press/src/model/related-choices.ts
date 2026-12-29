import { availableStyles } from "./apply-style.ts";
import type { OpenDocument } from "./open-document.ts";
import { NO_STYLE } from "./style-arguments.ts";
import { basesOf } from "./style-bases.ts";
import type { StyleEntry } from "./styles.ts";

/** The names of the styles that one of a document can be based on, and of those that can follow a paragraph in it. */
export function relatedChoices(
	document: OpenDocument,
	id: string,
): { readonly bases: readonly string[]; readonly next: readonly string[] } {
	const { entries } = document.looks.styles;
	const style = entries.find((entry) => entry.id === id);
	const held = new Set(entries);
	const namesOf = (isListed: (entry: StyleEntry) => boolean) =>
		availableStyles(document)
			.filter(isListed)
			.map(({ name }) => name)
			.sort((one, other) => one.localeCompare(other, undefined, { numeric: true }));
	const isBase = (entry: StyleEntry) => {
		const isStandard = entry.type === "character" && entry.isDefault;
		const isTwin = entry.type === "character" && entry.link !== undefined;
		const isListed = !isTwin && (!isStandard || held.has(entry));
		return isListed && entry.type === style?.type && !basesOf(entries, entry.id).has(id);
	};
	return {
		bases: [NO_STYLE, ...namesOf(isBase)],
		next: style?.type === "character" ? [] : namesOf(({ type }) => type === "paragraph"),
	};
}
