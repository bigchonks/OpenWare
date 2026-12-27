import type { OfficePackage } from "./package.ts";
import { slideViewPart, VIEW_ORDER, withSlideView } from "./slide-view-part.ts";
import type { Point } from "./turn-point.ts";
import { emuOf, pointsOf } from "./units.ts";
import { viewProperties, withViewProperties } from "./view.ts";
import { booleanAttribute, element, findChild, numberAttribute, withElements } from "./xml.ts";

/** The grid over the slides of a presentation, whose lines run from a slide's top-left corner. */
export interface DrawingGrid {
	/** Whether an object's corners snap to it while the object is drawn, moved or resized. */
	readonly snaps: boolean;
	/** The space between its lines, in points. */
	readonly spacing: number;
}

export const POINTS_PER_CENTIMETRE = 72 / 2.54;

/** The spacings that a grid can have, in points: from about a millimetre to two inches. */
export const LEAST_SPACING = 2.8;
export const MOST_SPACING = 144;

/** The spacing of a presentation whose file gives none. */
const USUAL_SPACING = POINTS_PER_CENTIMETRE / 5;

/** The spacing that a file gives, held to those that a grid can have. */
function heldSpacing(width: number): number {
	return width > 0 ? Math.min(MOST_SPACING, Math.max(LEAST_SPACING, width)) : USUAL_SPACING;
}

/** The grid of a presentation. */
export function gridOf(pack: OfficePackage): DrawingGrid {
	const properties = viewProperties(pack);
	const slideView = slideViewPart(properties);
	const spacing = findChild(properties, "p:gridSpacing");
	return {
		// In Office Open XML, a view of the slide has objects snap unless it says that they do not.
		snaps: slideView !== undefined && (booleanAttribute(slideView, "snapToGrid") ?? true),
		spacing: heldSpacing(pointsOf(numberAttribute(spacing, "cx", 0))),
	};
}

/** The package with another grid. */
export function withGrid(pack: OfficePackage, { snaps, spacing }: DrawingGrid): OfficePackage {
	const side = emuOf(spacing);
	const attributes = { snapToGrid: snaps ? "1" : "0" };
	return withViewProperties(pack, (properties) =>
		withElements(withSlideView(properties, { attributes }), {
			order: VIEW_ORDER,
			replaced: ["p:gridSpacing"],
			added: [element("p:gridSpacing", { cx: side, cy: side })],
		}),
	);
}

/** The place on a grid nearest to a point of the slide. */
export function nearestOnGrid({ x, y }: Point, spacing: number): Point {
	const nearest = (place: number) => Math.round(place / spacing) * spacing;
	return { x: nearest(x), y: nearest(y) };
}
