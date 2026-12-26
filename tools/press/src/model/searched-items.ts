import type { PressPlace } from "@openware/tool-sdk/headless";
import { fieldsIn } from "./fields.ts";
import type { OpenDocument } from "./open-document.ts";
import { passagePlace } from "./passages.ts";
import { remembered } from "./remembered.ts";
import type { SearchedItem } from "./text-pattern.ts";

/** Where each item of a kind ends, by where it starts, in each passage by its place among them. */
type ItemEnds = ReadonlyMap<number, ReadonlyMap<number, number>>;

interface ItemRange {
	readonly start: PressPlace;
	readonly end: PressPlace;
}

function endsOf(document: OpenDocument, items: readonly ItemRange[]): ItemEnds {
	const ends = new Map<number, Map<number, number>>();
	for (const item of items) {
		const start = passagePlace(document, item.start);
		const end = passagePlace(document, item.end);
		const inPassage = ends.get(start.passage) ?? new Map<number, number>();
		if (start.passage === end.passage) inPassage.set(start.offset, end.offset);
		ends.set(start.passage, inPassage);
	}
	return ends;
}

function readFields(document: OpenDocument): ItemEnds {
	const fields = fieldsIn(document).map(({ paragraph, start, to, end }): ItemRange => {
		const where = paragraph.story.where;
		return {
			start: { in: where, paragraph: paragraph.number, offset: start },
			end: { in: where, paragraph: to.number, offset: end },
		};
	});
	return endsOf(document, fields);
}

/** The items of each kind in a document: the results of its fields, and the text that comments are on. */
const READERS: Readonly<Record<SearchedItem, (document: OpenDocument) => ItemEnds>> = {
	field: remembered(readFields),
	comment: remembered((document: OpenDocument) => endsOf(document, document.comments)),
};

/** Where the item of a kind that starts at an offset of a passage ends, or undefined where none starts there. */
export function itemEnd(
	document: OpenDocument,
	passage: number,
	item: SearchedItem,
	at: number,
): number | undefined {
	return READERS[item](document).get(passage)?.get(at);
}
