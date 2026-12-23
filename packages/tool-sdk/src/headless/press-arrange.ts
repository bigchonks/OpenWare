// Part H2 of the spec, arranging objects and ink (press.move-resize to press.ink-convert): the fields its criteria
// read, added to the core's interfaces in the block below.
declare module "./press.ts" {
	// press.wrap-points
	interface PressState {
		/**
		 * The points of the selected object's wrap outline while Edit Wrap Points is on, in the order
		 * of the indexes arrange.move-wrap-point takes, the first one not repeated at the end; a
		 * rectangle's are its top-left, top-right, bottom-right and bottom-left corners. Null while no
		 * wrap points are edited.
		 */
		readonly wrapPoints: readonly PressPagePoint[] | null;
	}

	// press.selection-pane (the open pane is the core's taskPane, Selection)
	interface PressState {
		/** What the Selection pane lists for the page of the cursor or the selected object: the floating objects from the front, at the top, to the back, each group followed by its own from front to back, then those in line in the order of the text; hidden ones too. Empty while the pane is not shown. */
		readonly selectionPane: readonly PressPaneItem[];
	}

	// press.selection-pane
	interface PressObject {
		/** True while the Selection pane's eye button or Hide All hides it, or the group it is in; Hide Ink does not change it. */
		readonly hidden: boolean;
	}

	// press.ink
	interface PressState {
		/** The Draw menu's pens in order, named as its items are: the kind, a colon, the colour and the thickness, such as Pen: Black, 0.35 mm. */
		readonly pens: readonly string[];
		/** True while Review > Ink > Hide Ink is checked: no ink shows on the pages or in exports, though every ink object stays in `objects`. */
		readonly inkHidden: boolean;
	}

	// press.ink
	interface PressObject {
		/** An ink object's strokes; null for other objects. */
		readonly ink: PressInk | null;
	}
}

/** A point on a page, [x, y] in points from its top-left corner. */
export type PressPagePoint = readonly [number, number];

/** An item of the Selection pane's list. */
export interface PressPaneItem {
	/** The object's name. */
	readonly name: string;
	/** How far it is indented: 0 for an object of the page, 1 for one in a group, 2 in a group within a group. */
	readonly depth: number;
}

/** An ink object, as the Draw menu's pens draw it. */
export interface PressInk {
	/** Its strokes in the order drawn, each the points its line's middle passes through on the object's page, in order; a stroke the point eraser splits becomes two, in one ink object or in two. */
	readonly strokes: readonly (readonly PressPagePoint[])[];
}
