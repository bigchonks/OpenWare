import { type View, zoomAbout } from "./zoom-about.ts";

/** Two fingers on the timeline: how far their middle is from its start, in pixels, and how far apart they are. */
export interface Fingers {
	middle: number;
	apart: number;
}

/** The nearest two fingers count as, so that a pinch cannot zoom out without end. */
const NEAREST = 24;

/**
 * `view`, shown `width` pixels wide, after two fingers moved: apart zooms in and together zooms
 * out, and the time that was between them stays between them, so moving both scrolls. The view
 * starts no earlier than 0 s.
 */
export function pinchedView(view: View, width: number, from: Fingers, to: Fingers): View {
	const time = view.start + (from.middle / width) * (view.end - view.start);
	const factor = Math.max(NEAREST, to.apart) / Math.max(NEAREST, from.apart);
	const zoomed = zoomAbout(view, time, factor);
	const span = zoomed.end - zoomed.start;
	const start = Math.max(0, time - (to.middle / width) * span);
	return { start, end: start + span };
}
