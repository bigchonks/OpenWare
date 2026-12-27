import type { AxisPosition } from "./drawing.ts";
import { type AnchorLine, floatingCorner } from "./float-position.ts";
import type { FloatingRows } from "./flow.ts";
import type { SizingPage } from "./relative-size.ts";

/** A place along a page for something of a size, moved as little as keeps it on the page, from its start on. */
function heldWithin(place: number, size: number, length: number): number {
	return Math.max(0, Math.min(place, length - size));
}

/** The place of a table across a page, inside and outside being the sides that the binding of the pages tells. */
function sideAcross(position: AxisPosition, isEven: boolean): AxisPosition {
	if (position.align === "inside") return { ...position, align: isEven ? "right" : "left" };
	if (position.align === "outside") return { ...position, align: isEven ? "left" : "right" };
	return position;
}

/** Where a floating table stands on the page of the paragraph it is anchored to: all of it on the page. */
export function tableCorner(
	{ float, frame, height }: Pick<FloatingRows, "float" | "frame" | "height">,
	page: SizingPage,
	line: AnchorLine | undefined,
): { readonly left: number; readonly top: number } {
	const { width } = frame;
	const horizontal = sideAcross(float.horizontal, page.isEven);
	const { left, top } = floatingCorner({ ...float, horizontal, width, height }, page, line);
	return {
		left: heldWithin(left, width, page.width),
		top: heldWithin(top, height, page.height),
	};
}
