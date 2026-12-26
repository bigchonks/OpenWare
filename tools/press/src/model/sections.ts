import type { PressHeaderKind, PressMargins, PressSection } from "@openware/tool-sdk/headless";
import { type PageNumbering, readPageNumbering } from "./page-numbering.ts";
import { isOn } from "./properties.ts";
import type { ParagraphBlock } from "./stories.ts";
import { pointsFromTwips } from "./units.ts";
import {
	booleanAttribute,
	childrenNamed,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

/** A column of a section, in points from the left margin. */
interface Column {
	readonly left: number;
	readonly width: number;
}

/** A section's page setup and which of the body's paragraphs are in it. */
export interface Section
	extends Pick<PressSection, "width" | "height" | "orientation" | "margins"> {
	/** The w:sectPr that holds its page setup, or undefined for a body without one. */
	readonly element: XmlElement | undefined;
	/** The number of its last paragraph, infinity for the last section. */
	readonly last: number;
	/** How it starts: nextPage, continuous, nextColumn, evenPage or oddPage. */
	readonly start: string;
	/** How far its headers and footers are from the page's edges. */
	readonly distance: { readonly header: number; readonly footer: number };
	readonly columns: readonly Column[];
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

function readColumns(cols: XmlElement | undefined, width: number): Column[] {
	const own = childrenNamed(cols, "w:col");
	const count = Math.min(45, Math.max(1, numberAttribute(cols, "w:num", 1)));
	const space = points(cols, "w:space", 720);
	if (booleanAttribute(cols, "w:equalWidth") === false && own.length > 0) {
		let left = 0;
		return own.map((col) => {
			const column = { left, width: Math.max(LEAST_WIDTH, points(col, "w:w", 0)) };
			left += column.width + points(col, "w:space", 0);
			return column;
		});
	}
	const each = Math.max(LEAST_WIDTH, (width - space * (count - 1)) / count);
	return Array.from({ length: count }, (_, index) => ({
		left: index * (each + space),
		width: each,
	}));
}

function readSection(section: XmlElement | undefined, last: number): Section {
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
	const text = Math.max(LEAST_WIDTH, width - margins.left - margins.right);
	return {
		element: section,
		width,
		height,
		orientation: size?.attributes["w:orient"] === "landscape" ? "landscape" : "portrait",
		margins,
		last,
		start: findChild(section, "w:type")?.attributes["w:val"] ?? "nextPage",
		distance: { header: points(margin, "w:header", 720), footer: points(margin, "w:footer", 720) },
		columns: readColumns(findChild(section, "w:cols"), text),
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

/** The sections of a body: those its paragraphs end, then the last one. */
export function readSections(body: XmlElement, paragraphs: readonly ParagraphBlock[]): Section[] {
	const ended = paragraphs.flatMap(({ element, number }) => {
		const section = findChild(element, "w:pPr/w:sectPr");
		return section === undefined ? [] : [readSection(section, number)];
	});
	const last = readSection(findChild(body, "w:sectPr"), Number.POSITIVE_INFINITY);
	return [...ended, last];
}
