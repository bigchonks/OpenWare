import type { PressZoom } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { currentLayout } from "./state.ts";
import { isPhone } from "./touch.ts";
import { view } from "./view.ts";
import { FULL_ZOOM, isZoomChosen, withinZooms, type ZoomChoice, zoomChoice } from "./zoom.ts";

/** The size of a point at a zoom of 100 per cent, in CSS pixels. */
const FULL_SIZE = 96 / 72;

interface Room {
	readonly width: number;
	readonly height: number;
}

/** The room of a session without a window, in CSS pixels. */
const USUAL_ROOM: Room = { width: 1280, height: 720 };

/** The room that the window leaves the document, in CSS pixels, or null before it is known. */
const [windowRoom, setWindowRoom] = createSignal<Room | null>(null, {
	equals: (one, other) => one?.width === other?.width && one?.height === other?.height,
});

/** How far the document is scrolled across and down, in CSS pixels. */
const [scrolledAcross, setScrolledAcross] = createSignal(0);
const [scrolledDown, setScrolledDown] = createSignal(0);

export {
	scrolledAcross,
	scrolledDown,
	setScrolledAcross,
	setScrolledDown,
	setWindowRoom,
	windowRoom,
};

/** The room kept beside and above the pages, both sides together, and between two of them, in CSS pixels. */
export const PAGE_MARGIN = 32;
const PAGE_GAP = 16;

/** The size of a point that fits `count` pages of a length, in points, into a length of the window. */
function fittingSize(room: number, length: number, count = 1): number {
	return (room - PAGE_MARGIN - (count - 1) * PAGE_GAP) / count / length;
}

/** The size of a point at which the largest pages show as a zoom that fits them to the window asks. */
function fittedSize(choice: Exclude<ZoomChoice, { fit: "none" }>): number {
	const { pages } = currentLayout();
	const { width, height } = windowRoom() ?? USUAL_ROOM;
	const widest = Math.max(...pages.map((page) => page.width));
	if (choice.fit === "page-width") return fittingSize(width, widest);
	if (choice.fit === "text-width") {
		// The page stands in the middle of the window, so its text does too only without the narrower margin twice.
		const texts = pages.map(({ width: page, margins: { left, right } }) =>
			Math.max(1, page - 2 * Math.min(left, right)),
		);
		return fittingSize(width, Math.max(...texts));
	}
	const { across, down } = choice.fit === "many-pages" ? choice : { across: 1, down: 1 };
	const highest = Math.max(...pages.map((page) => page.height));
	return Math.min(fittingSize(width, widest, across), fittingSize(height, highest, down));
}

/** The whole per cent that a zoom comes to in the window. */
export function percentOf(choice: ZoomChoice): number {
	if (choice.fit === "none") return choice.percent;
	return withinZooms(Math.floor((fittedSize(choice) / FULL_SIZE) * 100));
}

const PAGE_WIDTH: ZoomChoice = { fit: "page-width" };

/** The zoom a view is drawn at: the one chosen, but on a phone pages are as wide as the screen until one is. */
function drawnChoice(shown: ReturnType<typeof view>): ZoomChoice {
	const choice = zoomChoice(shown);
	if (!isPhone() || shown !== "print-layout" || isZoomChosen(shown)) return choice;
	return percentOf(PAGE_WIDTH) < percentOf(choice) ? PAGE_WIDTH : choice;
}

/** The whole per cent of the zoom that Print Layout is saved with, whatever a phone draws it at. */
export function savedPercent(): number {
	return percentOf(zoomChoice("print-layout"));
}

/** The zoom of a view, or of the one that is shown, as the state tells it. */
export function shownZoom(shown = view()): PressZoom {
	const choice = drawnChoice(shown);
	const { across, down } = choice.fit === "many-pages" ? choice : { across: 1, down: 1 };
	return { percent: percentOf(choice), fit: choice.fit, across, down };
}

/** The size of a point at the zoom of the view that is shown, in CSS pixels. */
export function zoomedSize(): number {
	return (FULL_SIZE * shownZoom().percent) / 100;
}

/** The size of the window's room at the zoom of the view that is shown, in points. */
export function roomInPoints(): Room {
	const { width, height } = windowRoom() ?? USUAL_ROOM;
	const size = zoomedSize();
	return { width: width / size, height: height / size };
}

/** Whether pages wider than the window are drawn as wide as it is: only those zoomed in on are scrolled across, and on a phone those whose zoom was chosen. */
export function shrinksToWindow(): boolean {
	if (isPhone() && view() === "print-layout") return false;
	const { fit, percent } = shownZoom();
	return fit === "none" && percent <= FULL_ZOOM;
}
