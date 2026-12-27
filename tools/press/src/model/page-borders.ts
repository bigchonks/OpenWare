import { type Border, readBorder } from "./border.ts";
import type { OpenDocument } from "./open-document.ts";
import { type Art, artOf } from "./page-art.ts";
import { isOn } from "./properties.ts";
import { settingsOf } from "./settings.ts";
import type { Theme } from "./theme.ts";
import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

export const PAGE_SIDES = ["top", "bottom", "left", "right"] as const;

export type PageSide = (typeof PAGE_SIDES)[number];

/** The border at one side of a page. */
export interface PageBorder extends Border {
	/** The drawing that it repeats in place of a line, or null for a line. */
	readonly art: Art | null;
	/** How far it is from what it is measured from, in points. */
	readonly space: number;
}

/** The pages of a section that show its border. */
export type BorderedPages = "all" | "first" | "others";

/** The border round the pages of a section. */
export interface PageBorders {
	/** The borders there are, by their sides. */
	readonly sides: Readonly<Partial<Record<PageSide, PageBorder>>>;
	readonly pages: BorderedPages;
	/** Whether it is measured from the edge of the page rather than from the text. */
	readonly isFromEdge: boolean;
	/** Whether it is drawn over the text and the objects that it meets. */
	readonly isInFront: boolean;
}

/** How the page borders of a document that are measured from the text go with what is on the page. */
export interface BorderFit {
	readonly surroundsHeader: boolean;
	readonly surroundsFooter: boolean;
	/** Whether the borders of paragraphs and the edges of tables that reach the margins are moved onto it. */
	readonly alignsEdges: boolean;
}

/** The w:display of the pages that show a border. */
const DISPLAYS: Readonly<Record<BorderedPages, string>> = {
	all: "allPages",
	first: "firstPage",
	others: "notFirstPage",
};

/** The most points between a border and what it is measured from. */
const MOST_PAGE_SPACE = 31;

/** The widest that an art and a line are drawn, whatever a file says, in points. */
export const MOST_ART_WIDTH = 31;
const MOST_LINE_WIDTH = 12;

/** What w:sz counts the points of a line as. It counts those of an art as they are. */
const EIGHTHS = 8;

/** A w:pgBorders' own settings, as attributes that leave out what a file need not say. */
export function pageBordersAttributes({
	pages,
	isFromEdge,
	isInFront,
}: Omit<PageBorders, "sides">): Readonly<Record<string, string | undefined>> {
	return {
		"w:zOrder": isInFront ? undefined : "back",
		"w:display": pages === "all" ? undefined : DISPLAYS[pages],
		"w:offsetFrom": isFromEdge ? "page" : "text",
	};
}

/** A side's element with the width of its line, in eighths of a point, no more than can be drawn. */
function withDrawnWidth(side: XmlElement, art: Art | null): XmlElement {
	const written = numberAttribute(side, "w:sz", 4);
	const width =
		art === null
			? Math.min(written, MOST_LINE_WIDTH * EIGHTHS)
			: Math.min(Math.max(written, 1), MOST_ART_WIDTH) * EIGHTHS;
	return element(side.name, { ...side.attributes, "w:sz": width });
}

function readSide(side: XmlElement | undefined, theme: Theme): PageBorder | null {
	if (side === undefined) return null;
	const art = artOf(side.attributes["w:val"] ?? "none");
	const border = readBorder(withDrawnWidth(side, art), theme);
	if (border === null) return null;
	const space = Math.min(MOST_PAGE_SPACE, Math.max(0, numberAttribute(side, "w:space", 0)));
	return { ...border, art, space };
}

function readPages(display: string | undefined): BorderedPages {
	if (display === DISPLAYS.first) return "first";
	return display === DISPLAYS.others ? "others" : "all";
}

/** The border round the pages of a section, a w:sectPr, or null for one without any. */
export function readPageBorders(section: XmlElement | undefined, theme: Theme): PageBorders | null {
	const holder = findChild(section, "w:pgBorders");
	const sides = PAGE_SIDES.flatMap((name) => {
		const side = readSide(findChild(holder, `w:${name}`), theme);
		return side === null ? [] : [[name, side] as const];
	});
	if (holder === undefined || sides.length === 0) return null;
	return {
		sides: Object.fromEntries(sides),
		pages: readPages(holder.attributes["w:display"]),
		isFromEdge: holder.attributes["w:offsetFrom"] === "page",
		isInFront: holder.attributes["w:zOrder"] !== "back",
	};
}

/** How a document has its page borders go with its headers, its footers and what reaches its margins. */
export function readBorderFit({ pack, main }: Pick<OpenDocument, "pack" | "main">): BorderFit {
	const settings = settingsOf(pack, main);
	const has = (name: string) => isOn(findChild(settings, name));
	return {
		surroundsHeader: !has("w:bordersDoNotSurroundHeader"),
		surroundsFooter: !has("w:bordersDoNotSurroundFooter"),
		alignsEdges: has("w:alignBordersAndEdges"),
	};
}
