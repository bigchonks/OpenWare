// Part H1 of the spec, shapes (press.shapes to press.format-shape-pane): the fields its criteria
// read, added to the core's interfaces in the block below.
declare module "./press.ts" {
	// press.edit-shape, press.format-shape-pane
	interface PressState {
		/**
		 * Edit Points while it is on: the name of the object whose points are being edited and the
		 * points of its outline in path order, as shape.move-point, shape.delete-point,
		 * shape.delete-segment and shape.point-type count them from 0, in points from its page's
		 * top-left corner (a rectangle's are its top-left, top-right, bottom-right and bottom-left
		 * corners); null while Edit Points is off.
		 */
		readonly editPoints: {
			readonly object: string;
			readonly points: readonly PressPoint[];
		} | null;
		/**
		 * The sections of the open task pane that are open now, named as their buttons are and in the
		 * pane's order, such as Fill and Line in Format Shape; format.shape-pane with a section opens
		 * that one. Empty for a pane without sections, and while no pane is open.
		 */
		readonly taskPaneSections: readonly string[];
	}

	// press.lines, press.linked-text-boxes
	interface PressObject {
		/** A line's or connector's ends in points from its page's top-left corner: start where it was drawn from, end where it was drawn to; null for other objects. */
		readonly ends: { readonly start: PressPoint; readonly end: PressPoint } | null;
		/** A line's or connector's glued ends: the name of the object each end is glued to, or null while that end is loose; null for other objects. */
		readonly glue: { readonly start: string | null; readonly end: string | null } | null;
		/** The name of the text box its text goes on in, as Shape > Create Link sets it; null while it links to none, and for objects that hold no text. */
		readonly linksTo: string | null;
		/**
		 * The text that flows in its frame, paragraphs joined by "\n" with none at the end: for a text
		 * box in a chain of linked ones the part of the chain's text that it shows, whose paragraphs
		 * `texts` gives under the chain's first box alone; for another object all its text, also what
		 * runs on past its edge. The last box of a chain has all the text left over. Empty when it
		 * shows none.
		 */
		readonly shownText: string;
	}
}

/** A place on a page in points from its top-left corner. */
export interface PressPoint {
	readonly x: number;
	readonly y: number;
}
