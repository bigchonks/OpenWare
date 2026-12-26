import { standingLines } from "./standing-lines.ts";
import type { DrawnText } from "./text.ts";
import {
	columnCount,
	columnDepth,
	columnWidth,
	fitsColumns,
	flowInColumns,
} from "./text-columns.ts";
import { isStacked, isTurned, startsAtRight } from "./text-direction.ts";
import { type LaidLine, layOutText } from "./text-layout.ts";

/** The size of what a text is in, in points. */
export interface TextRoom {
	readonly width: number;
	readonly height: number;
}

/** A text laid out in its box, its lines running right from its own top left corner unless its letters are stacked. */
interface BoxedText {
	readonly lines: readonly LaidLine[];
	/** How deep its columns are, which is more than the box has room for where they do not fit it. */
	readonly depth: number;
	/** How far the first line is from the side of the box that it is nearest to. */
	readonly above: number;
	/** Whether all of it lies between the box's margins. */
	readonly isInside: boolean;
}

/** The share of the box's free depth that lies before the text. */
const FREE_BEFORE: Readonly<Record<string, number>> = { ctr: 0.5, b: 1 };

/** The margins at the start and end of the lines, and before the first and after the last. */
export function lineMargins({ margins, direction }: DrawnText) {
	const { left, right, top, bottom } = margins;
	if (startsAtRight(direction)) return { start: top, end: bottom, above: right, below: left };
	if (isStacked(direction)) return { start: top, end: bottom, above: left, below: right };
	return { start: left, end: right, above: top, below: bottom };
}

/** The room between the margins of a box along the lines of a text, and across them. */
function roomInside(text: DrawnText, { width, height }: TextRoom) {
	const { start, end, above, below } = lineMargins(text);
	const runsDown = isTurned(text.direction) || isStacked(text.direction);
	const [length, depth] = runsDown ? [height, width] : [width, height];
	return { length: length - start - end, depth: depth - above - below };
}

/** The room that each line of a text has in a box, that of its column. */
export function lineLength(text: DrawnText, box: TextRoom): number {
	return columnWidth(text, roomInside(text, box).length);
}

/** A text's lines in a box, before it is placed between the box's margins. */
interface LooseText extends Pick<BoxedText, "lines" | "depth" | "isInside"> {
	/** The height of all of its lines below each other. */
	readonly height: number;
}

async function layOutColumn(text: DrawnText, box: TextRoom): Promise<LooseText> {
	const { depth } = roomInside(text, box);
	const { lines, height } = await layOutText(text, lineLength(text, box));
	return { lines, height, depth, isInside: height <= depth };
}

/** Fills a text's columns one after the other. Those that are too short for it reach out of the box. */
async function layOutColumns(text: DrawnText, box: TextRoom): Promise<LooseText> {
	const room = roomInside(text, box).depth;
	const width = lineLength(text, box);
	const { lines, height } = await layOutText(text, width);
	const count = columnCount(text);
	const isInside = fitsColumns(lines, count, room);
	const depth = isInside ? room : columnDepth(lines, count);
	const flowed = flowInColumns(lines, { depth, step: width + text.columnSpacing });
	return { lines: flowed, height, depth, isInside };
}

/** Lays a text out in a box, in its columns. */
export async function layOutInBox(text: DrawnText, box: TextRoom): Promise<BoxedText> {
	const { depth } = roomInside(text, box);
	const isInColumns = columnCount(text) > 1;
	const laid = await (isInColumns ? layOutColumns(text, box) : layOutColumn(text, box));
	const { lines, height, isInside } = laid;
	const free = isInColumns ? Math.max(0, depth - height) : depth - height;
	return {
		lines: isStacked(text.direction) ? standingLines(lines, startsAtRight(text.direction)) : lines,
		depth: laid.depth,
		above: lineMargins(text).above + free * (FREE_BEFORE[text.anchor] ?? 0),
		isInside,
	};
}
