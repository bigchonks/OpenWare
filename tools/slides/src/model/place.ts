import type { CellSelection } from "./table.ts";
import type { Ungrouped } from "./ungrouped.ts";
import type { View } from "./view.ts";
import type { XmlElement } from "./xml.ts";

/** The slides selected in the thumbnail pane, by the paths of their parts, which stay as slides move. */
export interface SlideSelection {
	readonly selected: ReadonlySet<string>;
	/** The slide the slide editor shows. */
	readonly current: string | null;
	/** The slide clicked last, where a range starts. */
	readonly anchor: string | null;
}

/** Characters of a text, as offsets from 0 with its paragraphs joined by "\n"; start and end are equal for a cursor. */
export interface TextRange {
	readonly start: number;
	readonly end: number;
}

/** Selected text, or the text cursor. */
export interface TextSelection extends TextRange {
	/** Whether the text cursor is at the start of the selected text, as after selecting leftwards; it is at the end otherwise. */
	readonly isBackward?: boolean;
	/** The a:rPr that text typed at the cursor takes, where a text command set it there. */
	readonly typing?: XmlElement;
}

/** What is selected on the current slide. */
export interface ObjectSelection {
	/** The names of the selected objects. */
	readonly names: ReadonlySet<string>;
	/** The selected text of the one object whose text is being edited, or null while none is. */
	readonly text: TextSelection | null;
	/** Where that object is edited when it is a table; its first cell when left out. */
	readonly cells?: CellSelection | undefined;
}

/** All that is selected, and the view it is selected in. */
export interface Place {
	readonly slides: SlideSelection;
	readonly objects: ObjectSelection;
	readonly notes: TextSelection | null;
	readonly pane: "slides" | "editor";
	readonly view: View;
	/** The groups that Regroup can make again. */
	readonly ungrouped: readonly Ungrouped[];
}
