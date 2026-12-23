// Part C of the spec, shapes (slides.shapes to slides.outline): the fields its criteria read, added to the core's interfaces in the block below.
declare module "./slides.ts" {
	// slides.fill, slides.change-shape
	interface SlidesState {
		/** Recent Colours as every colour menu lists them, the latest first, each #RRGGBB: colours given as #RRGGBB, typed into the Colours dialog or picked with the eyedropper; empty while there are none. */
		readonly recentColours: readonly string[];
		/**
		 * Edit Points while it is on: the object whose points are being edited and the points of its
		 * outline in path order, as shape.move-point, shape.delete-point and shape.point-type count them
		 * from 0, each on the slide in points (a rectangle's are its top-left, top-right, bottom-right and
		 * bottom-left corners); null while Edit Points is off.
		 */
		readonly editPoints: {
			readonly object: string;
			readonly points: readonly { readonly x: number; readonly y: number }[];
		} | null;
	}

	// slides.lines
	interface SlideObject {
		/** A line's or connector's ends on the slide in points: start where it was drawn from, end where it was drawn to; null for other objects. */
		readonly ends: {
			readonly start: { readonly x: number; readonly y: number };
			readonly end: { readonly x: number; readonly y: number };
		} | null;
		/** A line's or connector's glued ends: the name of the object each end is glued to, or null while that end is loose; null for other objects. */
		readonly glue: { readonly start: string | null; readonly end: string | null } | null;
	}
}

export {};
