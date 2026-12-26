import { currentDocument } from "./document.ts";
import { levelOf } from "./format-lists.ts";
import { selectedParagraphs } from "./format-paragraphs.ts";
import type { ListLevel, ListPlace } from "./numbering.ts";
import type { OpenDocument } from "./open-document.ts";
import { type ParagraphBlock, paragraphsWithin } from "./stories.ts";

/** A paragraph in a list, with its place there and the level at it. */
export interface ListItem {
	readonly block: ParagraphBlock;
	readonly place: ListPlace;
	readonly level: ListLevel;
}

function itemOf(document: OpenDocument, block: ParagraphBlock): ListItem | undefined {
	const place = document.looks.paragraph(block).list;
	const level = levelOf(document, block);
	return place === undefined || level === undefined ? undefined : { block, place, level };
}

/** The item that the cursor or the start of the selection is in, or undefined outside lists. */
export function cursorItem(): ListItem | undefined {
	const [block] = selectedParagraphs();
	return block && itemOf(currentDocument(), block);
}

/** The items of all lists of a document, in the order they are numbered. */
function allItems(document: OpenDocument): ListItem[] {
	return document.stories
		.flatMap(paragraphsWithin)
		.flatMap((block) => itemOf(document, block) ?? []);
}

/** The items of a list, in the order they are numbered. */
export function itemsOf(document: OpenDocument, list: string): ListItem[] {
	return allItems(document).filter(({ place }) => place.list === list);
}

/** The number of an item at its own level. */
export function numberOf(document: OpenDocument, item: ListItem): number {
	const count = document.looks.lists.counter();
	for (const { block, place } of allItems(document)) {
		const { number } = count(place);
		if (block === item.block) return number;
	}
	return item.level.start;
}

/** The last list that starts before the one an item is in and has the same format at its level, or undefined for none. */
export function listBefore(document: OpenDocument, item: ListItem): string | undefined {
	const { list, level } = item.place;
	const { format, text } = item.level;
	const items = allItems(document);
	const first = items.findIndex(({ place }) => place.list === list);
	const isAlike = (other: ListItem) => {
		const read = document.looks.lists.levelAt({ list: other.place.list, level });
		return read?.format === format && read.text === text;
	};
	return items.slice(0, first).findLast(isAlike)?.place.list;
}
