import type { PressRange } from "@openware/tool-sdk/headless";
import { changeParagraphs } from "./change-paragraphs.ts";
import { typedOver, typingProperties } from "./edit-text.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { paragraphIn, storyAt, type Where } from "./places.ts";
import type { ParagraphBlock, Story } from "./stories.ts";
import type { XmlElement } from "./xml.ts";

/** A range of the text and what takes its place, each "\n" in that starting a paragraph. */
export interface Replacement {
	readonly range: PressRange;
	readonly text: string;
}

/** What takes the place of each paragraph that some replacements in one text touch. They come in the order of the text and do not overlap. */
function changedParagraphs(
	document: OpenDocument,
	story: Story,
	replacements: readonly Replacement[],
): [ParagraphBlock, readonly XmlElement[]][] {
	const changed = new Map<number, readonly XmlElement[]>();
	/** A paragraph as the replacements after it have left it. */
	const current = (number: number): ParagraphBlock => {
		const block = paragraphIn(story, number);
		const [element = block.element] = changed.get(number) ?? [];
		return { ...block, element };
	};
	// From the last one back, so that the offsets of those before it still hold.
	for (const { range, text } of replacements.toReversed()) {
		const { paragraph, start, to, end } = range;
		const first = current(paragraph);
		const last = to === paragraph ? first : current(to);
		const properties = typingProperties(story, range);
		const typed = typedOver(document, { first, last, start, end }, text, properties);
		const following = changed.get(to)?.slice(1) ?? [];
		for (let number = paragraph + 1; number <= to; number += 1) changed.set(number, []);
		changed.set(paragraph, [...typed, ...following]);
	}
	return [...changed].map(([number, elements]) => [paragraphIn(story, number), elements]);
}

/** Replaces ranges of texts none of which stands in a paragraph of another. */
function replaceApart(document: OpenDocument, replacements: readonly Replacement[]): OfficePackage {
	const byStory = Map.groupBy(replacements, ({ range }) => storyAt(document, range.in));
	const changes = [...byStory].flatMap(([story, each]) =>
		changedParagraphs(document, story, each).map(
			([block, elements]) => [block, () => elements] as const,
		),
	);
	return changeParagraphs(document, new Map(changes));
}

/** The name of the object whose text a text is or stands in, or undefined outside of objects. */
function objectAround(where: Where): string | undefined {
	if (where === null) return undefined;
	if ("object" in where) return where.object;
	return "table" in where ? objectAround(where.in ?? null) : undefined;
}

/**
 * The document's package with text in place of several ranges, given in reading order. The texts
 * of objects come first, the innermost before the others, as their paragraphs stand in others.
 */
export function replaceRanges(
	document: OpenDocument,
	replacements: readonly Replacement[],
): OfficePackage {
	const groups = Map.groupBy(replacements, ({ range }) => objectAround(range.in));
	const outside = groups.get(undefined) ?? [];
	groups.delete(undefined);
	return [...[...groups.values()].reverse(), outside].reduce(
		(pack, each) => (each.length === 0 ? pack : replaceApart(openDocument(pack), each)),
		document.pack,
	);
}
