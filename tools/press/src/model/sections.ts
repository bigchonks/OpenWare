import type { PressHeaderKind, PressMargins, PressSection } from "@openware/tool-sdk/headless";
import { type ColumnSetup, readColumns } from "./columns.ts";
import { type PageNumbering, readPageNumbering } from "./page-numbering.ts";
import { isOn } from "./properties.ts";
import type { ParagraphBlock } from "./stories.ts";
import { pointsFromTwips } from "./units.ts";
import { childrenNamed, element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** What w:vAlign calls each vertical alignment of a page's text. */
const WRITTEN_ALIGNMENTS = {
	Top: "top",
	Centre: "center",
	Justified: "both",
	Bottom: "bottom",
} as const;

export type VerticalAlignment = keyof typeof WRITTEN_ALIGNMENTS;

export const VERTICAL_ALIGNMENTS: readonly VerticalAlignment[] = [
	"Top",
	"Centre",
	"Justified",
	"Bottom",
];

/** A section's page setup and which of the body's paragraphs are in it. */
export interface Section
	extends Pick<PressSection, "width" | "height" | "orientation" | "margins">,
		ColumnSetup {
	/** The w:sectPr that holds its page setup, or undefined for a body without one. */
	readonly element: XmlElement | undefined;
	/** The number of its last paragraph, infinity for the last section. */
	readonly last: number;
	/** How it starts: nextPage, continuous, nextColumn, evenPage or oddPage. */
	readonly start: string;
	/** The space for binding beside its left margin, or above its top one, in points. */
	readonly gutter: number;
	/** Its margins with the gutter in the one that it widens, which its text stands between. */
	readonly textMargins: PressMargins;
	/** Where its text stands on pages that it does not fill. */
	readonly verticalAlignment: VerticalAlignment;
	/** Whether its endnotes go with those of the next section. */
	readonly suppressesEndnotes: boolean;
	/** How far its headers and footers are from the page's edges. */
	readonly distance: { readonly header: number; readonly footer: number };
	/** How its pages are numbered. */
	readonly numbering: PageNumbering;
	/** Whether its first page has a header and footer of its own. */
	readonly firstDiffers: boolean;
	/** The relationship ids of its own headers and footers by their kinds. */
	readonly headers: Readonly<Partial<Record<PressHeaderKind, string>>>;
	readonly footers: Readonly<Partial<Record<PressHeaderKind, string>>>;
}

/** The narrowest a page's text may be, whatever its margins. */
const LEAST_WIDTH = 12;

const KINDS: Readonly<Record<string, PressHeaderKind>> = {
	default: "primary",
	first: "first",
	even: "even",
};

function points(holder: XmlElement | undefined, name: string, usual: number): number {
	return pointsFromTwips(numberAttribute(holder, name, usual));
}

function references(section: XmlElement | undefined, name: string) {
	return Object.fromEntries(
		childrenNamed(section, name).map((each) => [
			KINDS[each.attributes["w:type"] ?? "default"] ?? "primary",
			each.attributes["r:id"] ?? "",
		]),
	);
}

/** The width between the margins of a section's pages. */
export function textWidthOf({
	width,
	textMargins,
}: Pick<Section, "width" | "textMargins">): number {
	return Math.max(LEAST_WIDTH, width - textMargins.left - textMargins.right);
}

function readVerticalAlignment(section: XmlElement | undefined): VerticalAlignment {
	const written = findChild(section, "w:vAlign")?.attributes["w:val"];
	return VERTICAL_ALIGNMENTS.find((each) => WRITTEN_ALIGNMENTS[each] === written) ?? "Top";
}

/** The w:vAlign of a vertical alignment. */
export function verticalAlignmentElement(alignment: VerticalAlignment): XmlElement {
	return element("w:vAlign", { "w:val": WRITTEN_ALIGNMENTS[alignment] });
}

/** Margins with a gutter in the top or the left one. */
function withGutter(margins: PressMargins, gutter: number, isAtTop: boolean): PressMargins {
	return isAtTop
		? { ...margins, top: margins.top + gutter }
		: { ...margins, left: margins.left + gutter };
}

/** Reads a w:sectPr, whose gutter is at the top of its pages or at their left. */
function readSection(
	section: XmlElement | undefined,
	last: number,
	isGutterAtTop: boolean,
): Section {
	const size = findChild(section, "w:pgSz");
	const margin = findChild(section, "w:pgMar");
	const side = (name: string) => Math.abs(points(margin, name, 1440));
	const width = Math.min(1584, Math.max(LEAST_WIDTH, points(size, "w:w", 12_240)));
	const height = Math.min(1584, Math.max(LEAST_WIDTH, points(size, "w:h", 15_840)));
	const margins = {
		top: side("w:top"),
		bottom: side("w:bottom"),
		left: side("w:left"),
		right: side("w:right"),
	};
	const gutter = Math.min(1584, Math.max(0, points(margin, "w:gutter", 0)));
	const textMargins = withGutter(margins, gutter, isGutterAtTop);
	return {
		element: section,
		width,
		height,
		orientation: size?.attributes["w:orient"] === "landscape" ? "landscape" : "portrait",
		margins,
		gutter,
		textMargins,
		verticalAlignment: readVerticalAlignment(section),
		suppressesEndnotes: isOn(findChild(section, "w:noEndnote")),
		last,
		start: findChild(section, "w:type")?.attributes["w:val"] ?? "nextPage",
		distance: { header: points(margin, "w:header", 720), footer: points(margin, "w:footer", 720) },
		...readColumns(section, textWidthOf({ width, textMargins })),
		numbering: readPageNumbering(section),
		firstDiffers: isOn(findChild(section, "w:titlePg")),
		headers: references(section, "w:headerReference"),
		footers: references(section, "w:footerReference"),
	};
}

/** The margins drawn on a page, by its number from 1: mirrored ones trade sides on the even pages. */
export function drawnMargins(
	margins: PressMargins,
	page: number,
	isMirrored: boolean,
): PressMargins {
	if (!isMirrored || page % 2 === 1) return margins;
	return { ...margins, left: margins.right, right: margins.left };
}

/** The sections of a body: those its paragraphs end, then the last one. The gutters are at the top of the pages or at their left. */
export function readSections(
	body: XmlElement,
	paragraphs: readonly ParagraphBlock[],
	isGutterAtTop: boolean,
): Section[] {
	const ended = paragraphs.flatMap(({ element, number }) => {
		const section = findChild(element, "w:pPr/w:sectPr");
		return section === undefined ? [] : [readSection(section, number, isGutterAtTop)];
	});
	const last = readSection(findChild(body, "w:sectPr"), Number.POSITIVE_INFINITY, isGutterAtTop);
	return [...ended, last];
}
