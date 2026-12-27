import type { PressMargins } from "@openware/tool-sdk/headless";
import type { OpenDocument, OpenSection } from "./open-document.ts";

/** What a view lays the text out in instead of the document's own pages: without headers and footers, and going on past breaks. Lengths are in points. */
export interface ViewFrame {
	/** The width and height of what shows at once. */
	readonly width: number;
	readonly height: number;
	readonly margins: PressMargins;
	/** Whether all of the text stands on one page, as high as it takes and `height` at least, or on as many of that height as it takes. */
	readonly isEndless: boolean;
	/** The width that text wraps at, or undefined for that of the columns its section has on paper. */
	readonly textWidth: number | undefined;
	/** Whether the objects with text wrapping are left out. */
	readonly hidesFloating: boolean;
}

function framedSection(section: OpenSection, frame: ViewFrame): OpenSection {
	const { width, height, margins, textWidth } = frame;
	const own = section.columns[0]?.width ?? width;
	return {
		...section,
		...{ width, height, margins, gutter: 0, textMargins: margins },
		start: "continuous",
		distance: { header: 0, footer: 0 },
		columns: [{ left: 0, width: textWidth ?? own, spacing: 0 }],
		hasLineBetween: false,
		firstDiffers: false,
		shown: { header: {}, footer: {} },
	};
}

/** A document as a view lays it out, each of its sections going on below the one before. */
export function framedDocument(document: OpenDocument, frame: ViewFrame): OpenDocument {
	const { sections, drawings } = document;
	return {
		...document,
		sections: sections.map((section) => framedSection(section, frame)),
		evenDiffers: false,
		facesPages: false,
		drawings: frame.hidesFloating
			? drawings.filter(({ drawing }) => drawing.wrapping === "in-line")
			: drawings,
	};
}
