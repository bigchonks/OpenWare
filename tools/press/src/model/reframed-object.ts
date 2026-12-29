import type { TurnedFrame } from "../shared/turned-point.ts";
import { ownAnchor } from "./anchor-on-page.ts";
import { wayInside } from "./drawn-objects.ts";
import { offsetsAt } from "./float-position.ts";
import type { Layout } from "./layout.ts";
import { floats, isInside, type SelectedObject } from "./selected-objects.ts";
import { checkedLength, type SizedObject } from "./size-objects.ts";

/** The frame that an object gets on its page, and which ways it is mirrored on the way there. */
interface NewFrame extends TurnedFrame {
	readonly flipsH?: boolean;
	readonly flipsV?: boolean;
}

/** Where the frame that an object gets is saved: from its anchor for one that floats, and in its group for one inside that. */
function newCorner(
	layout: Layout,
	object: SelectedObject,
	frame: TurnedFrame,
): Pick<SizedObject, "offsets" | "shift"> {
	const { drawing, placed, page, left, top, around } = object;
	if (isInside(object)) {
		// The corner goes as far as the middle does, less half of what the sides gain.
		const gained = { x: (frame.width - drawing.width) / 2, y: (frame.height - drawing.height) / 2 };
		const middle = { x: frame.left - left + gained.x, y: frame.top - top + gained.y };
		const way = wayInside(middle, around[0]?.frame);
		return { shift: { across: way.x - gained.x, down: way.y - gained.y } };
	}
	if (!floats(object)) return {};
	const { line } = ownAnchor(layout, placed);
	return { offsets: offsetsAt(drawing, frame, { page, line }) };
}

/** A selected object with the size and the place that give it another frame. Throws for one that is too large. */
export function reframedObject(
	layout: Layout,
	object: SelectedObject,
	frame: NewFrame,
): SizedObject {
	const { drawing, placed } = object;
	const { flipsH = false, flipsV = false } = frame;
	const width = checkedLength(frame.width);
	const height = checkedLength(frame.height);
	return {
		drawing,
		placed,
		size: {
			width,
			height,
			// A side that keeps its length goes on following the page.
			relativeWidth: width === drawing.width ? drawing.relativeWidth : undefined,
			relativeHeight: height === drawing.height ? drawing.relativeHeight : undefined,
			rotation: drawing.rotation,
			keepsRatio: drawing.keepsRatio,
			flipH: drawing.flipH !== flipsH,
			flipV: drawing.flipV !== flipsV,
		},
		...newCorner(layout, object, frame),
	};
}
