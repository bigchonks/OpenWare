import type { Drawing } from "./drawing.ts";
import { axisPosition } from "./floating-object.ts";
import type { Line } from "./lines.ts";
import type { SizingPage } from "./relative-size.ts";
import { childElements, element, withChildren, type XmlElement } from "./xml.ts";

/** The first line of the paragraph that an object is anchored to, where it stands on its page. */
export interface AnchorLine {
	readonly left: number;
	readonly top: number;
	readonly box: { readonly line: Pick<Line, "left" | "skip"> };
}

interface Corner {
	readonly left: number;
	readonly top: number;
}

/** How far a floating object is from what its two axes are measured from, in points. */
export interface FloatOffsets {
	readonly across: number;
	readonly down: number;
}

/** Where the paragraph that a line starts would be if no object moved the line down. */
export function paragraphTop({ top, box }: AnchorLine): number {
	return top - box.line.skip;
}

/** The start and length of what one axis of a floating object is measured from. */
type Range = readonly [start: number, length: number];

function pageRangeAcross(from: string, { width, margins }: SizingPage): Range {
	if (from === "page") return [0, width];
	if (from === "leftMargin" || from === "insideMargin") return [0, margins.left];
	if (from === "rightMargin" || from === "outsideMargin")
		return [width - margins.right, margins.right];
	return [margins.left, width - margins.left - margins.right];
}

function rangeAcross(from: string, page: SizingPage, line: AnchorLine | undefined): Range {
	const [start, length] = pageRangeAcross(from, page);
	if (line === undefined) return [start, length];
	if (from === "column") return [line.left, length];
	if (from === "character") return [line.left + line.box.line.left, 0];
	return [start, length];
}

function rangeDown(
	from: string,
	{ height, margins }: SizingPage,
	line: AnchorLine | undefined,
): Range {
	if (from === "page") return [0, height];
	if (from === "topMargin" || from === "insideMargin") return [0, margins.top];
	if (from === "bottomMargin" || from === "outsideMargin") {
		return [height - margins.bottom, margins.bottom];
	}
	if ((from === "paragraph" || from === "line") && line !== undefined) {
		return [paragraphTop(line), 0];
	}
	return [margins.top, height - margins.top - margins.bottom];
}

function positionIn(
	[start, length]: Range,
	{ align, offset }: { align: string | undefined; offset: number },
	size: number,
): number {
	if (align === undefined) return start + offset;
	if (align === "center") return start + (length - size) / 2;
	return ["right", "bottom", "outside"].includes(align) ? start + length - size : start;
}

/** Where a floating object stands on the page that shows the paragraph it is anchored to. */
export function floatingCorner(
	{
		horizontal,
		vertical,
		width,
		height,
	}: Pick<Drawing, "horizontal" | "vertical" | "width" | "height">,
	page: SizingPage,
	line: AnchorLine | undefined,
): Corner {
	return {
		left: positionIn(rangeAcross(horizontal.from, page, line), horizontal, width),
		top: positionIn(rangeDown(vertical.from, page, line), vertical, height),
	};
}

/** The offsets that put a floating object at a corner of a page, from what it is measured from now. */
export function offsetsAt(
	{ horizontal, vertical }: Pick<Drawing, "horizontal" | "vertical">,
	corner: Corner,
	{ page, line }: { readonly page: SizingPage; readonly line: AnchorLine | undefined },
): FloatOffsets {
	const [left] = rangeAcross(horizontal.from, page, line);
	const [top] = rangeDown(vertical.from, page, line);
	return { across: corner.left - left, down: corner.top - top };
}

/** What a wp:anchor may tell an object's place by. A relative position stands in an alternative. */
const POSITIONS = new Set(["wp:simplePos", "wp:positionH", "wp:positionV", "mc:AlternateContent"]);

/** The wp:anchor of an object with offsets in place of its position, each from what it was measured from. */
export function withOffsets(
	anchor: XmlElement,
	{ horizontal, vertical }: Pick<Drawing, "horizontal" | "vertical">,
	{ across, down }: FloatOffsets,
): XmlElement {
	const others = childElements(anchor).filter(({ name }) => !POSITIONS.has(name));
	const placed = withChildren(anchor, [
		element("wp:simplePos", { x: 0, y: 0 }),
		axisPosition("H", { from: horizontal.from, offset: across }),
		axisPosition("V", { from: vertical.from, offset: down }),
		...others,
	]);
	return { ...placed, attributes: { ...anchor.attributes, simplePos: "0" } };
}
