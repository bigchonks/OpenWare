import { type Border, readBorder } from "./border.ts";
import type { Area } from "./pdf-canvas.ts";
import type { Properties } from "./properties.ts";
import { readShading, type Shading } from "./shading.ts";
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
	/** The line between it and a neighbour that is drawn in one frame with it. */
	readonly between: ParagraphBorder | null;
	readonly shading: Shading | null;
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
	const frame = {
		top: readSide(borders, "top", theme),
		bottom: readSide(borders, "bottom", theme),
		left: readSide(borders, "left", theme),
		right: readSide(borders, "right", theme),
		between: readSide(borders, "between", theme),
		shading: readShading(properties.get("w:shd"), theme),
	};
	return Object.values(frame).every((each) => each === null) ? undefined : frame;
}

/** How far out from the text a border and its space reach. */
export function reachOf(border: ParagraphBorder | null | undefined): number {
	return border ? border.space + border.width : 0;
}

/** The area that a frame's borders stand on the edges of, beside a line `height` high. */
export function frameArea(frame: LineFrame, height: number): Area {
	const half = (border: ParagraphBorder | null) => (border?.width ?? 0) / 2;
	return {
		left: frame.start - half(frame.left),
		top: -frame.above - half(frame.top),
		width: Math.max(0, frame.end - frame.start + half(frame.left) + half(frame.right)),
		height: frame.above + height + frame.below + half(frame.top) + half(frame.bottom),
	};
}

function bordersOf({ top, bottom, left, right, between }: ParagraphFrame) {
	return [top, bottom, left, right, between];
}

/** Whether two paragraphs that follow each other, with the same indents, are drawn in one frame. */
export function sharesFrame(
	one: ParagraphFrame | undefined,
	other: ParagraphFrame | undefined,
): boolean {
	if (one === undefined || other === undefined) return false;
	const hasSameBorders = JSON.stringify(bordersOf(one)) === JSON.stringify(bordersOf(other));
	const hasBorders = bordersOf(one).some((border) => border !== null);
	return hasSameBorders && (hasBorders || one.shading?.hex === other.shading?.hex);
}
