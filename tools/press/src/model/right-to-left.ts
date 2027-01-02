import type {
	AskedLine,
	BrokenParagraph,
	Label,
	Line,
	LineRoom,
	LineSource,
	Segment,
} from "./lines.ts";
import { turnedAlignment } from "./paragraph-direction.ts";
import { writtenIndent } from "./paragraph-look.ts";
import { rightToLeftParts } from "./right-to-left-parts.ts";

// A right-to-left paragraph is broken into lines as if it ran from left to right, in the mirror
// image of its column, and then mirrored. Its tab stops, drop cap and label so come out on their
// sides. What runs from left to right in its text keeps that order.

/** What objects leave free of a line, from the column's other edge. The first part has room for the line's first word. */
function turnedRoom({ skip, slots }: LineRoom, { least }: AskedLine, width: number): LineRoom {
	const turned = slots.map(([from, to]) => [width - to, width - from] as const).reverse();
	const first = turned.findIndex(([from, to]) => to - from >= Math.min(least, width) - 0.01);
	return { skip, slots: turned.slice(Math.max(0, first)) };
}

/** What a right-to-left paragraph is broken into lines with, as its mirror image. */
export function turnedSource(source: LineSource): LineSource {
	const { data, width, room } = source;
	const { look } = data;
	const indent = writtenIndent(look);
	const align = turnedAlignment(look.align, look.direction);
	return {
		...source,
		data: { ...data, look: { ...look, indent, align } },
		...(room && { room: (line) => turnedRoom(room(line), line, width) }),
	};
}

/** A part of a segment, from one of its characters up to another, which runs in one direction. */
function segmentPart(segment: Segment, from: number, to: number, isRightToLeft: boolean): Segment {
	const advances = segment.advances.slice(from, to);
	return {
		...segment,
		start: segment.start + from,
		text: segment.text.slice(from, to),
		advances,
		width: advances.reduce((total, advance) => total + advance, 0),
		gap: 0,
		isRightToLeft,
	};
}

/** A segment parted where its text changes direction. What is drawn as one stays whole. */
function directedParts(segment: Segment, isTurned: (offset: number) => boolean): Segment[] {
	const { start, text, kind } = segment;
	if (kind !== "text") return [{ ...segment, gap: 0, isRightToLeft: isTurned(start) }];
	const parts: Segment[] = [];
	let from = 0;
	for (let at = 1; at <= text.length; at += 1) {
		const before = isTurned(start + at - 1);
		if (at < text.length && isTurned(start + at) === before) continue;
		parts.push(segmentPart(segment, from, at, before));
		from = at;
	}
	return parts;
}

/** Segments in the order of the text, in the order that they stand in from left to right. */
function inDrawnOrder(segments: readonly Segment[]): Segment[] {
	const runs: Segment[][] = [];
	for (const segment of segments) {
		const last = runs.at(-1);
		const isBeside = !segment.isRightToLeft && last?.[0]?.isRightToLeft === false;
		if (last !== undefined && isBeside) last.push(segment);
		else runs.push([segment]);
	}
	return runs.reverse().flat();
}

/** The segments of a line in stretches with room between them, as beside an object or a drop cap. */
function stretchesOf(segments: readonly Segment[]): Segment[][] {
	const stretches: Segment[][] = [];
	for (const segment of segments) {
		const last = stretches.at(-1);
		const isBeside = segment.gap === 0 && last?.at(-1)?.isDropped === segment.isDropped;
		if (last !== undefined && isBeside) last.push(segment);
		else stretches.push([segment]);
	}
	return stretches;
}

/** A line of the mirror image as it is drawn in a column `width` wide. */
function drawnLine(line: Line, width: number, turned: readonly boolean[]): Line {
	const text = line.segments.map((segment) => segment.text).join("");
	// The spaces at the end of a line go past its edge, whatever the text before them.
	const end = line.end - (text.length - text.trimEnd().length);
	const isTurned = (offset: number) => offset >= end || (turned[offset] ?? true);
	const stretches = stretchesOf(line.segments);
	const segments = stretches
		.map((stretch, at) => {
			const [first] = stretch;
			const taken = stretch.reduce((total, segment) => total + segment.width, 0);
			let left = width - (first?.left ?? 0) - taken;
			const parts = stretch.flatMap((segment) => directedParts(segment, isTurned));
			return inDrawnOrder(parts).map((part, place) => {
				const gap = place === 0 ? (stretches[at + 1]?.[0]?.gap ?? 0) : 0;
				const placed = { ...part, left, gap };
				left += part.width;
				return placed;
			});
		})
		.reverse()
		.flat();
	return { ...line, left: width - line.left - line.width, segments, isRightToLeft: true };
}

function drawnLabel(label: Label, width: number): Label {
	return { ...label, left: width - label.left - label.width, isRightToLeft: true };
}

/** A paragraph that is broken into lines as its mirror image, as it is drawn. */
export function drawnFromRight(
	{ lines, label }: BrokenParagraph,
	{ data, width }: LineSource,
): BrokenParagraph {
	const turned = rightToLeftParts(data.inline.text);
	return {
		lines: lines.map((line) => drawnLine(line, width, turned)),
		label: label && drawnLabel(label, width),
	};
}
