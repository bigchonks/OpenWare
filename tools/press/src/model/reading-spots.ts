import type { PressPlace } from "@openware/tool-sdk/headless";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import { readingOrder } from "./passages.ts";
import { paragraphAt } from "./places.ts";
import { remembered } from "./remembered.ts";
import { compareSpots, type Spot } from "./selection.ts";
import { type ParagraphBlock, paragraphsWithin, type Story } from "./stories.ts";

/** Counts the paragraphs of a document as they are read: those of an object's text after the paragraph that it is anchored in, and the texts beside the body after that. */
function countParagraphs(document: OpenDocument): ReadonlyMap<ParagraphBlock, number> {
	const numbers = new Map<ParagraphBlock, number>();
	const anchored = Map.groupBy(document.drawings, ({ paragraph }) => paragraph);
	const countObject = ({ stories }: AnchoredDrawing) => {
		for (const story of stories.values()) countStory(story);
	};
	const countStory = (story: Story) => {
		for (const paragraph of paragraphsWithin(story)) {
			if (numbers.has(paragraph)) continue;
			numbers.set(paragraph, numbers.size);
			anchored.get(paragraph)?.forEach(countObject);
		}
	};
	readingOrder(document).forEach(countStory);
	return numbers;
}

const paragraphNumbers = remembered(countParagraphs);

/** Where a place is in all that is read of a document, or undefined in a header or footer that repeats an earlier section's. */
export function readingSpot(document: OpenDocument, place: PressPlace): Spot | undefined {
	const paragraph = paragraphNumbers(document).get(paragraphAt(document, place));
	return paragraph === undefined ? undefined : { paragraph, offset: place.offset };
}

/** Things that start at places of a document, in the order that they are read in. */
export function inReadingOrder<Item extends { readonly start: PressPlace }>(
	document: OpenDocument,
	items: readonly Item[],
): { readonly item: Item; readonly spot: Spot }[] {
	return items
		.flatMap((item) => {
			const spot = readingSpot(document, item.start);
			return spot === undefined ? [] : [{ item, spot }];
		})
		.sort((one, other) => compareSpots(one.spot, other.spot));
}
