import { FULL_SIZE, shownLayout, windowRoom } from "./shown-layout.ts";

/** The smallest a point is drawn, in CSS pixels. */
const LEAST_SIZE = 0.25;

/** The room kept beside the pages, in CSS pixels. */
const MARGIN = 32;

/** The size a point of the document is drawn at, in CSS pixels: full size, or what fits the widest page in a narrower window. */
export function pointSize(): number {
	const { width: room } = windowRoom() ?? { width: 0 };
	if (room === 0) return FULL_SIZE;
	const { frame, pages } = shownLayout();
	const size =
		frame === undefined
			? (room - MARGIN) / Math.max(...pages.map((page) => page.width))
			: room / frame.width;
	return Math.max(LEAST_SIZE, Math.min(FULL_SIZE, size));
}
