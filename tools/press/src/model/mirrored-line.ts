import type { LineBox } from "./flow.ts";
import type { Looks } from "./looks.ts";

/** How far the text of a paragraph moves to the right on a page, by its number from 1: mirrored indents trade sides on the even pages. */
export function mirroredBy(looks: Looks, { block }: Pick<LineBox, "block">, page: number): number {
	const { mirrorIndents, indent } = looks.paragraph(block).look;
	return mirrorIndents && page % 2 === 0 ? indent.right - indent.left : 0;
}

/** A line with all that is drawn of it moved to the right in its column. */
export function movedLine(box: LineBox, by: number): LineBox {
	if (by === 0) return box;
	const { line, label, frame } = box;
	const segments = line.segments.map((segment) => ({ ...segment, left: segment.left + by }));
	return {
		...box,
		line: { ...line, left: line.left + by, segments },
		label: label && { ...label, left: label.left + by },
		frame: frame && { ...frame, start: frame.start + by, end: frame.end + by },
	};
}
