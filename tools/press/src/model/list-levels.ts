import { currentDocument } from "./document.ts";
import { levelOf } from "./format-lists.ts";
import { selectedParagraphs } from "./format-paragraphs.ts";
import type { ListLevel } from "./numbering.ts";
import { paragraphsWithin } from "./stories.ts";

/** What tells a kind of label from the document's others, or undefined for a level with another kind. */
export type KeyOf = (level: ListLevel) => string | undefined;

/** The level that each of the selected paragraphs is in, undefined for one in no list. */
export function selectedLevels(): (ListLevel | undefined)[] {
	const document = currentDocument();
	return selectedParagraphs().map((block) => levelOf(document, block));
}

/** The key that all the selected paragraphs' labels have, or undefined when they differ or one has none. */
export function commonKey(keyOf: KeyOf): string | undefined {
	const [first, ...others] = selectedLevels().map((level) => level && keyOf(level));
	return others.every((each) => each === first) ? first : undefined;
}

/** Whether all the selected paragraphs are in lists at levels that `isWanted` takes. */
export function areAllListed(isWanted: (level: ListLevel) => boolean): boolean {
	const levels = selectedLevels();
	return levels.length > 0 && levels.every((level) => level !== undefined && isWanted(level));
}

/** The levels that the document's paragraphs are in, one for each key. */
export function usedLevels(keyOf: KeyOf): ListLevel[] {
	const document = currentDocument();
	const found = new Map<string, ListLevel>();
	for (const block of document.stories.flatMap(paragraphsWithin)) {
		const level = levelOf(document, block);
		const key = level && keyOf(level);
		if (level !== undefined && key !== undefined && !found.has(key)) found.set(key, level);
	}
	return [...found.values()];
}

/** The first level that `isWanted` takes: one that the document's text uses, or else one that a list only has ready. */
export function findLevel(
	keyOf: KeyOf,
	isWanted: (level: ListLevel) => boolean,
): ListLevel | undefined {
	const levels = [...usedLevels(keyOf), ...currentDocument().looks.lists.levels()];
	return levels.find(isWanted);
}
