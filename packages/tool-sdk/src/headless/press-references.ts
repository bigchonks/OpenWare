// Part I1 of the spec, links, fields, contents, notes and captions (press.links to press.table-of-figures): the fields its criteria
// read, added to the core's interfaces in the block below.
import type { PressPlace, PressRange } from "./press.ts";

declare module "./press.ts" {
	// press.links, press.bookmarks, press.fields and press.footnotes
	interface PressState {
		/**
		 * The links on text in the order of the text, the body's first, then the other texts' in the
		 * order of `texts`; empty without any. The entries of a table of contents or figures made as
		 * links are among them. A cross-reference is a field, in `fields` alone, and a link on an
		 * object is not listed.
		 */
		readonly links: readonly PressLink[];
		/** The bookmarks by the place they start at, ordered as `links` is, the hidden ones, whose names start with _, included; empty without any. */
		readonly bookmarks: readonly PressBookmark[];
		/**
		 * The fields by the place they begin at, ordered as `links` is; field.update's `field` counts
		 * them from 1. One in the result of another, such as the PAGEREF of an entry in a table of
		 * contents, comes after that one; one in the code of another is part of that code and not
		 * listed. Empty without any.
		 */
		readonly fields: readonly PressField[];
		/** The footnotes in the order of their marks in the text: the first is {footnote: 1}. Separators are not listed. Empty without any. */
		readonly footnotes: readonly PressNote[];
		/** The endnotes, as `footnotes` lists the footnotes. */
		readonly endnotes: readonly PressNote[];
	}
}

/** A link and the text it is on. */
export interface PressLink extends PressRange {
	/** The address it opens, such as https://example.com or mailto:someone@example.com?subject=Hello%20there; null for a place in this document. */
	readonly address: string | null;
	/** The name of the bookmark it leads to, without #, such as Start or _Chapter_4; null for an address. */
	readonly place: string | null;
	/** Its ScreenTip's own text, or null when it has none and the pointer shows the address. */
	readonly screenTip: string | null;
}

/** A bookmark and the text it marks; `start` and `end` are the same for a place. */
export interface PressBookmark extends PressRange {
	/** Its name, as it was typed. */
	readonly name: string;
}

/** A field and the characters of its result, which `start` and `end` go round, also while its code shows; they are the same for one with no result. */
export interface PressField extends PressRange {
	/** Its code without the braces and the spaces at its ends, such as AUTHOR \* Upper; a field in it stands in braces, as in = {PAGE} + 1. */
	readonly code: string;
	/** The text of its result, paragraphs joined by "\n"; empty for one without a result, such as TC, or not worked out yet. */
	readonly result: string;
	/** True while it is locked, so that nothing updates it. */
	readonly locked: boolean;
	/** True while the document shows its code in place of its result. */
	readonly showsCode: boolean;
}

/** A footnote or endnote. */
export interface PressNote {
	/** Its mark as the text shows it, such as 1, i, * or a custom mark. */
	readonly mark: string;
	/** Its text without its own mark and the space after it, paragraphs joined by "\n"; empty for a note without text. */
	readonly text: string;
	/** The place just before its mark in the text. */
	readonly at: PressPlace;
	/** The page its text starts on, from 1: a footnote's is the page its mark is on. */
	readonly page: number;
}
