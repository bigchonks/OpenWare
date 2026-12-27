import { type AnchorLine, floatingCorner } from "./float-position.ts";
import type { FloatingRows } from "./flow.ts";
import type { SizingPage } from "./relative-size.ts";

/** A place along a page for something of a size, moved as little as keeps it on the page, from its start on. */
function heldWithin(place: number, size: number, length: number): number {
	return Math.max(0, Math.min(place, length - size));
}

/** Where a floating table stands on the page of the paragraph it is anchored to: all of it on the page. */
export function tableCorner(
	{ float, frame, height }: Pick<FloatingRows, "float" | "frame" | "height">,
	page: SizingPage,
	line: AnchorLine | undefined,
): { readonly left: number; readonly top: number } {
	const { width } = frame;
	const { left, top } = floatingCorner({ ...float, width, height }, page, line);
	return {
		left: heldWithin(left, width, page.width),
		top: heldWithin(top, height, page.height),
	};
}
