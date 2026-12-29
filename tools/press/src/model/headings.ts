import { readInline } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { remembered } from "./remembered.ts";
import { type Block, type ParagraphBlock, paragraphsWithin } from "./stories.ts";

/** A heading of the document's body. */
export interface Heading {
	readonly paragraph: ParagraphBlock;
	/** Its outline level, from 1. */
	readonly level: number;
	readonly text: string;
}

/** A paragraph's text as lists of headings show it: on one line and without its objects. */
export function headingText({ element }: ParagraphBlock): string {
	return readInline(element)
		.text.replace(/[\s\uFFFC]+/g, " ")
		.trim();
}

/** The headings of a document that have a text, in its order. */
export function headingsIn(document: OpenDocument): Heading[] {
	return paragraphsWithin(document.body).flatMap((paragraph) => {
		const level = document.looks.paragraph(paragraph).look.outline;
		if (level === null) return [];
		const text = headingText(paragraph);
		return text === "" ? [] : [{ paragraph, level, text }];
	});
}

function readBodyHeadings(document: OpenDocument): readonly Heading[] {
	return headingsIn(document).filter(({ paragraph }) => paragraph.story === document.body);
}

/** The headings of the body without those in its tables, which the Navigation pane lists and numbers from 1. */
export const bodyHeadings = remembered(readBodyHeadings);

/** A heading with all that is under it, up to the next one of its level or a higher one. */
export type HeadingPart = readonly [ParagraphBlock, ...Block[]];

/** The outline level of a block, infinity for one that is no heading with text. */
export function headingLevel({ looks }: OpenDocument, block: Block): number {
	const level = block.kind === "table" ? null : looks.paragraph(block).look.outline;
	const isHeading = level !== null && block.kind === "paragraph" && headingText(block) !== "";
	return isHeading ? level : Number.POSITIVE_INFINITY;
}

/** A heading with the blocks that go with it. */
export function headingPart(document: OpenDocument, heading: ParagraphBlock): HeadingPart {
	const { blocks } = heading.story;
	const level = headingLevel(document, heading);
	const under = blocks.slice(blocks.indexOf(heading) + 1);
	const end = under.findIndex((block) => headingLevel(document, block) <= level);
	return [heading, ...under.slice(0, end < 0 ? under.length : end)];
}
