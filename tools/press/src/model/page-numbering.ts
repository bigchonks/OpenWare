import { withoutProperties, withProperty } from "./properties.ts";
import { element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** What stands between the number of a chapter and that of a page, by its w:chapSep. */
const SEPARATORS = { hyphen: "-", period: ".", colon: ":", emDash: "—", enDash: "–" } as const;

export type ChapterSeparator = keyof typeof SEPARATORS;

/** How the pages of a section show the number of their chapter before their own. */
export interface ChapterNumbers {
	/** The level of the headings that start chapters, from 1 to 9. */
	readonly level: number;
	readonly separator: ChapterSeparator;
}

/** How the pages of a section are numbered. */
export interface PageNumbering {
	/** The w:numFmt that page numbers are written in, such as decimal or lowerRoman. */
	readonly format: string;
	/** The number of its first page, or undefined where it goes on from the section before. */
	readonly start: number | undefined;
	/** Undefined for page numbers that stand alone. */
	readonly chapter: ChapterNumbers | undefined;
}

export const PLAIN_NUMBERING: PageNumbering = {
	format: "decimal",
	start: undefined,
	chapter: undefined,
};

/** The largest number that a section's first page can have. */
export const MOST_START = 32_767;

/** The deepest level of headings. */
const MOST_LEVEL = 9;

function isSeparator(name: string): name is ChapterSeparator {
	return Object.hasOwn(SEPARATORS, name);
}

/** The characters that part a chapter's number from the page's. */
export function separatorText(separator: ChapterSeparator): string {
	return SEPARATORS[separator];
}

function readStart(numbering: XmlElement | undefined): number | undefined {
	const start = Math.trunc(numberAttribute(numbering, "w:start", -1));
	return start < 0 ? undefined : Math.min(start, MOST_START);
}

function readChapter(numbering: XmlElement | undefined): ChapterNumbers | undefined {
	const level = numberAttribute(numbering, "w:chapStyle", 0);
	if (!Number.isInteger(level) || level < 1 || level > MOST_LEVEL) return undefined;
	const separator = numbering?.attributes["w:chapSep"] ?? "";
	return { level, separator: isSeparator(separator) ? separator : "hyphen" };
}

/** The w:numFmt of page numbers, decimal for what cannot be the name of one. */
function readFormat(numbering: XmlElement | undefined): string {
	const format = numbering?.attributes["w:fmt"] ?? "";
	return /^[a-z]+$/i.test(format) ? format : PLAIN_NUMBERING.format;
}

/** Reads how a section, a w:sectPr, numbers its pages. */
export function readPageNumbering(section: XmlElement | undefined): PageNumbering {
	const numbering = findChild(section, "w:pgNumType");
	return {
		format: readFormat(numbering),
		start: readStart(numbering),
		chapter: readChapter(numbering),
	};
}

/** A section's setup, a w:sectPr, with its pages numbered another way. */
export function withPageNumbering(
	setup: XmlElement,
	{ format, start, chapter }: PageNumbering,
): XmlElement {
	const numbering = element("w:pgNumType", {
		"w:fmt": format === PLAIN_NUMBERING.format ? undefined : format,
		"w:start": start,
		"w:chapStyle": chapter?.level,
		"w:chapSep": chapter?.separator,
	});
	const isPlain = Object.keys(numbering.attributes).length === 0;
	return isPlain ? withoutProperties(setup, "w:pgNumType") : withProperty(setup, numbering);
}
