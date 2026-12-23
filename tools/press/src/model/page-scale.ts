import { createSignal } from "solid-js";
import { currentLayout } from "./state.ts";

/** The size of a point at a zoom of 100 per cent, in CSS pixels. */
const FULL_SIZE = 96 / 72;

/** The smallest a point is drawn, in CSS pixels. */
const LEAST_SIZE = 0.25;

/** The room kept beside the pages, in CSS pixels. */
const MARGIN = 32;

/** The width that the window leaves the pages, in CSS pixels, or 0 before it is known. The pages stand in its middle. */
const [pageRoom, setPageRoom] = createSignal(0);

export { pageRoom, setPageRoom };

/** The size a point of the pages is drawn at, in CSS pixels: full size, or what fits the widest page in a narrower window. */
export function pointSize(): number {
	const room = pageRoom();
	if (room === 0) return FULL_SIZE;
	const widest = Math.max(...currentLayout().pages.map((page) => page.width));
	return Math.max(LEAST_SIZE, Math.min(FULL_SIZE, (room - MARGIN) / widest));
}
