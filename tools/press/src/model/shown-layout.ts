import { currentDocument } from "./document.ts";
import { openingReach } from "./folding.ts";
import { type Layout, layOut } from "./layout.ts";
import type { OpenDocument } from "./open-document.ts";
import { outlineSettings } from "./outline-settings.ts";
import { previewedDocument } from "./previewed-document.ts";
import { shownMarkRoom } from "./shown-marks.ts";
import { roomInPoints, shrinksToWindow } from "./shown-zoom.ts";
import { currentLayout } from "./state.ts";
import { hidesFloating, isReading, type ReadingSettings, readingSettings, view } from "./view.ts";
import type { ViewFrame } from "./view-frame.ts";

/** The room between the window's edges and the text, in points. */
const EDGE = 24;

/** How wide a line of text may be in Read Mode, in points. */
const READING_WIDTHS: Readonly<Record<ReadingSettings["columnWidth"], number>> = {
	narrow: 300,
	default: 456,
	wide: 660,
};

const EDGES = { top: EDGE, bottom: EDGE, left: EDGE, right: EDGE };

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
	const height = shrinksToWindow() ? (room.height * width) / room.width : room.height;
	const textWidth = undefined;
	return { width, height, margins: EDGES, isEndless: true, textWidth, hidesFloating: true };
}

/** Outline view: every paragraph on lines of its own, as wide as the window. */
function outlineFrame(): ViewFrame {
	const outline = { ...outlineSettings(), opening: openingReach() };
	return { ...webFrame(), hidesFloating: true, outline };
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
		case "outline":
			return outlineFrame();
		case "read-mode":
			return readingSettings().layout === "paper" ? undefined : screenFrame();
	}
}

function layoutInView(document: OpenDocument): Layout {
	return layOut(document, shownMarkRoom(), shownFrame());
}

/** The layout of the document as the view that is shown draws it. */
export function shownLayout(): Layout {
	return layoutInView(currentDocument());
}

/** The layout that the pages are drawn from: that of what is previewed while something is, or else that of the document. */
export function pageLayout(): Layout {
	return layoutInView(previewedDocument() ?? currentDocument());
}

/** The pages that floating objects are drawn on: those shown, or for Draft and Outline view, which show none, those of Print Layout. */
export function drawingLayout(): Layout {
	return hidesFloating() ? currentLayout() : shownLayout();
}

/** The colours of the paper that Read Mode draws, or undefined where the pages have their own. */
export function readingPaper(): string | undefined {
	return isReading() && readingSettings().pageColour === "sepia" ? "#F5ECD7" : undefined;
}
