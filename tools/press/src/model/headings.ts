import { readInline } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { type ParagraphBlock, paragraphsWithin } from "./stories.ts";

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
