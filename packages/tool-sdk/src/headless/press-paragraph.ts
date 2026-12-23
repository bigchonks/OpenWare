// Part C of the spec, paragraphs and lists (press.alignment to press.list-fields): the fields its criteria
// read, added to the core's interfaces in the block below.
declare module "./press.ts" {
	// press.formatting-marks
	interface PressState {
		/** True while Show Formatting Marks is on; false at the start. The marks Options always shows do not turn it on. */
		readonly formattingMarks: boolean;
	}

	// press.paragraph-dialog, press.tabs, press.drop-cap and press.text-direction
	interface PressParagraph {
		/** Its outline level from 1 to 9, its own or its style's, as the Paragraph dialog's Outline level shows it: 1 in Heading 1; null for Body Text, as in Normal. */
		readonly outlineLevel: number | null;
		/** The tab stops in force, its own and its style's without those cleared for it, from the smallest position to the largest. The document's default stops and a list's own stop are left out; empty when there are none. */
		readonly tabStops: readonly PressTabStop[];
		/** The direction it runs in, its own or its style's: left-to-right in Normal. `align` and `indent` say what is drawn: a paragraph aligned left and indented 36 on the left that turns right-to-left reads aligned right with `indent.right` 36, and its firstLine is counted from the right. */
		readonly direction: "left-to-right" | "right-to-left";
		/** Its drop cap, or null without one. The letters stay the start of the paragraph's text, and paragraph and offsets count as if there were no drop cap, though the file keeps them in a paragraph of their own. */
		readonly dropCap: PressDropCap | null;
	}
}

/** A tab stop of a paragraph, in the words of format.tabs. */
export interface PressTabStop {
	/** Points from the left margin. */
	readonly position: number;
	readonly alignment: "Left" | "Centre" | "Right" | "Decimal" | "Bar";
	/** What fills the space before it; None without a leader. */
	readonly leader: "None" | "Dots" | "Hyphens" | "Underline" | "Middle dots";
}

/** The large letters a paragraph starts with. */
export interface PressDropCap {
	/** The letters dropped, such as T. */
	readonly text: string;
	/** dropped with the text round it, or in-margin, as insert.drop-cap takes it. */
	readonly position: "dropped" | "in-margin";
	/** Its height in lines, 3 from insert.drop-cap. */
	readonly lines: number;
}
