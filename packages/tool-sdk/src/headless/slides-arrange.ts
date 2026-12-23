// Part C of the spec, arrange (slides.shape-effects to slides.default-shape): the fields its criteria read, added to the core's interfaces in the block below.
declare module "./slides.ts" {
	// slides.format-pane, slides.selection-pane (the open task pane and its tab are the core's taskPane and taskPaneTab)
	interface SlidesState {
		/** What the Selection pane lists for the current slide, from the top (the front) down, each group followed by its objects; empty while the pane is not shown. */
		readonly selectionPane: readonly SlidesPaneItem[];
	}

	// slides.align
	interface SlidesState {
		/** What Arrange > Align checks: slide for Align to Slide, selected for Align Selected Objects; slide while fewer than two objects are selected. */
		readonly alignTo: "slide" | "selected";
	}
}

/** An item of the Selection pane's list. */
export interface SlidesPaneItem {
	/** The object's name. */
	readonly name: string;
	/** How far it is indented: 0 for an object on the slide, 1 for one in a group, 2 in a group within a group. */
	readonly depth: number;
}
