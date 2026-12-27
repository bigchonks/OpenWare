import type { Line, Segment } from "./lines.ts";

/** The least part of its width that text is narrowed to, so that each character still takes room. */
const LEAST_SCALE = 0.01;

function sumOf(widths: readonly number[]): number {
	return widths.reduce((total, width) => total + width, 0);
}

function isText({ kind, width }: Segment): boolean {
	return kind === "text" && width > 0;
}

/** Text whose characters are `scale` as wide. */
function narrowed(segment: Segment, scale: number): Segment {
	const { look } = segment;
	return {
		...segment,
		look: { ...look, scale: look.scale * scale, spacing: look.spacing * scale },
		advances: segment.advances.map((advance) => advance * scale),
		width: segment.width * scale,
	};
}

/** Text with `by` more room after each of its characters. */
function spread(segment: Segment, by: number): Segment {
	const advances = segment.advances.map((advance) => (advance > 0 ? advance + by : advance));
	return { ...segment, advances, width: sumOf(advances), letterSpacing: by };
}

/** How the text of a line changes to take `spare` more room, or less where that is below zero. */
function fitting(text: readonly Segment[], spare: number): (segment: Segment) => Segment {
	if (spare < 0) {
		const width = sumOf(text.map((segment) => segment.width));
		const scale = Math.max(LEAST_SCALE, (width + spare) / width);
		return (segment) => narrowed(segment, scale);
	}
	const count = text.flatMap(({ advances }) => advances).filter((advance) => advance > 0).length;
	// The last character ends at the edge, with the room after it past that.
	const by = count < 2 ? 0 : spare / (count - 1);
	return (segment) => spread(segment, by);
}

/** A line whose characters are narrowed or spread so that it ends at a distance from the column's left edge. */
export function fittedLine(line: Line, end: number): Line {
	const text = line.segments.filter(isText);
	if (text.length === 0) return line;
	const fit = fitting(text, end - line.left - line.width);
	let left = line.left;
	const segments = line.segments.map((segment) => {
		const fitted = { ...(isText(segment) ? fit(segment) : segment), left };
		left += fitted.width;
		return fitted;
	});
	return { ...line, segments, width: left - line.left };
}
