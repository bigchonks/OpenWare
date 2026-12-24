import { type Border, readBorder } from "./border.ts";
import type { Properties } from "./properties.ts";
import { readColour } from "./text-look.ts";
import type { Theme } from "./theme.ts";
import { findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** A line beside a paragraph's text. */
interface ParagraphBorder extends Border {
	/** How far it is from the text. */
	readonly space: number;
}

/** What is drawn round a paragraph and behind it. Lengths are points. */
export interface ParagraphFrame {
	readonly top: ParagraphBorder | null;
	readonly bottom: ParagraphBorder | null;
	readonly left: ParagraphBorder | null;
	readonly right: ParagraphBorder | null;
	/** The colour of its shading, or null. */
	readonly fill: string | null;
}

/** A paragraph's frame as far as one of its lines goes. Lengths are points. */
export interface LineFrame extends ParagraphFrame {
	/** Where its inside starts and ends, from the left edge of the column. */
	readonly start: number;
	readonly end: number;
	/** How far above and below the line its inside reaches. */
	readonly above: number;
	readonly below: number;
}

/** The farthest from its text that a paragraph's border may be. */
const MOST_SPACE = 31;

function readSide(
	borders: XmlElement | undefined,
	side: string,
	theme: Theme,
): ParagraphBorder | null {
	const written = findChild(borders, `w:${side}`);
	const border = readBorder(written, theme);
	if (border === null) return null;
	const space = Math.min(MOST_SPACE, Math.max(0, numberAttribute(written, "w:space", 0)));
	return { ...border, space };
}

/** The borders and shading of a paragraph with the paragraph properties in force, or undefined for one without any. */
export function readParagraphFrame(
	properties: Properties,
	theme: Theme,
): ParagraphFrame | undefined {
	const borders = properties.get("w:pBdr");
	const shading = readColour(properties.get("w:shd"), { value: "fill", theme: "themeFill" }, theme);
	const frame = {
		top: readSide(borders, "top", theme),
		bottom: readSide(borders, "bottom", theme),
		left: readSide(borders, "left", theme),
		right: readSide(borders, "right", theme),
		fill: shading?.hex ?? null,
	};
	return Object.values(frame).every((each) => each === null) ? undefined : frame;
}

/** How far out from the text a border and its space reach. */
export function reachOf(border: ParagraphBorder | null | undefined): number {
	return border ? border.space + border.width : 0;
}

/** Whether two paragraphs that follow each other are drawn in one frame. */
export function sharesFrame(
	one: ParagraphFrame | undefined,
	other: ParagraphFrame | undefined,
): boolean {
	return one !== undefined && JSON.stringify(one) === JSON.stringify(other);
}
