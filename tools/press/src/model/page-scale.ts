import { points } from "../shared/points.ts";
import { shownLayout } from "./shown-layout.ts";
import { PAGE_MARGIN, shownZoom, shrinksToWindow, windowRoom, zoomedSize } from "./shown-zoom.ts";
import { isReading } from "./view.ts";

/** The smallest a point is drawn to fit a narrow window, in CSS pixels. */
const LEAST_SIZE = 0.25;

function widestPage(): number {
	return Math.max(...shownLayout().pages.map((page) => page.width));
}

/** The size a point of the document is drawn at, in CSS pixels: that of the zoom, or what fits the widest page in a narrower window. */
export function pointSize(): number {
	const size = zoomedSize();
	const { width: room } = windowRoom() ?? { width: 0 };
	if (room === 0 || !shrinksToWindow()) return size;
	const { frame } = shownLayout();
	const fitting = frame === undefined ? (room - PAGE_MARGIN) / widestPage() : room / frame.width;
	return Math.min(size, Math.max(LEAST_SIZE, fitting));
}

/** How many pages stand beside each other. */
export function pagesAcross(): number {
	return isReading() ? 1 : Math.min(shownZoom().across, shownLayout().pages.length);
}

/** The columns that the pages stand in, as the style of a grid whose points have the size they are drawn at. */
export function pageGrid() {
	return {
		"--press-point": `${pointSize()}px`,
		"grid-template-columns": `repeat(${pagesAcross()}, ${points(widestPage())})`,
	};
}
