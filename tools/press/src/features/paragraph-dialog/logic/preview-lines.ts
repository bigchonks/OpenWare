/** What the preview draws a paragraph by, null for what is blank. Lengths are points. */
interface PreviewedParagraph {
	readonly alignment: string | null;
	readonly left: number | null;
	readonly right: number | null;
	readonly special: string | null;
	readonly by: number | null;
	readonly before: number | null;
	readonly after: number | null;
	readonly lineSpacing: string | null;
	readonly at: number | null;
}

/** A line of the preview as a bar, in points from its corner. */
interface PreviewLine {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	/** Whether it is one of the paragraph's own, not of those around it. */
	readonly isOwn: boolean;
}

/** The width of the text in the preview. */
const PREVIEW_WIDTH = 450;

/** How much of its room the text of each line takes: the last one ends a paragraph. */
const OWN_LINES = [1, 0.94, 0.98, 0.5];
const LINES_AROUND = [1, 0.6];

/** How high a line is in single spacing, and the most that lines and spaces take, so that all of them show. */
const SINGLE = 12;
const MOST_HEIGHT = 48;
const MOST_SPACE = 60;
const LEAST_WIDTH = 12;

const NAMED: Readonly<Record<string, number>> = { Single: 1, "1.5 lines": 1.5, Double: 2 };

function within(value: number, least: number, most: number): number {
	return Math.min(most, Math.max(least, value));
}

function lineHeight({ lineSpacing, at }: PreviewedParagraph): number {
	const isInPoints = lineSpacing === "At least" || lineSpacing === "Exactly";
	const lines = NAMED[lineSpacing ?? ""] ?? at ?? 1;
	return within(isInPoints ? lines : lines * SINGLE, 1, MOST_HEIGHT);
}

/** The share of its room that a line fills. */
function filledShare(alignment: string | null, at: number): number {
	const isLast = at === OWN_LINES.length - 1;
	if (alignment === "Distributed" || (alignment === "Justified" && !isLast)) return 1;
	return OWN_LINES[at] ?? 1;
}

/** The share of a line's spare room that goes before its text. */
function shareBefore(alignment: string | null): number {
	if (alignment === "Right") return 1;
	return alignment === "Centred" ? 0.5 : 0;
}

/** Where a line of the paragraph starts and how wide it is. */
function ownLine(paragraph: PreviewedParagraph, at: number): Pick<PreviewLine, "left" | "width"> {
	const { alignment, special, by } = paragraph;
	const distance = special === "Hanging" ? -(by ?? 0) : (by ?? 0);
	const indent = (paragraph.left ?? 0) + (at === 0 ? distance : 0);
	const start = within(indent, 0, PREVIEW_WIDTH - LEAST_WIDTH);
	const end = within(PREVIEW_WIDTH - (paragraph.right ?? 0), start + LEAST_WIDTH, PREVIEW_WIDTH);
	const room = end - start;
	const width = room * filledShare(alignment, at);
	return { left: start + (room - width) * shareBefore(alignment), width };
}

/** The lines of a paragraph between those before and after it, to show what settings do. */
export function previewLines(paragraph: PreviewedParagraph): PreviewLine[] {
	const height = lineHeight(paragraph);
	const around = (top: number) =>
		LINES_AROUND.map((share, at) => ({
			left: 0,
			top: top + at * SINGLE,
			width: PREVIEW_WIDTH * share,
			isOwn: false,
		}));
	const top = LINES_AROUND.length * SINGLE + within(paragraph.before ?? 0, 0, MOST_SPACE);
	const own = OWN_LINES.map((_, at) => ({
		...ownLine(paragraph, at),
		top: top + at * height,
		isOwn: true,
	}));
	const bottom = top + own.length * height + within(paragraph.after ?? 0, 0, MOST_SPACE);
	return [...around(0), ...own, ...around(bottom)];
}
