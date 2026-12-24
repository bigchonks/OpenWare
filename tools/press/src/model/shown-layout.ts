import { createSignal } from "solid-js";
import { currentDocument } from "./document.ts";
import { formattingMarks } from "./formatting-marks.ts";
import { type Layout, layOut } from "./layout.ts";
import { currentLayout } from "./state.ts";
import { isReading, type ReadingSettings, readingSettings, view } from "./view.ts";
import type { ViewFrame } from "./view-frame.ts";

/** The size of a point at a zoom of 100 per cent, in CSS pixels. */
export const FULL_SIZE = 96 / 72;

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

export { setWindowRoom, windowRoom };

/** The room between the window's edges and the text, in points. */
const EDGE = 24;

/** How wide a line of text may be in Read Mode, in points. */
const READING_WIDTHS: Readonly<Record<ReadingSettings["columnWidth"], number>> = {
	narrow: 300,
	default: 456,
	wide: 660,
};

const EDGES = { top: EDGE, bottom: EDGE, left: EDGE, right: EDGE };

/** The size of the window's room at full size, in points. */
function roomInPoints(): Room {
	const { width, height } = windowRoom() ?? USUAL_ROOM;
	return { width: width / FULL_SIZE, height: height / FULL_SIZE };
}

/** Web Layout: the text wraps to the window's width. */
function webFrame(): ViewFrame {
	const { width, height } = roomInPoints();
	const textWidth = Math.max(EDGE, width - 2 * EDGE);
	return { width, height, margins: EDGES, isEndless: true, textWidth, hidesFloating: false };
}

/** Draft: lines as long as on paper, from the window's left edge on. */
function draftFrame(): ViewFrame {
	const room = roomInPoints();
	const columns = currentDocument().sections.map((section) => section.columns[0]?.width ?? 0);
	const width = Math.max(room.width, Math.max(...columns) + 2 * EDGE);
	const height = (room.height * width) / room.width;
	const textWidth = undefined;
	return { width, height, margins: EDGES, isEndless: true, textWidth, hidesFloating: true };
}

/** Read Mode's screens: as many as the text takes, with one column in the middle of each. */
function screenFrame(): ViewFrame {
	const { width, height } = roomInPoints();
	const most = Math.max(EDGE, width - 2 * EDGE);
	const textWidth = Math.min(most, READING_WIDTHS[readingSettings().columnWidth]);
	const side = Math.max(0, (width - textWidth) / 2);
	const margins = { ...EDGES, left: side, right: side };
	return { width, height, margins, isEndless: false, textWidth, hidesFloating: false };
}

/** What the view that is shown lays the text out in, or undefined where it shows the pages. */
function shownFrame(): ViewFrame | undefined {
	switch (view()) {
		case "print-layout":
			return undefined;
		case "web-layout":
			return webFrame();
		case "draft":
			return draftFrame();
		case "read-mode":
			return readingSettings().layout === "paper" ? undefined : screenFrame();
	}
}

/** The layout of the document as the view that is shown draws it. */
export function shownLayout(): Layout {
	const frame = shownFrame();
	if (frame === undefined) return currentLayout();
	return layOut(currentDocument(), formattingMarks(), frame);
}

/** The colours of the paper that Read Mode draws, or undefined where the pages have their own. */
export function readingPaper(): string | undefined {
	return isReading() && readingSettings().pageColour === "sepia" ? "#F5ECD7" : undefined;
}
