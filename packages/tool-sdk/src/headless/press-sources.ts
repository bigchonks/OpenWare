// Part I2 of the spec, citations, indexes and controls (press.citations to press.text-from-file): the fields its criteria
// read, added to the core's interfaces in the block below, and the results of its commands.
//
// The fields of a source are text, as the boxes of Create Source hold them: tests give reference.add-source and
// reference.edit-source {year: "2020", volume: "12", accessed: {year: "2026", month: "May", day: "1"}}.
import type { PressRange } from "./press.ts";

declare module "./press.ts" {
	// press.quick-parts, press.content-controls and press.control-properties
	interface PressState {
		/**
		 * The content controls in the order they start, the body's first, then the other texts' in the
		 * order of `texts`, one that holds others before them; empty without any. Those of
		 * insert.content-control and insert.document-property, and the same ones in an opened file. What
		 * the file also keeps in a w:sdt is not listed: a citation, a bibliography, a table of contents,
		 * a cover page or another block of a gallery, and each item of a repeating section.
		 */
		readonly contentControls: readonly PressContentControl[];
	}
}

/** A content control and the text it holds, from its first character to after its last, as text.select takes it. */
export interface PressContentControl extends PressRange {
	/** Its kind, as Insert > Content Controls names it; Plain Text for one bound to a document property. */
	readonly kind:
		| "Rich Text"
		| "Plain Text"
		| "Picture"
		| "Check Box"
		| "Combo Box"
		| "Drop-Down List"
		| "Date Picker"
		| "Repeating Section";
	/** The text it shows, its paragraphs joined by "\n": its prompt while it is empty, such as Choose an item. or [Title]. */
	readonly text: string;
}

// press.manage-sources

/** What reference.list-sources resolves with: each list in the order of its sortBy. */
export interface PressSourceLists {
	/** The document's sources. */
	readonly current: readonly PressListedSource[];
	/** The master list's. */
	readonly master: readonly PressListedSource[];
}

/** A source as the Source Manager lists it. A field without a value is empty. */
export interface PressListedSource {
	/** Its tag, such as Smi20. */
	readonly tag: string;
	/** Its Type of Source, such as Book. */
	readonly type: string;
	/** Its authors as reference.add-source takes them, such as Lee, Ana; Brown, Tom, or its organisation. */
	readonly author: string;
	readonly title: string;
	/** Its year as text, such as 2020. */
	readonly year: string;
	/** Whether the open document cites it. */
	readonly cited: boolean;
}
